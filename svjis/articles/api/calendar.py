"""REST API for the Calendar: revisions, deadlines, meetings and other dated events of the building."""

from datetime import date, timedelta
from pathlib import PurePosixPath

from django.contrib.auth.models import Permission, User
from django.db import transaction
from django.db.models import Count, Q
from django.shortcuts import get_object_or_404
from django.utils.translation import gettext_lazy as _
from rest_framework import generics, serializers, status
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import SAFE_METHODS, BasePermission
from rest_framework.response import Response
from rest_framework.views import APIView

from .. import models
from ..permissions import svjis_edit_calendar, svjis_view_documents
from ..services import calendar as cal
from .documents import DocumentFileUploadSerializer, UserSlimSerializer

AGENDA_MAX_DAYS = 3 * 366


# Permissions
#####################


class CalendarReadAnyWriteBoard(BasePermission):
    """Anyone may read (what they see is filtered by visibility); writing needs svjis_edit_calendar."""

    message = _("You do not have permission to perform this action.")

    def has_permission(self, request, view):
        if request.method in SAFE_METHODS:
            return True
        user = request.user
        return bool(user and user.is_authenticated and user.has_perm(svjis_edit_calendar))


class CalendarBoardOnly(BasePermission):
    message = _("You do not have permission to perform this action.")

    def has_permission(self, request, view):
        return cal.is_board(request.user)


def _parse_date(value, name):
    try:
        return date.fromisoformat(value)
    except (TypeError, ValueError):
        raise serializers.ValidationError({name: _("Enter a valid date.")}) from None


# Serializers
#####################


class CalendarCategorySerializer(serializers.ModelSerializer):
    events_count = serializers.IntegerField(read_only=True, required=False)

    class Meta:
        model = models.CalendarCategory
        fields = [
            'id',
            'name',
            'order',
            'color',
            'default_visibility',
            'default_track_completion',
            'document_category',
            'hidden',
            'events_count',
        ]

    def validate_name(self, value):
        value = value.strip()
        if not value:
            raise serializers.ValidationError(_("This field may not be blank."))
        others = models.CalendarCategory.objects.filter(name__iexact=value)
        if self.instance is not None:
            others = others.exclude(pk=self.instance.pk)
        if others.exists():
            raise serializers.ValidationError(_("A category with this name already exists."))
        return value


