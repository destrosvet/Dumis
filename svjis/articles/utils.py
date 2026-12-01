import logging
import re
import secrets
import string
from . import (
    views,
    views_contact,
    views_personal_settings,
    views_redaction,
    views_faults,
    views_adverts,
    views_projects,
    views_documents,
    views_calendar,
    views_admin,
    models,
)
from django.urls import reverse
from django.utils.translation import gettext_lazy as _
from django.core.mail import EmailMessage
from django.conf import settings
from django.contrib.auth.hashers import make_password
from django.contrib.auth.models import User
from django.db import transaction
from openpyxl.styles import NamedStyle, Font, Border, Side, PatternFill
from .permissions import (
    svjis_view_redaction_menu,
    svjis_view_admin_menu,
    svjis_view_personal_menu,
    svjis_view_fault_menu,
    svjis_view_adverts_menu,
    svjis_view_project_menu,
    svjis_view_documents,
    svjis_view_calendar,
)
from svjis import __version__ as svjis_version


logger = logging.getLogger(__name__)


def get_context():
    ctx = {}
    ctx['svjis_version'] = svjis_version
    ctx['fork_version'] = getattr(settings, 'SVJIS_FORK_VERSION', '')
    company, _created = models.Company.objects.get_or_create(pk=1)
    if company is not None:
        ctx['company_picture'] = company.header_picture
        ctx['company_name'] = company.name
        ctx['web_title'] = company.name
    return ctx


def get_tray_menu(active_item: str, user) -> list:
    tray_menu = [
        {
            'perms': None,
            'description': _("Articles"),
            'link': reverse(views.main_view),
            'active': True if active_item == 'articles' else False,
        },
        {
            'perms': None,
            'description': _("Contact"),
            'link': reverse(views_contact.contact_view),
            'active': True if active_item == 'contact' else False,
        },
        {
            'perms': svjis_view_personal_menu,
            'description': _("Personal settings"),
            'link': reverse(views_personal_settings.personal_settings_edit_view),
            'active': True if active_item == 'personal_settings' else False,
        },
        {
            'perms': svjis_view_redaction_menu,
            'description': _("Redaction"),
            'link': reverse(views_redaction.redaction_article_view),
            'active': True if active_item == 'redaction' else False,
        },
        {
            'perms': svjis_view_fault_menu,
            'description': _("Fault reporting"),
            'link': reverse(views_faults.faults_list_view) + '?scope=open',
            'active': True if active_item == 'faults' else False,
        },
        {
            'perms': svjis_view_adverts_menu,
            'description': _("Adverts"),
            'link': reverse(views_adverts.adverts_list_view) + '?scope=all',
            'active': True if active_item == 'adverts' else False,
        },
        {
            'perms': svjis_view_project_menu,
            'description': _("Projects"),
            'link': reverse(views_projects.projects_list_view) + '?scope=active',
            'active': True if active_item == 'projects' else False,
        },
        {
            'perms': svjis_view_documents,
            'description': _("Documents"),
            'link': reverse(views_documents.documents_view),
            'active': True if active_item == 'documents' else False,
        },
        {
            'perms': svjis_view_calendar,
            'description': _("Calendar"),
            'link': reverse(views_calendar.calendar_view),
            'active': True if active_item == 'calendar' else False,
        },
        {
            'perms': svjis_view_admin_menu,
            'description': _("Administration"),
            'link': reverse(views_admin.admin_company_edit_view),
            'active': True if active_item == 'admin' else False,
        },
    ]
    return [x for x in tray_menu if x['perms'] is None or user.has_perm(x['perms'])]


def generate_password(len: int) -> str:
    alphabet = string.ascii_letters + string.digits
    password = ''.join(secrets.choice(alphabet) for __ in range(len))
    return password


def validate_email_address(email_address: str) -> bool:
    return re.search(r"^[A-Za-z0-9_!#$%&'*+\/=?`{|}~^.-]+@[A-Za-z0-9.-]+$", email_address) is not None


@transaction.atomic
def merge_users(target: User, sources: list) -> None:
    """Reassign everything owned/referenced by `sources` onto `target`, then delete `sources`.

    `target` keeps its own account data (name, e-mail, login, profile); only relations
    pointing at the source users (building units, authored content, watch lists, group
    membership, ...) are moved over. Building unit membership is de-duplicated instead of
    reassigned when the target already holds the same (unit, role) pair, since that is the
    one relation with a uniqueness constraint on the user.
    """
    sources = [s for s in sources if s.pk != target.pk]
    if not sources:
        return

    for source in sources:
        target.groups.add(*source.groups.all())
        target.user_permissions.add(*source.user_permissions.all())

    target_unit_roles = set(
        models.BuildingUnitUser.objects.filter(user=target).values_list('building_unit_id', 'role')
    )
    for membership in models.BuildingUnitUser.objects.filter(user__in=sources):
        key = (membership.building_unit_id, membership.role)
        if key in target_unit_roles:
            membership.delete()
        else:
            membership.user = target
            membership.save(update_fields=['user'])
            target_unit_roles.add(key)

    for rel in User._meta.related_objects:
        if rel.field.model is models.BuildingUnitUser or rel.one_to_one:
            continue
        accessor = rel.get_accessor_name()
        if rel.many_to_many:
            for source in sources:
                getattr(target, accessor).add(*getattr(source, accessor).all())
        else:
            field_name = rel.field.name
            rel.field.model.objects.filter(**{f'{field_name}__in': sources}).update(**{field_name: target})

    for source in sources:
        source.delete()


