"""Calendar logic: who sees which events, and which dated occurrences an event (or a document/project) produces.

Occurrences are computed, not stored. A `CalendarOccurrence` row only exists for an occurrence something
happened to (done, cancelled, moved). Document deadlines and project deadlines are shown as "virtual" items
read straight from their own models, so the calendar never holds a second copy of them.
"""

import datetime as dt
from dataclasses import dataclass, field
from datetime import date, time

from django.db.models import Q
from django.urls import reverse

from .. import models
from ..models import CalendarEvent, CalendarVisibility
from ..permissions import svjis_edit_calendar, svjis_view_calendar, svjis_view_documents, svjis_view_project_menu

# Safety net against runaway expansion (a daily event over decades).
MAX_OCCURRENCES_PER_EVENT = 1000

STATUS_DONE = 'done'
STATUS_OVERDUE = 'overdue'
STATUS_ATTENTION = 'attention'
STATUS_PLANNED = 'planned'
STATUS_PAST = 'past'

SOURCE_EVENT = 'event'
SOURCE_DOCUMENT = 'document'
SOURCE_PROJECT = 'project'


# Visibility
#####################


def visibility_levels(user) -> list[str]:
    """Visibility levels the user may see: the public sees public events, owners also theirs, the board all."""
    if user is None or not user.is_authenticated:
        return [CalendarVisibility.PUBLIC]
    if user.has_perm(svjis_edit_calendar):
        return [CalendarVisibility.PUBLIC, CalendarVisibility.OWNERS, CalendarVisibility.BOARD]
    if user.has_perm(svjis_view_calendar):
        return [CalendarVisibility.PUBLIC, CalendarVisibility.OWNERS]
    return [CalendarVisibility.PUBLIC]


def is_board(user) -> bool:
    return bool(user and user.is_authenticated and user.has_perm(svjis_edit_calendar))


def visible_events(user):
    """The single place that decides which events a user may see (calendar, homepage widget, API, feeds)."""
    return CalendarEvent.objects.filter(archived=False, visibility__in=visibility_levels(user))


# Occurrences
#####################


@dataclass
class Item:
    key: str
    source: str
    title: str
    date: dt.date
    planned_date: dt.date
    status: str
    category: dict
    visibility: str
    url: str
    event_id: int | None = None
    start_time: dt.time | None = None
    end_date: dt.date | None = None
    end_time: dt.time | None = None
    location: str = ''
    subject: str = ''
    recurring: bool = False
    tracks_completion: bool = False
    done_date: dt.date | None = None
    occurrence_id: int | None = None
    responsible: dict | None = None
    extra: dict = field(default_factory=dict)


def _status(day: date, today: date, tracks_completion: bool, done: bool) -> str:
    if done:
        return STATUS_DONE
    if day < today:
        return STATUS_OVERDUE if tracks_completion else STATUS_PAST
    if tracks_completion and (day - today).days <= models.CALENDAR_ATTENTION_DAYS:
        return STATUS_ATTENTION
    return STATUS_PLANNED


def planned_dates(event: CalendarEvent, until: date, overrides: dict | None = None):
    """Planned dates of the event up to `until` (inclusive), as the schedule defines them.

    For "after done" events only the next due date is open: earlier ones are the dates it was actually done.
    """
    overrides = overrides if overrides is not None else {}
    last = event.recurrence_until
    if event.recurrence == CalendarEvent.RECURRENCE_NONE:
        return [event.start_date] if event.start_date <= until else []

    if event.recurrence == CalendarEvent.RECURRENCE_FIXED:
        dates = []
        for i in range(MAX_OCCURRENCES_PER_EVENT):
            day = event.step(event.start_date, i)
            if day > until or (last and day > last):
                break
            dates.append(day)
        return dates

    # After done: the history are the done occurrences; the next one is one interval after the last done.
    done = sorted(o.planned_date for o in overrides.values() if o.done_date)
    history = [d for d in done if d <= until]
    nxt = next_due_date(event, overrides)
    if nxt is not None and nxt <= until:
        history.append(nxt)
    return history


def next_due_date(event: CalendarEvent, overrides: dict) -> date | None:
    """For an "after done" event: one interval after the latest done date (or its start date if never done)."""
    done_dates = [o.done_date for o in overrides.values() if o.done_date]
    if not done_dates:
        due = event.start_date
    else:
        due = event.step(max(done_dates))
    if event.recurrence_until and due > event.recurrence_until:
        return None
    # A "done" row sits on its planned date; if the next due date already has a row that is done, nothing is open.
    existing = overrides.get(due)
    if existing and existing.done_date:
        return None
    return due


def category_dict(category) -> dict:
    return {'id': category.pk, 'name': category.name, 'color': category.color}


def user_dict(user) -> dict | None:
    if user is None:
        return None
    return {'id': user.pk, 'first_name': user.first_name, 'last_name': user.last_name}


