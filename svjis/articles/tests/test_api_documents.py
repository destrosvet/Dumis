import shutil
import tempfile
from datetime import date, timedelta

from django.contrib.auth.models import Group, Permission, User
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from django.urls import reverse

from ..models import Counterparty, Document, DocumentCategory, DocumentFile, Tag, add_months, normalize_search_text


def _perm(codename):
    return Permission.objects.get(content_type__app_label='articles', codename=codename)


class DocumentAPITestBase(TestCase):
    @classmethod
    def setUpTestData(cls):
        board = Group.objects.create(name='board')
        board.permissions.add(_perm('svjis_view_documents'), _perm('svjis_edit_documents'))
        readers = Group.objects.create(name='readers')
        readers.permissions.add(_perm('svjis_view_documents'))

        cls.editor = User.objects.create_user('editor', password='pwd', first_name='Eva', last_name='Editorová')
        cls.editor.groups.add(board)
        cls.reader = User.objects.create_user('reader', password='pwd', first_name='Rudolf', last_name='Čtenář')
        cls.reader.groups.add(readers)
        cls.outsider = User.objects.create_user('outsider', password='pwd')

        # Seeded by the 0024 data migration.
        cls.contracts = DocumentCategory.objects.get(tracking=DocumentCategory.TRACKING_VALIDITY, order=10)
        cls.revisions = DocumentCategory.objects.get(tracking=DocumentCategory.TRACKING_REVIEW)
        cls.finance = DocumentCategory.objects.get(name='Finance')
        cls.insurer = Counterparty.objects.create(name='Kooperativa pojišťovna')

    def setUp(self):
        self._media_dir = tempfile.mkdtemp()
        self._media_override = override_settings(MEDIA_ROOT=self._media_dir)
        self._media_override.enable()

    def tearDown(self):
        self._media_override.disable()
        shutil.rmtree(self._media_dir, ignore_errors=True)


class DocumentPermissionTest(DocumentAPITestBase):
    def test_anonymous_is_rejected(self):
        self.assertEqual(self.client.get(reverse('api_document_list')).status_code, 403)

    def test_user_without_permission_is_rejected(self):
        self.client.login(username='outsider', password='pwd')
        self.assertEqual(self.client.get(reverse('api_document_list')).status_code, 403)
        self.assertEqual(self.client.get(reverse('documents')).status_code, 302)

    def test_reader_can_list_but_not_create(self):
        self.client.login(username='reader', password='pwd')
        self.assertEqual(self.client.get(reverse('api_document_list')).status_code, 200)
        response = self.client.post(
            reverse('api_document_list'), {'title': 'X', 'category': self.finance.pk}, content_type='application/json'
        )
        self.assertEqual(response.status_code, 403)

    def test_page_renders_for_reader(self):
        self.client.login(username='reader', password='pwd')
        response = self.client.get(reverse('documents'))
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, 'id="documents-root"')
        self.assertContains(response, 'data-can-edit="0"')