def get_worksheet_header_style():
    header_st = NamedStyle(name="highlight")
    header_st.font = Font(bold=True)
    bd = Side(style='thick', color="000000")
    header_st.border = Border(bottom=bd)
    header_st.fill = PatternFill("solid", fgColor="DDDDDD")
    return header_st


def adjust_worksheet_columns_width(ws, max_width=1000):
    for column in ws.columns:
        max_length = 0
        column_letter = column[0].column_letter
        for cell in column:
            try:
                if len(str(cell.value)) > max_length:
                    max_length = len(str(cell.value))
            except TypeError:
                logger.error("Error: Unable to get cell value length")
        adjusted_width = (max_length + 2) * 1.2
        if adjusted_width > max_width:
            adjusted_width = max_width
        ws.column_dimensions[column_letter].width = adjusted_width


def send_mails(recipient_list: list, subject: str, html_body: str, immediately: bool) -> None:
    if settings.EMAIL_HOST == '':
        logger.error("Warning: It seems E-Mail system is not configured yet.")
        return

    if immediately:
        message = EmailMessage(subject, html_body, settings.EMAIL_HOST_USER, recipient_list)
        message.content_subtype = 'html'
        message.send()
    else:
        for r in recipient_list:
            if not validate_email_address(r):
                logger.warning(f"It seems E-Mail address is not valid: {r} - skipping it")
            else:
                models.MessageQueue.objects.create(email=r, subject=subject, body=html_body, status=0)


def send_message_queue():
    messages = models.MessageQueue.objects.filter(status=0)
    for m in messages:
        send_mails([m.email], m.subject, m.body, True)
        m.status = 1
        m.save()


def get_template(template_key):
    template = models.Preferences.objects.filter(key=template_key).first()
    if template is None:
        logger.error(f"Error: Missing template {template_key}")
    return template


def send_new_password(user):
    template = get_template('mail.template.lost.password')
    if template is None:
        return
    password = generate_password(6)
    user.password = make_password(password)
    user.save()
    msg = f"Username: {user.username}<br>Password: {password}<br>"
    subj = models.Company.objects.get(pk=1).internet_domain
    send_mails([user.email], subj, template.value.format(message=msg), False)


def send_article_notification(user_list, host, article):
    template = get_template('mail.template.article.notification')
    if template is None:
        return
    subj = models.Company.objects.get(pk=1).internet_domain
    link = f"<a href='{host}/article/{article.slug}/'>{article.header}</a>"
    send_mails(
        [user.email for user in user_list if user.is_active and user.email != ''],
        f'{subj} - {article.header}',
        template.value.format(link=link),
        False,
    )


def send_article_comment_notification(user_list, host, article, comment):
    template = get_template('mail.template.comment.notification')
    if template is None:
        return
    subj = models.Company.objects.get(pk=1).internet_domain
    link = f"<a href='{host}/article/{article.slug}/#comment_{comment.pk}'>{article.header}</a>"
    send_mails(
        [user.email for user in user_list if user.is_active and user.email != ''],
        f'{subj} - {article.header}',
        template.value.format(
            author=f"{comment.author.first_name} {comment.author.last_name}",
            link=link,
            comment=comment.body.replace('\n', '<br>'),
        ),
        False,
    )


def send_new_fault_notification(user_list, host, fault_report):
    template = get_template('mail.template.fault.notification')
    if template is None:
        return
    subj = models.Company.objects.get(pk=1).internet_domain
    link = f"<a href='{host}/fault/{fault_report.slug}/'>{fault_report.subject}</a>"
    send_mails(
        [user.email for user in user_list if user.is_active and user.email != ''],
        f'{subj} - {fault_report.subject}',
        template.value.format(
            author=f"{fault_report.created_by_user.first_name} {fault_report.created_by_user.last_name}",
            link=link,
            description=fault_report.description.replace('\n', '<br>'),
        ),
        False,
    )


