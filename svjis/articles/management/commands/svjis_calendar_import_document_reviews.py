from django.core.management.base import BaseCommand
from django.db import transaction

from articles import models


class Command(BaseCommand):
    help = (
        "Converts documents with periodic review tracking into recurring calendar events "
        "(repeating after they were last done), with the document attached. Safe to run repeatedly."
    )

    def add_arguments(self, parser):
        parser.add_argument('--dry-run', action='store_true', help="Only list what would be converted.")

    def handle(self, *args, dry_run=False, **options):
        linked = set(models.CalendarEventDocument.objects.values_list('document_id', flat=True))
        documents = (
            models.Document.objects.filter(archived=False, category__tracking=models.DocumentCategory.TRACKING_REVIEW)
            .exclude(pk__in=linked)
            .select_related('category')
        )
        converted = skipped = 0
        for doc in documents:
            if not (doc.last_review_date or doc.next_review_date):
                self.stdout.write(f"Skipped (no review date): {doc.title}")
                skipped += 1
                continue
            category = self._calendar_category(doc.category)
            if category is None:
                self.stderr.write("No calendar category to put revisions in; create one first.")
                return
            self.stdout.write(f"{'Would convert' if dry_run else 'Converting'}: {doc.title}")
            if not dry_run:
                self._convert(doc, category)
            converted += 1
        self.stdout.write(f"Converted: {converted}, skipped: {skipped}{' (dry run)' if dry_run else ''}")

    @staticmethod
    def _calendar_category(document_category):
        return (
            models.CalendarCategory.objects.filter(document_category=document_category).first()
            or models.CalendarCategory.objects.filter(default_track_completion=True, hidden=False).first()
        )

    @transaction.atomic
    def _convert(self, doc, category):
        interval = doc.effective_review_interval_months or 12
        event = models.CalendarEvent.objects.create(
            title=doc.title,
            category=category,
            description=doc.description,
            start_date=doc.last_review_date or doc.next_review_date,
            recurrence=models.CalendarEvent.RECURRENCE_AFTER_DONE,
            recurrence_freq=models.CalendarEvent.FREQ_MONTHLY,
            recurrence_interval=interval,
            track_completion=True,
            visibility=category.default_visibility,
            responsible_user=doc.responsible_user,
            counterparty=doc.counterparty,
        )
        if doc.last_review_date:
            done = models.CalendarOccurrence.objects.create(
                event=event, planned_date=doc.last_review_date, done_date=doc.last_review_date
            )
            models.CalendarEventDocument.objects.create(
                event=event, occurrence=done, document=doc, role=models.CalendarEventDocument.ROLE_PROTOCOL
            )
            # A next review date set by hand (not the computed one) is kept by moving the next occurrence.
            computed = event.step(doc.last_review_date)
            if doc.next_review_date and doc.next_review_date != computed:
                models.CalendarOccurrence.objects.create(
                    event=event, planned_date=computed, moved_to=doc.next_review_date
                )
        else:
            models.CalendarEventDocument.objects.create(
                event=event, document=doc, role=models.CalendarEventDocument.ROLE_OTHER
            )
        return event