class CalendarEventSerializer(serializers.ModelSerializer):
    # The form types a supplier's name; an unknown one is created in the shared counterparty list.
    counterparty_name = serializers.CharField(write_only=True, required=False, allow_blank=True, max_length=100)

    class Meta:
        model = models.CalendarEvent
        fields = [
            'id',
            'title',
            'category',
            'description',
            'location',
            'subject',
            'entrance',
            'start_date',
            'start_time',
            'end_date',
            'end_time',
            'recurrence',
            'recurrence_freq',
            'recurrence_interval',
            'recurrence_until',
            'track_completion',
            'visibility',
            'responsible_user',
            'counterparty',
            'counterparty_name',
            'archived',
            'created_date',
            'updated_date',
        ]
        read_only_fields = ['created_date', 'updated_date']

    def validate_category(self, value):
        if value.hidden and getattr(self.instance, 'category_id', None) != value.pk:
            raise serializers.ValidationError(_("This category is hidden."))
        return value

    def validate_recurrence_interval(self, value):
        if value < 1:
            raise serializers.ValidationError(_("Ensure this value is greater than or equal to 1."))
        return value

    def validate(self, attrs):
        def get(name):
            return attrs.get(name, getattr(self.instance, name, None))

        start, end = get('start_date'), get('end_date')
        if start and end and end < start:
            raise serializers.ValidationError({'end_date': _("The end must not be earlier than the start.")})
        if start and end == start and get('start_time') and get('end_time') and get('end_time') < get('start_time'):
            raise serializers.ValidationError({'end_time': _("The end must not be earlier than the start.")})
        until = get('recurrence_until')
        if start and until and until < start:
            raise serializers.ValidationError({'recurrence_until': _("The end must not be earlier than the start.")})
        if get('end_time') and not get('start_time'):
            attrs['end_time'] = None

        if 'counterparty_name' in attrs:
            name = attrs.pop('counterparty_name').strip()
            if not name:
                attrs['counterparty'] = None
            else:
                existing = models.Counterparty.objects.filter(name__iexact=name).first()
                attrs['counterparty'] = existing or models.Counterparty.objects.create(name=name)
        return attrs

    def to_representation(self, instance):
        data = super().to_representation(instance)
        request = self.context.get('request')
        user = request.user if request else None
        board = cal.is_board(user)
        data['category'] = CalendarCategorySerializer(instance.category).data
        data['tracks_completion'] = instance.tracks_completion
        data['entrance'] = (
            {'id': instance.entrance_id, 'description': instance.entrance.description} if instance.entrance else None
        )
        # Who does it and with whom is internal: the public and owners see the event, not the contacts.
        if board:
            cp = instance.counterparty
            data['counterparty'] = (
                {
                    'id': cp.pk,
                    'name': cp.name,
                    'registration_no': cp.registration_no,
                    'contact_person': cp.contact_person,
                    'email': cp.email,
                    'phone': cp.phone,
                }
                if cp
                else None
            )
            data['responsible_user'] = (
                UserSlimSerializer(instance.responsible_user).data if instance.responsible_user else None
            )
            data['created_by'] = (
                UserSlimSerializer(instance.created_by_user).data if instance.created_by_user else None
            )
        else:
            data['counterparty'] = None
            data['responsible_user'] = None
            data.pop('created_date', None)
            data.pop('updated_date', None)

        if self.context.get('with_next'):
            upcoming = cal.upcoming_for_event(instance, self.context.get('today') or date.today(), count=1)
            data['next'] = item_to_dict(upcoming[0]) if upcoming else None

        if self.context.get('detail'):
            today = self.context.get('today') or date.today()
            data['upcoming'] = [item_to_dict(i) for i in cal.upcoming_for_event(instance, today)]
            show_documents = bool(user and user.is_authenticated and user.has_perm(svjis_view_documents))
            links = list(instance.document_links.select_related('document', 'occurrence')) if show_documents else []
            data['documents'] = [link_to_dict(link) for link in links if link.occurrence_id is None]
            history = []
            for occ in instance.occurrences.select_related('done_by_user').order_by('-planned_date'):
                history.append(
                    {
                        'id': occ.pk,
                        'planned_date': occ.planned_date,
                        'done_date': occ.done_date,
                        'done_by': UserSlimSerializer(occ.done_by_user).data if board and occ.done_by_user else None,
                        'result': occ.result,
                        'note': occ.note if board else '',
                        'cancelled': occ.cancelled,
                        'moved_to': occ.moved_to,
                        'documents': [link_to_dict(link) for link in links if link.occurrence_id == occ.pk],
                    }
                )
            data['history'] = history
        return data


def link_to_dict(link):
    return {
        'id': link.pk,
        'role': link.role,
        'occurrence': link.occurrence_id,
        'document': {'id': link.document_id, 'title': link.document.title, 'archived': link.document.archived},
    }


def item_to_dict(item: cal.Item) -> dict:
    return {
        'key': item.key,
        'source': item.source,
        'event_id': item.event_id,
        'title': item.title,
        'date': item.date.isoformat(),
        'planned_date': item.planned_date.isoformat(),
        'start_time': item.start_time.strftime('%H:%M') if item.start_time else None,
        'end_date': item.end_date.isoformat() if item.end_date else None,
        'end_time': item.end_time.strftime('%H:%M') if item.end_time else None,
        'status': item.status,
        'category': item.category,
        'visibility': item.visibility,
        'location': item.location,
        'subject': item.subject,
        'recurring': item.recurring,
        'tracks_completion': item.tracks_completion,
        'done_date': item.done_date.isoformat() if item.done_date else None,
        'occurrence_id': item.occurrence_id,
        'responsible': item.responsible,
        'url': item.url,
        **item.extra,
    }


# Views
#####################


