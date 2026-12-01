import shutil
import tempfile
from datetime import date, time, timedelta
from io import StringIO

from django.contrib.auth.models import Group, Permission, User
from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management import call_command
from django.test import TestCase, override_settings
from django.urls import reverse

from ..models import (
    CalendarCategory,
    CalendarEvent,
    CalendarEventDocument,
    CalendarOccurrence,
    CalendarVisibility,
    Document,
    DocumentCategory,
    Project,
    ProjectStatus,
    add_months,
)
from ..services import calendar as cal


def _perm(codename):
    return Permission.objects.get(content_type__app_label='articles', codename=codename)


class CalendarTestBase(TestCase):
    @classmethod
    def setUpTestData(cls):
        board = Group.objects.create(name='calendar-board')
        board.permissions.add(
            _perm('svjis_view_calendar'),
            _perm('svjis_edit_calendar'),
            _perm('svjis_view_documents'),
            _perm('svjis_edit_documents'),
            _perm('svjis_view_project_menu'),
        )
        owners = Group.objects.create(name='calendar-owners')
        owners.permissions.add(_perm('svjis_view_calendar'))

        cls.board_user = User.objects.create_user('board', password='pwd', first_name='Bára', last_name='Výborová')
        cls.board_user.groups.add(board)
        cls.owner = User.objects.create_user('owner', password='pwd', first_name='Olga', last_name='Vlastníková')
        cls.owner.groups.add(owners)
        cls.outsider = User.objects.create_user('outsider', password='pwd')

        # Seeded by the 0027 data migration.
        cls.revisions = CalendarCategory.objects.get(name='Revize a kontroly')
        cls.meetings = CalendarCategory.objects.get(name='Schůze a shromáždění')
        cls.operations = CalendarCategory.objects.get(name='Provoz a odstávky')
        cls.today = date.today()

    def setUp(self):
        self._media_dir = tempfile.mkdtemp()
        self._media_override = override_settings(MEDIA_ROOT=self._media_dir)
        self._media_override.enable()

    def tearDown(self):
        self._media_override.disable()
        shutil.rmtree(self._media_dir, ignore_errors=True)

    def make_event(self, **kwargs):
        defaults = {
            'title': 'Událost',
            'category': self.meetings,
            'start_date': self.today + timedelta(days=10),
            'visibility': CalendarVisibility.OWNERS,
        }
        defaults.update(kwargs)
        return CalendarEvent.objects.create(**defaults)

    def agenda(self, **params):
        response = self.client.get(reverse('api_calendar_agenda'), params)
        self.assertEqual(response.status_code, 200, response.content)
        return response.json()


class CalendarSeedTest(CalendarTestBase):
    def test_default_categories_and_permissions(self):
        self.assertEqual(self.revisions.default_visibility, CalendarVisibility.BOARD)
        self.assertTrue(self.revisions.default_track_completion)
        self.assertEqual(self.revisions.document_category.name, 'Revize a kontroly')
        self.assertEqual(self.operations.default_visibility, CalendarVisibility.PUBLIC)


