from django.contrib.auth.management import create_permissions
from django.db import migrations

DEFAULT_CATEGORIES = [
    # (name, order, color, default visibility, track completion, document category for protocols)
    ('Revize a kontroly', 10, 'orange', 'board', True, 'Revize a kontroly'),
    ('Schůze a shromáždění', 20, 'purple', 'owners', False, 'Shromáždění a výbor'),
    ('Finance', 30, 'green', 'board', True, 'Finance'),
    ('Provoz a odstávky', 40, 'cyan', 'public', False, None),
    ('Ostatní', 50, 'slate', 'owners', False, None),
]

# Existing installations get the calendar for the groups that svjis_setup creates; the board (anyone who
# edits documents) also edits the calendar.
VIEW_GROUPS = ['Vlastník', 'Nájemník', 'Člen výboru', 'Administrátor']


def create_categories(apps, schema_editor):
    CalendarCategory = apps.get_model('articles', 'CalendarCategory')
    DocumentCategory = apps.get_model('articles', 'DocumentCategory')
    if CalendarCategory.objects.exists():
        return
    for name, order, color, visibility, track, document_category in DEFAULT_CATEGORIES:
        CalendarCategory.objects.create(
            name=name,
            order=order,
            color=color,
            default_visibility=visibility,
            default_track_completion=track,
            document_category=DocumentCategory.objects.filter(name=document_category).first()
            if document_category
            else None,
        )


def grant_permissions(apps, schema_editor):
    # Permissions are normally created after all migrations ran; create them now so they can be granted.
    app_config = apps.get_app_config('articles')
    app_config.models_module = True
    create_permissions(app_config, apps=apps, verbosity=0)
    app_config.models_module = None

    Group = apps.get_model('auth', 'Group')
    Permission = apps.get_model('auth', 'Permission')
    view = Permission.objects.filter(content_type__app_label='articles', codename='svjis_view_calendar').first()
    edit = Permission.objects.filter(content_type__app_label='articles', codename='svjis_edit_calendar').first()
    if view is None or edit is None:
        return
    for group in Group.objects.filter(name__in=VIEW_GROUPS):
        group.permissions.add(view)
    for group in Group.objects.filter(permissions__codename='svjis_edit_documents').distinct():
        group.permissions.add(view, edit)


class Migration(migrations.Migration):

    dependencies = [
        ('articles', '0026_calendar'),
        ('auth', '0012_alter_user_first_name_max_length'),
        ('contenttypes', '0002_remove_content_type_name'),
    ]

    operations = [
        migrations.RunPython(create_categories, migrations.RunPython.noop),
        migrations.RunPython(grant_permissions, migrations.RunPython.noop),
    ]