class CalendarAgendaAPIView(APIView):
    """Occurrences between `from` and `to` (default: today and a year ahead) that the user may see.

    `overdue=1` adds things that are still waiting to be done from before `from`.
    `source` (event, document, project; comma separated) and `category` narrow the result.
    """

    permission_classes = [CalendarReadAnyWriteBoard]

    def get(self, request):
        params = request.query_params
        today = date.today()
        date_from = _parse_date(params['from'], 'from') if params.get('from') else today
        date_to = _parse_date(params['to'], 'to') if params.get('to') else date_from + timedelta(days=365)
        if date_to < date_from:
            raise serializers.ValidationError({'to': _("The end must not be earlier than the start.")})
        if (date_to - date_from).days > AGENDA_MAX_DAYS:
            raise serializers.ValidationError({'to': _("The range is too long.")})
        sources = None
        if params.get('source'):
            sources = set(params['source'].split(',')) & {cal.SOURCE_EVENT, cal.SOURCE_DOCUMENT, cal.SOURCE_PROJECT}
        items = cal.agenda(
            request.user,
            date_from,
            date_to,
            today=today,
            include_overdue=params.get('overdue') in ('1', 'true'),
            sources=sources,
        )
        category = params.get('category', '')
        if category.isdigit():
            items = [i for i in items if i.category.get('id') == int(category)]
        limit = params.get('limit', '')
        if limit.isdigit():
            items = items[: int(limit)]
        return Response(
            {
                'from': date_from.isoformat(),
                'to': date_to.isoformat(),
                'today': today.isoformat(),
                'can_edit': cal.is_board(request.user),
                'results': [item_to_dict(i) for i in items],
            }
        )


class CalendarEventListCreateAPIView(generics.ListCreateAPIView):
    """Event series (not occurrences): the board's list for managing them."""

    permission_classes = [CalendarReadAnyWriteBoard]
    serializer_class = CalendarEventSerializer
    pagination_class = None

    def get_queryset(self):
        params = self.request.query_params
        queryset = models.CalendarEvent.objects.filter(
            visibility__in=cal.visibility_levels(self.request.user)
        ).select_related('category', 'responsible_user', 'counterparty', 'entrance')
        archived = params.get('archived', '0')
        if archived in ('1', 'true'):
            queryset = queryset.filter(archived=True)
        elif archived != 'all':
            queryset = queryset.filter(archived=False)
        category = params.get('category', '')
        if category.isdigit():
            queryset = queryset.filter(category_id=int(category))
        return queryset.order_by('category__order', 'title', 'pk')

    def get_serializer_context(self):
        context = super().get_serializer_context()
        context['with_next'] = self.request.method == 'GET'
        return context

    def perform_create(self, serializer):
        serializer.save(created_by_user=self.request.user)


class CalendarEventDetailAPIView(generics.RetrieveUpdateDestroyAPIView):
    permission_classes = [CalendarReadAnyWriteBoard]
    serializer_class = CalendarEventSerializer

    def get_queryset(self):
        # Archived events stay reachable by link for the board; others only see live ones.
        levels = cal.visibility_levels(self.request.user)
        queryset = models.CalendarEvent.objects.filter(visibility__in=levels)
        if not cal.is_board(self.request.user):
            queryset = queryset.filter(archived=False)
        return queryset.select_related('category', 'responsible_user', 'counterparty', 'entrance', 'created_by_user')

    def get_serializer_context(self):
        context = super().get_serializer_context()
        context['detail'] = True
        return context


class OccurrenceCompleteSerializer(serializers.Serializer):
    planned_date = serializers.DateField()
    done_date = serializers.DateField()
    result = serializers.ChoiceField(
        choices=models.CalendarOccurrence.RESULT_CHOICES, required=False, allow_blank=True
    )
    note = serializers.CharField(required=False, allow_blank=True)
    document_title = serializers.CharField(required=False, allow_blank=True, max_length=200)


def _protocol_category(event):
    category = event.category.document_category
    if category is not None:
        return category
    return (
        models.DocumentCategory.objects.filter(hidden=False, tracking=models.DocumentCategory.TRACKING_NONE).first()
        or models.DocumentCategory.objects.filter(hidden=False).first()
    )