class DocumentCrudTest(DocumentAPITestBase):
    def setUp(self):
        super().setUp()
        self.client.login(username='editor', password='pwd')

    def test_create_with_tags_and_read_detail(self):
        tag = Tag.objects.create(name='pojištění')
        response = self.client.post(
            reverse('api_document_list'),
            {
                'title': 'Pojištění domu',
                'category': self.contracts.pk,
                'counterparty': self.insurer.pk,
                'reference_number': 'POJ-123',
                'valid_from': '2026-01-01',
                'valid_to': '2027-12-31',
                'notice_period_days': 42,
                'tag_ids': [tag.pk],
            },
            content_type='application/json',
        )
        self.assertEqual(response.status_code, 201, response.content)
        document = Document.objects.get()
        self.assertEqual(document.created_by_user, self.editor)
        self.assertIn('pojisteni', document.search_text)

        detail = self.client.get(reverse('api_document_detail', kwargs={'pk': document.pk})).json()
        self.assertEqual(detail['category']['name'], self.contracts.name)
        self.assertEqual(detail['counterparty']['name'], 'Kooperativa pojišťovna')
        self.assertEqual([t['name'] for t in detail['tags']], ['pojištění'])
        self.assertEqual(detail['action_date'], str(date(2027, 12, 31) - timedelta(days=42)))

    def test_valid_to_before_valid_from_is_rejected(self):
        response = self.client.post(
            reverse('api_document_list'),
            {'title': 'X', 'category': self.contracts.pk, 'valid_from': '2026-05-01', 'valid_to': '2026-01-01'},
            content_type='application/json',
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn('valid_to', response.json())

    def test_patch_archive_hides_from_default_list(self):
        document = Document.objects.create(title='Stará smlouva', category=self.contracts)
        response = self.client.patch(
            reverse('api_document_detail', kwargs={'pk': document.pk}),
            {'archived': True},
            content_type='application/json',
        )
        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(self.client.get(reverse('api_document_list')).json()['count'], 0)
        archived = self.client.get(reverse('api_document_list') + '?archived=1').json()
        self.assertEqual([d['title'] for d in archived['results']], ['Stará smlouva'])
        self.assertEqual(archived['results'][0]['status'], 'archived')

    def test_create_counterparty(self):
        response = self.client.post(
            reverse('api_counterparty_list'), {'name': 'O2 Czech Republic'}, content_type='application/json'
        )
        self.assertEqual(response.status_code, 201, response.content)
        self.assertTrue(Counterparty.objects.filter(name='O2 Czech Republic').exists())

    def test_create_tag_inline_reuses_existing_name(self):
        response = self.client.post(
            reverse('api_document_tag_list'), {'name': ' Kotelna '}, content_type='application/json'
        )
        self.assertEqual(response.status_code, 201, response.content)
        self.assertEqual(response.json()['name'], 'Kotelna')
        again = self.client.post(
            reverse('api_document_tag_list'), {'name': 'kotelna'}, content_type='application/json'
        )
        self.assertEqual(again.status_code, 200)
        self.assertEqual(again.json()['id'], response.json()['id'])
        self.assertEqual(Tag.objects.filter(name__iexact='kotelna').count(), 1)

    def test_reader_cannot_create_tag(self):
        self.client.logout()
        self.client.login(username='reader', password='pwd')
        response = self.client.post(reverse('api_document_tag_list'), {'name': 'X'}, content_type='application/json')
        self.assertEqual(response.status_code, 403)

    def test_responsible_user_list_contains_only_document_users(self):
        names = [u['last_name'] for u in self.client.get(reverse('api_document_user_list')).json()]
        self.assertIn('Editorová', names)
        self.assertIn('Čtenář', names)
        self.assertNotIn('', names)


class DocumentFileTest(DocumentAPITestBase):
    def setUp(self):
        super().setUp()
        self.document = Document.objects.create(title='Revize komínů 2026', category=self.revisions)

    def _upload(self, name='zprava.pdf', content=b'%PDF-1.4 test'):
        return self.client.post(
            reverse('api_document_file_upload', kwargs={'pk': self.document.pk}),
            {'file': SimpleUploadedFile(name, content, content_type='application/pdf'), 'description': 'Zpráva'},
        )

    def test_upload_download_delete(self):
        self.client.login(username='editor', password='pwd')
        response = self._upload()
        self.assertEqual(response.status_code, 201, response.content)
        file_data = response.json()
        self.assertEqual(file_data['size'], len(b'%PDF-1.4 test'))
        self.document.refresh_from_db()
        self.assertIn('zprava', self.document.search_text)

        download = self.client.get(file_data['download_url'])
        self.assertEqual(download.status_code, 200)
        self.assertEqual(b''.join(download.streaming_content), b'%PDF-1.4 test')
        self.assertEqual(download.headers['X-Frame-Options'], 'SAMEORIGIN')

        response = self.client.delete(
            reverse('api_document_file_detail', kwargs={'pk': self.document.pk, 'file_id': file_data['id']})
        )
        self.assertEqual(response.status_code, 204)
        self.assertFalse(DocumentFile.objects.exists())

    def test_download_requires_permission(self):
        self.client.login(username='editor', password='pwd')
        url = self._upload().json()['download_url']
        self.client.logout()
        self.client.login(username='outsider', password='pwd')
        self.assertEqual(self.client.get(url).status_code, 403)

    def test_reader_cannot_upload(self):
        self.client.login(username='reader', password='pwd')
        self.assertEqual(self._upload().status_code, 403)

    def test_delete_document_removes_files(self):
        self.client.login(username='editor', password='pwd')
        self._upload()
        response = self.client.delete(reverse('api_document_detail', kwargs={'pk': self.document.pk}))
        self.assertEqual(response.status_code, 204)
        self.assertFalse(Document.objects.exists())
        self.assertFalse(DocumentFile.objects.exists())


class DocumentSearchAndFilterTest(DocumentAPITestBase):
    def setUp(self):
        super().setUp()
        self.client.login(username='reader', password='pwd')
        today = date.today()
        self.insurance = Document.objects.create(
            title='Pojištění domu',
            category=self.contracts,
            counterparty=self.insurer,
            valid_to=today + timedelta(days=60),
            notice_period_days=30,
        )
        self.internet = Document.objects.create(
            title='Internet pro dům', category=self.contracts, valid_to=today + timedelta(days=400)
        )
        self.chimney = Document.objects.create(
            title='Revize komínů', category=self.revisions, next_review_date=today - timedelta(days=1)
        )
        self.statement = Document.objects.create(title='Účetní závěrka 2025', category=self.finance)

    def _titles(self, query=''):
        response = self.client.get(reverse('api_document_list') + query)
        self.assertEqual(response.status_code, 200, response.content)
        return sorted(d['title'] for d in response.json()['results'])

    def test_search_ignores_diacritics_and_case(self):
        self.assertEqual(self._titles('?search=POJISTENI'), ['Pojištění domu'])
        self.assertEqual(self._titles('?search=zaverka'), ['Účetní závěrka 2025'])

    def test_search_matches_counterparty_and_all_words(self):
        self.assertEqual(self._titles('?search=kooperativa'), ['Pojištění domu'])
        self.assertEqual(self._titles('?search=dům internet'), ['Internet pro dům'])

    def test_search_matches_tags(self):
        tag = Tag.objects.create(name='Kominík')
        self.client.logout()
        self.client.login(username='editor', password='pwd')
        self.client.patch(
            reverse('api_document_detail', kwargs={'pk': self.chimney.pk}),
            {'tag_ids': [tag.pk]},
            content_type='application/json',
        )
        self.assertEqual(self._titles('?search=kominik'), ['Revize komínů'])

    def test_filter_by_category(self):
        self.assertEqual(self._titles(f'?category={self.revisions.pk}'), ['Revize komínů'])

    def test_status(self):
        self.assertEqual(self.insurance.get_status(), Document.STATUS_ATTENTION)
        self.assertEqual(self.internet.get_status(), Document.STATUS_VALID)
        self.assertEqual(self.chimney.get_status(), Document.STATUS_OVERDUE)
        self.assertEqual(self.statement.get_status(), Document.STATUS_VALID)
        self.assertEqual(self._titles('?status=overdue'), ['Revize komínů'])

    def test_next_review_is_computed_from_last_review(self):
        doc = Document.objects.create(title='Revize', category=self.revisions, last_review_date=date(2026, 1, 31))
        self.assertEqual(doc.next_review_date, date(2027, 1, 31))


class DocumentHelpersTest(TestCase):
    def test_normalize_search_text(self):
        self.assertEqual(normalize_search_text('Pojištění Ř'), 'pojisteni r')

    def test_add_months_clamps_day(self):
        self.assertEqual(add_months(date(2026, 1, 31), 1), date(2026, 2, 28))
        self.assertEqual(add_months(date(2026, 11, 15), 14), date(2028, 1, 15))


class DocumentCategoryManagementTest(DocumentAPITestBase):
    def setUp(self):
        super().setUp()
        self.client.login(username='editor', password='pwd')

    def test_reader_cannot_manage_categories(self):
        self.client.logout()
        self.client.login(username='reader', password='pwd')
        response = self.client.post(
            reverse('api_document_category_list'), {'name': 'Nová'}, content_type='application/json'
        )
        self.assertEqual(response.status_code, 403)
        response = self.client.delete(reverse('api_document_category_detail', args=[self.finance.pk]))
        self.assertEqual(response.status_code, 403)

    def test_create_goes_to_end_and_rejects_duplicate_name(self):
        response = self.client.post(
            reverse('api_document_category_list'),
            {'name': '  Energie ', 'color': 'orange', 'tracking': 'validity'},
            content_type='application/json',
        )
        self.assertEqual(response.status_code, 201, response.content)
        self.assertEqual(response.json()['name'], 'Energie')
        last_order = DocumentCategory.objects.exclude(name='Energie').order_by('-order').first().order
        self.assertGreater(response.json()['order'], last_order)

        response = self.client.post(
            reverse('api_document_category_list'), {'name': 'energie'}, content_type='application/json'
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn('name', response.json())

    def test_rename_and_interval_only_for_review(self):
        url = reverse('api_document_category_detail', args=[self.finance.pk])
        response = self.client.patch(
            url, {'name': 'Účetnictví', 'default_review_interval_months': 12}, content_type='application/json'
        )
        self.assertEqual(response.status_code, 200, response.content)
        self.finance.refresh_from_db()
        self.assertEqual(self.finance.name, 'Účetnictví')
        self.assertIsNone(self.finance.default_review_interval_months)

    def test_delete_only_empty_category(self):
        Document.objects.create(title='Závěrka 2025', category=self.finance, archived=True)
        response = self.client.delete(reverse('api_document_category_detail', args=[self.finance.pk]))
        self.assertEqual(response.status_code, 409)
        self.assertTrue(DocumentCategory.objects.filter(pk=self.finance.pk).exists())

        empty = DocumentCategory.objects.create(name='Prázdná')
        response = self.client.delete(reverse('api_document_category_detail', args=[empty.pk]))
        self.assertEqual(response.status_code, 204)
        self.assertFalse(DocumentCategory.objects.filter(pk=empty.pk).exists())

    def test_reorder(self):
        ids = list(DocumentCategory.objects.order_by('order').values_list('pk', flat=True))
        ids.reverse()
        response = self.client.post(
            reverse('api_document_category_reorder'), {'ids': ids}, content_type='application/json'
        )
        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual([c['id'] for c in response.json()], ids)

        response = self.client.post(
            reverse('api_document_category_reorder'), {'ids': [ids[0], ids[0]]}, content_type='application/json'
        )
        self.assertEqual(response.status_code, 400)

    def test_hidden_category_rejects_new_documents_but_keeps_existing(self):
        existing = Document.objects.create(title='Stará smlouva', category=self.finance)
        self.finance.hidden = True
        self.finance.save()

        response = self.client.post(
            reverse('api_document_list'),
            {'title': 'Nová', 'category': self.finance.pk},
            content_type='application/json',
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn('category', response.json())

        response = self.client.patch(
            reverse('api_document_detail', args=[existing.pk]),
            {'title': 'Stará smlouva (upraveno)', 'category': self.finance.pk},
            content_type='application/json',
        )
        self.assertEqual(response.status_code, 200, response.content)

    def test_side_menu_hides_empty_hidden_category_and_links_management(self):
        self.finance.hidden = True
        self.finance.save()
        response = self.client.get(reverse('documents'))
        self.assertNotContains(response, f'category={self.finance.pk}"')
        self.assertContains(response, '#/categories')

        self.client.logout()
        self.client.login(username='reader', password='pwd')
        self.assertNotContains(self.client.get(reverse('documents')), '#/categories')