def send_fault_comment_notification(user_list, host, fault_report, comment):
    template = get_template('mail.template.fault.comment.notification')
    if template is None:
        return
    subj = models.Company.objects.get(pk=1).internet_domain
    link = f"<a href='{host}/fault/{fault_report.slug}/#comment_{comment.pk}'>{fault_report.subject}</a>"
    send_mails(
        [user.email for user in user_list if user.is_active and user.email != ''],
        f'{subj} - {fault_report.subject}',
        template.value.format(
            author=f"{comment.author.first_name} {comment.author.last_name}",
            link=link,
            comment=comment.body.replace('\n', '<br>'),
        ),
        False,
    )


def send_fault_assigned_notification(user, who_assigned_you, host, fault_report):
    template = get_template('mail.template.fault.assigned')
    if template is None:
        return
    subj = models.Company.objects.get(pk=1).internet_domain
    link = f"<a href='{host}/fault/{fault_report.slug}/'>{fault_report.subject}</a>"
    send_mails(
        [user.email],
        f'{subj} - {fault_report.subject}',
        template.value.format(
            assignor=f"{who_assigned_you.first_name} {who_assigned_you.last_name}",
            link=link,
            description=fault_report.description.replace('\n', '<br>'),
        ),
        False,
    )


def send_fault_closed_notification(user_list, who_closed, host, fault_report):
    template = get_template('mail.template.fault.closed')
    if template is None:
        return
    subj = models.Company.objects.get(pk=1).internet_domain
    link = f"<a href='{host}/fault/{fault_report.slug}/'>{fault_report.subject}</a>"
    send_mails(
        [user.email for user in user_list if user.is_active and user.email != ''],
        f'{subj} - {fault_report.subject}',
        template.value.format(
            user=f"{who_closed.first_name} {who_closed.last_name}",
            link=link,
            description=fault_report.description.replace('\n', '<br>'),
        ),
        False,
    )


def send_fault_reopened_notification(user_list, who_closed, host, fault_report):
    template = get_template('mail.template.fault.reopened')
    if template is None:
        return
    subj = models.Company.objects.get(pk=1).internet_domain
    link = f"<a href='{host}/fault/{fault_report.slug}/'>{fault_report.subject}</a>"
    send_mails(
        [user.email for user in user_list if user.is_active and user.email != ''],
        f'{subj} - {fault_report.subject}',
        template.value.format(
            user=f"{who_closed.first_name} {who_closed.last_name}",
            link=link,
            description=fault_report.description.replace('\n', '<br>'),
        ),
        False,
    )


def send_new_project_notification(user_list, host, project):
    template = get_template('mail.template.project.notification')
    if template is None:
        return
    subj = models.Company.objects.get(pk=1).internet_domain
    link = f"<a href='{host}/project/{project.slug}/'>{project.subject}</a>"
    send_mails(
        [user.email for user in user_list if user.is_active and user.email != ''],
        f'{subj} - {project.subject}',
        template.value.format(
            author=f"{project.created_by_user.first_name} {project.created_by_user.last_name}",
            link=link,
            description=project.description.replace('\n', '<br>'),
        ),
        False,
    )


def send_project_comment_notification(user_list, host, project, comment):
    template = get_template('mail.template.project.comment.notification')
    if template is None:
        return
    subj = models.Company.objects.get(pk=1).internet_domain
    link = f"<a href='{host}/project/{project.slug}/#comment_{comment.pk}'>{project.subject}</a>"
    send_mails(
        [user.email for user in user_list if user.is_active and user.email != ''],
        f'{subj} - {project.subject}',
        template.value.format(
            author=f"{comment.author.first_name} {comment.author.last_name}",
            link=link,
            comment=comment.body.replace('\n', '<br>'),
        ),
        False,
    )


def send_project_assigned_notification(user, who_assigned_you, host, project):
    template = get_template('mail.template.project.assigned')
    if template is None:
        return
    subj = models.Company.objects.get(pk=1).internet_domain
    link = f"<a href='{host}/project/{project.slug}/'>{project.subject}</a>"
    send_mails(
        [user.email],
        f'{subj} - {project.subject}',
        template.value.format(
            assignor=f"{who_assigned_you.first_name} {who_assigned_you.last_name}",
            link=link,
            description=project.description.replace('\n', '<br>'),
        ),
        False,
    )


def send_project_status_changed_notification(user_list, who_changed, host, project, old_status, new_status):
    template = get_template('mail.template.project.status.changed')
    if template is None:
        return
    subj = models.Company.objects.get(pk=1).internet_domain
    link = f"<a href='{host}/project/{project.slug}/'>{project.subject}</a>"
    send_mails(
        [user.email for user in user_list if user.is_active and user.email != ''],
        f'{subj} - {project.subject}',
        template.value.format(
            user=f"{who_changed.first_name} {who_changed.last_name}",
            link=link,
            old_status=old_status.name,
            new_status=new_status.name,
        ),
        False,
    )
