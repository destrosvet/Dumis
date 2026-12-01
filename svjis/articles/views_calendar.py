from django.db.models import Count, Q
from django.shortcuts import render
from django.urls import reverse
from django.utils.translation import gettext_lazy as _
from django.views.decorators.csrf import ensure_csrf_cookie
from django.views.decorators.http import require_GET
from django.contrib.auth.decorators import permission_required

from . import models, utils
from .permissions import svjis_edit_calendar, svjis_view_calendar


def get_side_menu(can_edit=False):
    base = reverse(calendar_view)
    side_menu = [
        {'description': _("Upcoming"), 'link': f'{base}#/'},
        {'description': _("Month"), 'link': f'{base}#/month'},
    ]
    categories = models.CalendarCategory.objects.annotate(
        events_count=Count('calendarevent', filter=Q(calendarevent__archived=False))
    ).order_by('order', 'name')
    for c in categories:
        if c.hidden and c.events_count == 0:
            continue
        side_menu.append({'description': c.name, 'link': f'{base}#/?category={c.pk}'})
    if can_edit:
        side_menu.append({'description': _("All series"), 'link': f'{base}#/events'})
        side_menu.append({'description': _("Manage categories"), 'link': f'{base}#/categories'})
    return side_menu


# The calendar is a React SPA (static_src/js/calendar) talking to /api/v1/calendar/.
@permission_required(svjis_view_calendar)
@require_GET
@ensure_csrf_cookie
def calendar_view(request):
    ctx = utils.get_context()
    ctx['aside_menu_name'] = _("Calendar")
    can_edit = request.user.has_perm(svjis_edit_calendar)
    ctx['aside_menu_items'] = get_side_menu(can_edit)
    ctx['tray_menu_items'] = utils.get_tray_menu('calendar', request.user)
    ctx['can_edit'] = can_edit
    return render(request, "calendar.html", ctx)