class CalendarVisibilityTest(CalendarTestBase):
    @classmethod
    def setUpTestData(cls):
        super().setUpTestData()
        start = date.today() + timedelta(days=5)
        CalendarEvent.objects.create(
            title='Odstávka vody', category=cls.operations, start_date=start, visibility=CalendarVisibility.PUBLIC
        )
        CalendarEvent.objects.create(
            title='Shromáždění', category=cls.meetings, start_date=start, visibility=CalendarVisibility.OWNERS
        )
        cls.internal = CalendarEvent.objects.create(
            title='Revize výtahu', category=cls.revisions, start_date=start, visibility=CalendarVisibility.BOARD
        )

    def titles(self):
        return sorted(i['title'] for i in self.agenda()['results'])

    def test_anonymous_sees_only_public(self):
        self.assertEqual(self.titles(), ['Odstávka vody'])

    def test_user_without_calendar_permission_sees_only_public(self):
        self.client.login(username='outsider', password='pwd')
        self.assertEqual(self.titles(), ['Odstávka vody'])

    def test_owner_sees_public_and_owner_events(self):
        self.client.login(username='owner', password='pwd')
        self.assertEqual(self.titles(), ['Odstávka vody', 'Shromáždění'])

    def test_board_sees_everything(self):
        self.client.login(username='board', password='pwd')
        self.assertEqual(self.titles(), ['Odstávka vody', 'Revize výtahu', 'Shromáždění'])

    def test_internal_event_detail_is_hidden_from_owner(self):
        self.client.login(username='owner', password='pwd')
        url = reverse('api_calendar_event_detail', kwargs={'pk': self.internal.pk})
        self.assertEqual(self.client.get(url).status_code, 404)

    def test_owner_does_not_see_contacts(self):
        public = CalendarEvent.objects.get(title='Shromáždění')
        public.responsible_user = self.board_user
        public.save()
        self.client.login(username='owner', password='pwd')
        data = self.client.get(reverse('api_calendar_event_detail', kwargs={'pk': public.pk})).json()
        self.assertIsNone(data['responsible_user'])
        self.assertEqual(data['documents'], [])

    def test_owner_cannot_write(self):
        self.client.login(username='owner', password='pwd')
        response = self.client.post(
            reverse('api_calendar_event_list'),
            {'title': 'X', 'category': self.meetings.pk, 'start_date': '2027-01-01'},
            content_type='application/json',
        )
        self.assertEqual(response.status_code, 403)

    def test_page_requires_permission(self):
        self.assertEqual(self.client.get(reverse('calendar')).status_code, 302)
        self.client.login(username='owner', password='pwd')
        response = self.client.get(reverse('calendar'))
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, 'id="calendar-root"')
        self.assertContains(response, 'data-can-edit="0"')


class CalendarRecurrenceTest(CalendarTestBase):
    def test_fixed_monthly_series(self):
        start = date(2027, 1, 31)
        event = self.make_event(
            start_date=start,
            recurrence=CalendarEvent.RECURRENCE_FIXED,
            recurrence_freq=CalendarEvent.FREQ_MONTHLY,
            recurrence_until=date(2027, 4, 30),
        )
        dates = cal.planned_dates(event, date(2027, 12, 31))
        self.assertEqual(dates, [date(2027, 1, 31), date(2027, 2, 28), date(2027, 3, 31), date(2027, 4, 30)])

    def test_cancelled_and_moved_occurrences(self):
        event = self.make_event(
            start_date=date(2027, 1, 5),
            recurrence=CalendarEvent.RECURRENCE_FIXED,
            recurrence_freq=CalendarEvent.FREQ_WEEKLY,
            recurrence_interval=2,
        )
        CalendarOccurrence.objects.create(event=event, planned_date=date(2027, 1, 19), cancelled=True)
        CalendarOccurrence.objects.create(event=event, planned_date=date(2027, 2, 2), moved_to=date(2027, 2, 3))
        items = cal.event_items(event, date(2027, 1, 1), date(2027, 2, 10), date(2027, 1, 1))
        self.assertEqual([i.date for i in items], [date(2027, 1, 5), date(2027, 2, 3)])

    def test_after_done_counts_from_actual_date(self):
        event = self.make_event(
            category=self.revisions,
            start_date=date(2025, 3, 1),
            recurrence=CalendarEvent.RECURRENCE_AFTER_DONE,
            recurrence_freq=CalendarEvent.FREQ_YEARLY,
            recurrence_interval=5,
        )
        overrides = {}
        self.assertEqual(cal.next_due_date(event, overrides), date(2025, 3, 1))
        occ = CalendarOccurrence.objects.create(
            event=event, planned_date=date(2025, 3, 1), done_date=date(2025, 5, 20)
        )
        self.assertEqual(cal.next_due_date(event, {occ.planned_date: occ}), date(2030, 5, 20))

    def test_tracked_past_occurrence_is_overdue_untracked_is_past(self):
        past = self.today - timedelta(days=3)
        tracked = self.make_event(category=self.revisions, start_date=past, track_completion=True)
        meeting = self.make_event(start_date=past)
        self.assertEqual(cal.event_items(tracked, past, self.today, self.today)[0].status, cal.STATUS_OVERDUE)
        self.assertEqual(cal.event_items(meeting, past, self.today, self.today)[0].status, cal.STATUS_PAST)

    def test_overdue_items_are_included_on_request(self):
        self.make_event(
            title='Stará revize',
            category=self.revisions,
            start_date=self.today - timedelta(days=40),
            track_completion=True,
            visibility=CalendarVisibility.BOARD,
        )
        self.client.login(username='board', password='pwd')
        self.assertEqual(self.agenda(source='event')['results'], [])
        results = self.agenda(source='event', overdue=1)['results']
        self.assertEqual([(i['title'], i['status']) for i in results], [('Stará revize', 'overdue')])