class CalendarEventCompleteAPIView(APIView):
    """Marks one occurrence as done. Uploaded files become a protocol in Documents linked to that occurrence."""

    permission_classes = [CalendarBoardOnly]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def post(self, request, pk):
        event = get_object_or_404(models.CalendarEvent, pk=pk)
        serializer = OccurrenceCompleteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        files = request.FILES.getlist('files')
        for f in files:
            file_serializer = DocumentFileUploadSerializer(data={'file': f})
            if not file_serializer.is_valid():
                return Response({'files': file_serializer.errors.get('file')}, status=status.HTTP_400_BAD_REQUEST)
        if files and not request.user.has_perm('articles.svjis_edit_documents'):
            return Response(
                {'files': [_("You do not have permission to add documents.")]}, status=status.HTTP_403_FORBIDDEN
            )
        doc_category = _protocol_category(event) if files else None
        if files and doc_category is None:
            return Response({'files': [_("There is no document category to file the protocol in.")]}, status=400)

        with transaction.atomic():
            occurrence, _created = models.CalendarOccurrence.objects.get_or_create(
                event=event, planned_date=data['planned_date']
            )
            occurrence.done_date = data['done_date']
            occurrence.done_by_user = request.user
            occurrence.result = data.get('result', '')
            occurrence.note = data.get('note', '')
            occurrence.cancelled = False
            occurrence.save()

            if files:
                done = data['done_date']
                title = data.get('document_title') or f"{event.title} – protokol {done.day}. {done.month}. {done.year}"
                document = models.Document.objects.create(
                    title=title[:200],
                    category=doc_category,
                    counterparty=event.counterparty,
                    issued_date=data['done_date'],
                    responsible_user=event.responsible_user,
                    created_by_user=request.user,
                )
                for f in files:
                    f.name = PurePosixPath(f.name.replace('\\', '/')).name
                    models.DocumentFile.objects.create(
                        document=document, file=f, size=f.size, uploaded_by_user=request.user
                    )
                document.refresh_search_text()
                models.CalendarEventDocument.objects.create(
                    event=event,
                    occurrence=occurrence,
                    document=document,
                    role=models.CalendarEventDocument.ROLE_PROTOCOL,
                )
        result = CalendarEventSerializer(event, context={'request': request, 'detail': True}).data
        return Response(result, status=status.HTTP_200_OK)


class OccurrenceUpdateSerializer(serializers.Serializer):
    planned_date = serializers.DateField()
    cancelled = serializers.BooleanField(required=False)
    moved_to = serializers.DateField(required=False, allow_null=True)


class CalendarEventOccurrenceAPIView(APIView):
    """Cancels or moves a single occurrence (POST), or resets it to the schedule (DELETE ?planned_date=)."""

    permission_classes = [CalendarBoardOnly]

    def post(self, request, pk):
        event = get_object_or_404(models.CalendarEvent, pk=pk)
        serializer = OccurrenceUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        occurrence, _created = models.CalendarOccurrence.objects.get_or_create(
            event=event, planned_date=data['planned_date']
        )
        if 'cancelled' in data:
            occurrence.cancelled = data['cancelled']
        if 'moved_to' in data:
            occurrence.moved_to = data['moved_to']
        occurrence.save()
        return Response(CalendarEventSerializer(event, context={'request': request, 'detail': True}).data)

    def delete(self, request, pk):
        event = get_object_or_404(models.CalendarEvent, pk=pk)
        planned = _parse_date(request.query_params.get('planned_date'), 'planned_date')
        occurrence = get_object_or_404(models.CalendarOccurrence, event=event, planned_date=planned)
        # The protocols stay in Documents; only their link to this occurrence goes away with it.
        occurrence.delete()
        return Response(CalendarEventSerializer(event, context={'request': request, 'detail': True}).data)


class CalendarEventDocumentSerializer(serializers.ModelSerializer):
    class Meta:
        model = models.CalendarEventDocument
        fields = ['id', 'document', 'occurrence', 'role']

    def validate(self, attrs):
        event = self.context['event']
        occurrence = attrs.get('occurrence')
        if occurrence is not None and occurrence.event_id != event.pk:
            raise serializers.ValidationError({'occurrence': _("The occurrence belongs to another event.")})
        if models.CalendarEventDocument.objects.filter(
            event=event, occurrence=occurrence, document=attrs['document']
        ).exists():
            raise serializers.ValidationError({'document': _("The document is already attached.")})
        return attrs


