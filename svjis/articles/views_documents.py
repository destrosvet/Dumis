from django.contrib.auth.decorators import permission_required
from django.db.models import Count, Q
from django.shortcuts import render
from django.urls import reverse
from django.utils.translation import gettext_lazy as _
from django.views.decorators.csrf import ensure_csrf_cookie
from django.views.decorators.http import require_GET

from . import models, utils
from .permissions import svjis_edit_documents, svjis_view_documents


def get_side_menu(can_edit=False):
    base = reverse(documents_view)
    active_count = models.Document.objects.filter(archived=False).count()
    side_menu = [{'description': _("All documents") + f' ({active_count})', 'link': f'{base}#/'}]
    categories = models.DocumentCategory.objects.annotate(
        documents_count=Count('document', filter=Q(document__archived=False))
    ).order_by('order', 'name')
    for c in categories:
        if c.hidden and c.documents_count == 0:
            continue
        side_menu.append({'description': f'{c.name} ({c.documents_count})', 'link': f'{base}#/?category={c.pk}'})
    side_menu.append({'description': _("Archive"), 'link': f'{base}#/?archived=1'})
    if can_edit:
        side_menu.append({'description': _("Manage categories"), 'link': f'{base}#/categories'})
    return side_menu


# The document register is a React SPA (static_src/js/documents) talking to /api/v1/documents/.
# This view only renders the site chrome and forces the CSRF cookie for the SPA's write requests.
@permission_required(svjis_view_documents)
@require_GET
@ensure_csrf_cookie
def documents_view(request):
    ctx = utils.get_context()
    ctx['aside_menu_name'] = _("Documents")
    can_edit = request.user.has_perm(svjis_edit_documents)
    ctx['aside_menu_items'] = get_side_menu(can_edit)
    ctx['tray_menu_items'] = utils.get_tray_menu('documents', request.user)
    ctx['can_edit'] = can_edit
    return render(request, "documents.html", ctx)