class CalendarCrudTest(CalendarTestBase):
    def setUp(self):
        super().setUp()
        self.client.login(username='board', password='pwd')

    def test_create_with_new_supplier(self):
        response = self.client.post(
            reverse('api_calendar_event_list'),
            {
                'title': 'Revize hromosvodu',
                'category': self.revisions.pk,
                'start_date': '2027-06-01',
                'start_time': '09:00',
                'recurrence': 'after_done',
                'recurrence_freq': 'yearly',
                'recurrence_interval': 5,
                'visibility': 'board',
                'counterparty_name': 'Elektro Novák',
            },
            content_type='application/json',
        )
        self.assertEqual(response.status_code, 201, response.content)
        event = CalendarEvent.objects.get(pk=response.json()['id'])
        self.assertEqual(event.counterparty.name, 'Elektro Novák')
        self.assertEqual(event.start_time, time(9, 0))
        self.assertEqual(event.created_by_user, self.board_user)
        self.assertTrue(event.tracks_completion)

    def test_end_before_start_is_rejected(self):
        response = self.client.post(
            reverse('api_calendar_event_list'),
            {'title': 'X', 'category': self.meetings.pk, 'start_date': '2027-06-02', 'end_date': '2027-06-01'},
            content_type='application/json',
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn('end_date', response.json())

    def test_complete_with_protocol_creates_document(self):
        event = self.make_event(
            title='Revize plynu',
            category=self.revisions,
            start_date=self.today,
            recurrence=CalendarEvent.RECURRENCE_AFTER_DONE,
            recurrence_freq=CalendarEvent.FREQ_YEARLY,
            recurrence_interval=3,
            visibility=CalendarVisibility.BOARD,
        )
        done = self.today - timedelta(days=1)
        response = self.client.post(
            reverse('api_calendar_event_complete', kwargs={'pk': event.pk}),
            {
                'planned_date': self.today.isoformat(),
                'done_date': done.isoformat(),
                'result': 'defects',
                'note': 'Netěsnost u ventilu',
                'files': [SimpleUploadedFile('protokol.pdf', b'%PDF-1.4 test', content_type='application/pdf')],
            },
        )
        self.assertEqual(response.status_code, 200, response.content)
        data = response.json()
        occ = CalendarOccurrence.objects.get(event=event)
        self.assertEqual(occ.done_date, done)
        self.assertEqual(occ.result, 'defects')
        link = CalendarEventDocument.objects.get(event=event)
        self.assertEqual(link.occurrence, occ)
        self.assertEqual(link.role, CalendarEventDocument.ROLE_PROTOCOL)
        self.assertEqual(link.document.category, self.revisions.document_category)
        self.assertEqual(link.document.documentfile_set.count(), 1)
        self.assertEqual(data['history'][0]['documents'][0]['document']['id'], link.document_id)
        self.assertEqual(data['upcoming'][0]['date'], add_months(done, 36).isoformat())

    def test_cancel_and_reset_occurrence(self):
        event = self.make_event(start_date=self.today + timedelta(days=3))
        url = reverse('api_calendar_event_occurrence', kwargs={'pk': event.pk})
        planned = event.start_date.isoformat()
        response = self.client.post(url, {'planned_date': planned, 'cancelled': True}, content_type='application/json')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()['upcoming'], [])
        response = self.client.delete(f'{url}?planned_date={planned}')
        self.assertEqual(len(response.json()['upcoming']), 1)

    def test_attach_and_detach_existing_document(self):
        event = self.make_event()
        doc = Document.objects.create(title='Pozvánka', category=DocumentCategory.objects.first())
        url = reverse('api_calendar_event_documents', kwargs={'pk': event.pk})
        response = self.client.post(url, {'document': doc.pk, 'role': 'invitation'}, content_type='application/json')
        self.assertEqual(response.status_code, 201, response.content)
        self.assertEqual(response.json()['documents'][0]['document']['title'], 'Pozvánka')
        again = self.client.post(url, {'document': doc.pk, 'role': 'invitation'}, content_type='application/json')
        self.assertEqual(again.status_code, 400)
        link = CalendarEventDocument.objects.get()
        response = self.client.delete(
            reverse('api_calendar_event_document_detail', kwargs={'pk': event.pk, 'link_id': link.pk})
        )
        self.assertEqual(response.json()['documents'], [])

    def test_category_with_events_cannot_be_deleted(self):
        self.make_event()
        response = self.client.delete(reverse('api_calendar_category_detail', kwargs={'pk': self.meetings.pk}))
        self.assertEqual(response.status_code, 409)