class CalendarEventDocumentListAPIView(APIView):
    """Attaches an existing document to the event or to one of its occurrences."""

    permission_classes = [CalendarBoardOnly]

    def post(self, request, pk):
        event = get_object_or_404(models.CalendarEvent, pk=pk)
        if not request.user.has_perm(svjis_view_documents):
            return Response(status=status.HTTP_403_FORBIDDEN)
        serializer = CalendarEventDocumentSerializer(data=request.data, context={'event': event})
        serializer.is_valid(raise_exception=True)
        serializer.save(event=event)
        return Response(
            CalendarEventSerializer(event, context={'request': request, 'detail': True}).data,
            status=status.HTTP_201_CREATED,
        )


class CalendarEventDocumentDetailAPIView(APIView):
    permission_classes = [CalendarBoardOnly]

    def delete(self, request, pk, link_id):
        link = get_object_or_404(models.CalendarEventDocument, pk=link_id, event_id=pk)
        event = link.event
        link.delete()
        return Response(CalendarEventSerializer(event, context={'request': request, 'detail': True}).data)


def _categories_with_counts():
    return models.CalendarCategory.objects.annotate(
        events_count=Count('calendarevent', filter=Q(calendarevent__archived=False))
    ).order_by('order', 'name')


class CalendarCategoryListAPIView(generics.ListCreateAPIView):
    permission_classes = [CalendarReadAnyWriteBoard]
    serializer_class = CalendarCategorySerializer
    pagination_class = None

    def get_queryset(self):
        return _categories_with_counts()

    def perform_create(self, serializer):
        if 'order' not in serializer.validated_data:
            last = models.CalendarCategory.objects.order_by('-order').values_list('order', flat=True).first()
            serializer.save(order=(last or 0) + 10)
        else:
            serializer.save()


class CalendarCategoryDetailAPIView(generics.RetrieveUpdateDestroyAPIView):
    permission_classes = [CalendarReadAnyWriteBoard]
    serializer_class = CalendarCategorySerializer

    def get_queryset(self):
        return _categories_with_counts()

    def destroy(self, request, *args, **kwargs):
        category = self.get_object()
        if models.CalendarEvent.objects.filter(category=category).exists():
            return Response(
                {'detail': _("The category still contains events. Move them elsewhere or hide the category.")},
                status=status.HTTP_409_CONFLICT,
            )
        category.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class CalendarCategoryReorderAPIView(APIView):
    permission_classes = [CalendarBoardOnly]

    def post(self, request):
        ids = request.data.get('ids')
        if not isinstance(ids, list) or not all(isinstance(i, int) for i in ids):
            return Response({'ids': [_("Expected a list of category ids.")]}, status=status.HTTP_400_BAD_REQUEST)
        categories = {c.pk: c for c in models.CalendarCategory.objects.filter(pk__in=ids)}
        if len(categories) != len(set(ids)) or len(ids) != len(set(ids)):
            return Response({'ids': [_("Unknown or duplicate category id.")]}, status=status.HTTP_400_BAD_REQUEST)
        with transaction.atomic():
            for position, pk in enumerate(ids, start=1):
                category = categories[pk]
                if category.order != position * 10:
                    category.order = position * 10
                    category.save(update_fields=['order'])
        return Response(CalendarCategorySerializer(_categories_with_counts(), many=True).data)


class CalendarLookupsAPIView(APIView):
    """Everything the event form needs to fill its pickers, in one request."""

    permission_classes = [CalendarBoardOnly]

    def get(self, request):
        perm_ids = list(
            Permission.objects.filter(codename='svjis_edit_calendar', content_type__app_label='articles').values_list(
                'pk', flat=True
            )
        )
        users = (
            User.objects.filter(is_active=True)
            .filter(Q(is_superuser=True) | Q(groups__permissions__in=perm_ids) | Q(user_permissions__in=perm_ids))
            .distinct()
            .order_by('last_name', 'first_name')
        )
        return Response(
            {
                'users': UserSlimSerializer(users, many=True).data,
                'counterparties': list(models.Counterparty.objects.values('id', 'name')),
                'entrances': list(models.BuildingEntrance.objects.values('id', 'description')),
                'document_categories': list(
                    models.DocumentCategory.objects.filter(hidden=False).values('id', 'name', 'color')
                ),
                'can_view_documents': request.user.has_perm(svjis_view_documents),
            }
        )