def event_items(event: CalendarEvent, date_from: date, date_to: date, today: date, include_overdue=False):
    """Occurrences of one event that fall in [date_from, date_to].

    With include_overdue, open occurrences of tracked events before date_from are included too, so nothing
    that still waits to be done drops out of the overview.
    """
    overrides = {o.planned_date: o for o in event.occurrences.all()}
    tracked = event.tracks_completion
    items = []
    for planned in planned_dates(event, date_to, overrides):
        occ = overrides.get(planned)
        if occ and occ.cancelled:
            continue
        done = bool(occ and occ.done_date)
        # A done occurrence sits on the day it was actually done; a moved one on its new day.
        day = (occ.done_date if done else occ.moved_to) if occ and (done or occ.moved_to) else planned
        in_range = date_from <= day <= date_to
        open_overdue = include_overdue and tracked and not done and day < date_from
        if not (in_range or open_overdue):
            continue
        end_date = None
        if event.end_date:
            end_date = day + (event.end_date - event.start_date)
        items.append(
            Item(
                key=f'event-{event.pk}-{planned.isoformat()}',
                source=SOURCE_EVENT,
                event_id=event.pk,
                title=event.title,
                date=day,
                planned_date=planned,
                start_time=event.start_time,
                end_date=end_date,
                end_time=event.end_time,
                status=_status(day, today, tracked, done),
                category=category_dict(event.category),
                visibility=event.visibility,
                location=event.location,
                subject=event.subject,
                recurring=event.recurrence != CalendarEvent.RECURRENCE_NONE,
                tracks_completion=tracked,
                done_date=occ.done_date if occ else None,
                occurrence_id=occ.pk if occ else None,
                responsible=user_dict(event.responsible_user),
                url=f'#/event/{event.pk}',
            )
        )
    return items


def _documents_linked_to_events():
    return set(models.CalendarEventDocument.objects.values_list('document_id', flat=True))


def document_items(date_from: date, date_to: date, today: date, include_overdue=False):
    """Deadlines from the Documents register: last day to give notice, or the next review.

    A document linked to a calendar event (a converted revision, a contract of a series) is left out:
    the event is the one that plans it.
    """
    linked = _documents_linked_to_events()
    queryset = models.Document.objects.filter(archived=False).select_related('category', 'responsible_user')
    queryset = queryset.filter(Q(valid_to__isnull=False) | Q(next_review_date__isnull=False)).exclude(pk__in=linked)
    base = reverse('documents')
    items = []
    for doc in queryset:
        day = doc.action_date
        if day is None:
            continue
        status = doc.get_status(today)
        in_range = date_from <= day <= date_to
        if not (in_range or (include_overdue and day < date_from)):
            continue
        tracking = doc.category.tracking
        items.append(
            Item(
                key=f'document-{doc.pk}',
                source=SOURCE_DOCUMENT,
                title=doc.title,
                date=day,
                planned_date=day,
                status={'valid': STATUS_PLANNED}.get(status, status),
                category={'id': None, 'name': doc.category.name, 'color': doc.category.color},
                visibility=CalendarVisibility.BOARD,
                tracks_completion=True,
                responsible=user_dict(doc.responsible_user),
                url=f'{base}#/doc/{doc.pk}',
                extra={'kind': 'notice' if tracking == models.DocumentCategory.TRACKING_VALIDITY else 'review'},
            )
        )
    return items


def project_items(date_from: date, date_to: date, today: date, include_overdue=False):
    queryset = models.Project.objects.filter(deadline__isnull=False, status__is_closed=False).select_related(
        'assigned_to_user'
    )
    queryset = queryset.filter(deadline__lte=date_to)
    if not include_overdue:
        queryset = queryset.filter(deadline__gte=date_from)
    items = []
    for project in queryset:
        items.append(
            Item(
                key=f'project-{project.pk}',
                source=SOURCE_PROJECT,
                title=project.subject,
                date=project.deadline,
                planned_date=project.deadline,
                status=_status(project.deadline, today, True, False),
                category={'id': None, 'name': 'Projekt', 'color': 'indigo'},
                visibility=CalendarVisibility.BOARD,
                tracks_completion=True,
                responsible=user_dict(project.assigned_to_user),
                url=reverse('project', kwargs={'slug': project.slug}),
            )
        )
    return items


def agenda(user, date_from: date, date_to: date, today: date | None = None, include_overdue=False, sources=None):
    """Everything the user may see between the two dates, sorted by date."""
    today = today or date.today()
    sources = sources or {SOURCE_EVENT, SOURCE_DOCUMENT, SOURCE_PROJECT}
    items = []
    if SOURCE_EVENT in sources:
        events = (
            visible_events(user)
            .filter(start_date__lte=date_to)
            .select_related('category', 'responsible_user')
            .prefetch_related('occurrences')
        )
        for event in events:
            items.extend(event_items(event, date_from, date_to, today, include_overdue))
    # Virtual deadlines are internal: only the board sees them, and only with access to their module.
    if is_board(user):
        if SOURCE_DOCUMENT in sources and user.has_perm(svjis_view_documents):
            items.extend(document_items(date_from, date_to, today, include_overdue))
        if SOURCE_PROJECT in sources and user.has_perm(svjis_view_project_menu):
            items.extend(project_items(date_from, date_to, today, include_overdue))
    items.sort(key=lambda i: (i.date, i.start_time or time.min, i.title))
    return items


def upcoming_for_event(event: CalendarEvent, today: date, count: int = 5):
    """The next few open occurrences of an event (for its detail page)."""
    horizon = date(today.year + 30, 12, 31)
    items = [i for i in event_items(event, today, horizon, today, include_overdue=True) if i.status != STATUS_DONE]
    return items[:count]