class CalendarVirtualItemsTest(CalendarTestBase):
    def test_document_and_project_deadlines_for_board_only(self):
        contracts = DocumentCategory.objects.get(tracking=DocumentCategory.TRACKING_VALIDITY, order=10)
        Document.objects.create(
            title='Úklid', category=contracts, valid_to=self.today + timedelta(days=40), notice_period_days=30
        )
        status = ProjectStatus.objects.create(name='Otevřený', order=1)
        Project.objects.create(
            subject='Zateplení',
            slug='zatepleni',
            description='',
            created_by_user=self.board_user,
            status=status,
            deadline=self.today + timedelta(days=20),
        )
        self.client.login(username='board', password='pwd')
        results = self.agenda()['results']
        self.assertEqual(
            [(i['source'], i['title'], i['date']) for i in results],
            [
                ('document', 'Úklid', (self.today + timedelta(days=10)).isoformat()),
                ('project', 'Zateplení', (self.today + timedelta(days=20)).isoformat()),
            ],
        )
        self.client.logout()
        self.client.login(username='owner', password='pwd')
        self.assertEqual(self.agenda()['results'], [])

    def test_document_linked_to_event_is_not_duplicated(self):
        revisions = DocumentCategory.objects.get(tracking=DocumentCategory.TRACKING_REVIEW)
        doc = Document.objects.create(
            title='Revize komínů', category=revisions, next_review_date=self.today + timedelta(days=15)
        )
        self.client.login(username='board', password='pwd')
        self.assertEqual(len(self.agenda(source='document')['results']), 1)
        event = self.make_event(category=self.revisions)
        CalendarEventDocument.objects.create(event=event, document=doc)
        self.assertEqual(self.agenda(source='document')['results'], [])


class ImportDocumentReviewsTest(CalendarTestBase):
    def test_converts_review_documents(self):
        revisions = DocumentCategory.objects.get(tracking=DocumentCategory.TRACKING_REVIEW)
        doc = Document.objects.create(
            title='Revize hasicích přístrojů',
            category=revisions,
            last_review_date=date(2026, 3, 10),
            review_interval_months=12,
            next_review_date=date(2027, 4, 1),
        )
        Document.objects.create(title='Bez data', category=revisions)
        out = StringIO()
        call_command('svjis_calendar_import_document_reviews', stdout=out)
        self.assertIn('Converted: 1, skipped: 1', out.getvalue())
        event = CalendarEvent.objects.get(title='Revize hasicích přístrojů')
        self.assertEqual(event.recurrence, CalendarEvent.RECURRENCE_AFTER_DONE)
        self.assertEqual(event.category, self.revisions)
        link = CalendarEventDocument.objects.get(document=doc)
        self.assertEqual(link.occurrence.done_date, date(2026, 3, 10))
        # The hand-set next review date is kept.
        items = cal.upcoming_for_event(event, date(2026, 6, 1))
        self.assertEqual(items[0].date, date(2027, 4, 1))
        # Running again does not duplicate.
        call_command('svjis_calendar_import_document_reviews', stdout=StringIO())
        self.assertEqual(CalendarEvent.objects.filter(title='Revize hasicích přístrojů').count(), 1)
