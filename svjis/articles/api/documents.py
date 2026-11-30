"""REST API for the Documents module (board's register of contracts, revisions, statements, ...)."""

from pathlib import PurePosixPath

from django.conf import settings
from django.contrib.auth.models import Permission, User
from django.contrib.contenttypes.models import ContentType
from django.db import transaction
from django.db.models import Count, Q
from django.http import FileResponse
from django.shortcuts import get_object_or_404
from django.urls import reverse
from django.utils.decorators import method_decorator
from django.utils.translation import gettext_lazy as _
from django.views.decorators.clickjacking import xframe_options_sameorigin
from rest_framework import generics, serializers, status
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.permissions import SAFE_METHODS, BasePermission
from rest_framework.response import Response
from rest_framework.views import APIView

from .. import models
from ..permissions import svjis_edit_documents, svjis_view_documents
from .pagination import DocumentPagination


# Permissions
#####################


class DocumentPermission(BasePermission):
    """Read with svjis_view_documents, write with svjis_edit_documents."""

    message = _("You do not have permission to perform this action.")

    def has_permission(self, request, view):
        user = request.user
        if not (user and user.is_authenticated):
            return False
        if request.method in SAFE_METHODS:
            return user.has_perm(svjis_view_documents)
        return user.has_perm(svjis_edit_documents)


# Serializers
#####################


class DocumentCategorySerializer(serializers.ModelSerializer):
    documents_count = serializers.IntegerField(read_only=True, required=False)
    archived_count = serializers.IntegerField(read_only=True, required=False)

    class Meta:
        model = models.DocumentCategory
        fields = [
            'id',
            'name',
            'order',
            'color',
            'tracking',
            'default_review_interval_months',
            'hidden',
            'documents_count',
            'archived_count',
        ]

    def validate_name(self, value):
        value = value.strip()
        if not value:
            raise serializers.ValidationError(_("This field may not be blank."))
        others = models.DocumentCategory.objects.filter(name__iexact=value)
        if self.instance is not None:
            others = others.exclude(pk=self.instance.pk)
        if others.exists():
            raise serializers.ValidationError(_("A category with this name already exists."))
        return value

    def validate(self, attrs):
        tracking = attrs.get('tracking', getattr(self.instance, 'tracking', models.DocumentCategory.TRACKING_NONE))
        if tracking != models.DocumentCategory.TRACKING_REVIEW:
            # The default interval only makes sense for categories that track periodic reviews.
            attrs['default_review_interval_months'] = None
        return attrs


class CounterpartySerializer(serializers.ModelSerializer):
    class Meta:
        model = models.Counterparty
        fields = ['id', 'name', 'registration_no', 'contact_person', 'email', 'phone', 'note']


class TagSlimSerializer(serializers.ModelSerializer):
    class Meta:
        model = models.Tag
        fields = ['id', 'name', 'color']


class UserSlimSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ['id', 'first_name', 'last_name']


class DocumentSlimSerializer(serializers.ModelSerializer):
    class Meta:
        model = models.Document
        fields = ['id', 'title', 'archived']


class DocumentFileSerializer(serializers.ModelSerializer):
    basename = serializers.CharField(read_only=True)
    uploaded_by = UserSlimSerializer(source='uploaded_by_user', read_only=True)
    download_url = serializers.SerializerMethodField()

    class Meta:
        model = models.DocumentFile
        fields = ['id', 'description', 'basename', 'size', 'uploaded_by', 'uploaded_date', 'download_url']

    def get_download_url(self, obj):
        return reverse('api_document_file_download', kwargs={'pk': obj.document_id, 'file_id': obj.pk})


class DocumentFileUploadSerializer(serializers.ModelSerializer):
    class Meta:
        model = models.DocumentFile
        fields = ['file', 'description']

    def validate_file(self, value):
        max_size = getattr(settings, 'SVJIS_DOCUMENT_MAX_FILE_SIZE', 50 * 1024 * 1024)
        if value.size > max_size:
            raise serializers.ValidationError(_("File is too large."))
        return value


def _tags_by_document(document_ids):
    ct = ContentType.objects.get_for_model(models.Document)
    items = models.TaggedItem.objects.filter(content_type=ct, object_id__in=document_ids).select_related('tag')
    result = {}
    for item in items:
        result.setdefault(item.object_id, []).append(item.tag)
    return result


class DocumentListSerializer(serializers.ModelSerializer):
    category = DocumentCategorySerializer(read_only=True)
    counterparty = serializers.SerializerMethodField()
    status = serializers.SerializerMethodField()
    action_date = serializers.DateField(read_only=True)
    tags = serializers.SerializerMethodField()
    files_count = serializers.IntegerField(read_only=True)

    class Meta:
        model = models.Document
        fields = [
            'id',
            'title',
            'category',
            'counterparty',
            'reference_number',
            'valid_from',
            'valid_to',
            'next_review_date',
            'action_date',
            'status',
            'archived',
            'tags',
            'files_count',
            'updated_date',
        ]

    def get_counterparty(self, obj):
        return {'id': obj.counterparty_id, 'name': obj.counterparty.name} if obj.counterparty_id else None

    def get_status(self, obj):
        return obj.get_status()

    def get_tags(self, obj):
        tags = self.context.get('tags_by_document', {}).get(obj.pk, [])
        return TagSlimSerializer(tags, many=True).data


class DocumentDetailSerializer(serializers.ModelSerializer):
    tag_ids = serializers.ListField(child=serializers.IntegerField(), write_only=True, required=False)

    class Meta:
        model = models.Document
        fields = [
            'id',
            'title',
            'category',
            'counterparty',
            'reference_number',
            'description',
            'issued_date',
            'valid_from',
            'valid_to',
            'notice_period_days',
            'auto_renewal',
            'last_review_date',
            'review_interval_months',
            'next_review_date',
            'annual_amount',
            'responsible_user',
            'supersedes',
            'archived',
            'tag_ids',
            'created_date',
            'updated_date',
        ]
        read_only_fields = ['created_date', 'updated_date']

    def validate_category(self, value):
        # A hidden category can keep its documents, but nothing new is filed into it.
        if value.hidden and getattr(self.instance, 'category_id', None) != value.pk:
            raise serializers.ValidationError(_("This category is hidden."))
        return value

    def validate(self, attrs):
        valid_from = attrs.get('valid_from', getattr(self.instance, 'valid_from', None))
        valid_to = attrs.get('valid_to', getattr(self.instance, 'valid_to', None))
        if valid_from and valid_to and valid_to < valid_from:
            raise serializers.ValidationError({'valid_to': _("Valid to must not be earlier than valid from.")})
        supersedes = attrs.get('supersedes')
        if supersedes is not None and self.instance is not None and supersedes.pk == self.instance.pk:
            raise serializers.ValidationError({'supersedes': _("A document cannot supersede itself.")})
        tag_ids = attrs.get('tag_ids')
        if tag_ids:
            found = set(models.Tag.objects.filter(pk__in=tag_ids).values_list('pk', flat=True))
            missing = set(tag_ids) - found
            if missing:
                raise serializers.ValidationError({'tag_ids': _("Unknown tag.")})
        return attrs

    def _set_tags(self, document, tag_ids):
        ct = ContentType.objects.get_for_model(models.Document)
        models.TaggedItem.objects.filter(content_type=ct, object_id=document.pk).exclude(tag_id__in=tag_ids).delete()
        for tag_id in tag_ids:
            models.TaggedItem.objects.get_or_create(tag_id=tag_id, content_type=ct, object_id=document.pk)

    @transaction.atomic
    def create(self, validated_data):
        tag_ids = validated_data.pop('tag_ids', None)
        document = super().create(validated_data)
        if tag_ids is not None:
            self._set_tags(document, tag_ids)
            document.refresh_search_text()
        return document

    @transaction.atomic
    def update(self, instance, validated_data):
        tag_ids = validated_data.pop('tag_ids', None)
        document = super().update(instance, validated_data)
        if tag_ids is not None:
            self._set_tags(document, tag_ids)
            document.refresh_search_text()
        return document

    def to_representation(self, instance):
        data = super().to_representation(instance)
        data['category'] = DocumentCategorySerializer(instance.category).data
        data['counterparty'] = CounterpartySerializer(instance.counterparty).data if instance.counterparty else None
        data['responsible_user'] = (
            UserSlimSerializer(instance.responsible_user).data if instance.responsible_user else None
        )
        data['supersedes'] = DocumentSlimSerializer(instance.supersedes).data if instance.supersedes else None
        data['superseded_by'] = DocumentSlimSerializer(instance.superseded_by_set.all(), many=True).data
        data['tags'] = TagSlimSerializer(instance.tags, many=True).data
        data['files'] = DocumentFileSerializer(instance.documentfile_set.all(), many=True).data
        data['status'] = instance.get_status()
        data['action_date'] = instance.action_date
        data['created_by'] = UserSlimSerializer(instance.created_by_user).data if instance.created_by_user else None
        return data


# Views
#####################


DOCUMENT_ORDERINGS = {
    'title': ['title'],
    '-updated': ['-updated_date'],
    'valid_to': ['valid_to', 'title'],
    'next_review': ['next_review_date', 'title'],
}


class DocumentListCreateAPIView(generics.ListCreateAPIView):
    permission_classes = [DocumentPermission]
    pagination_class = DocumentPagination

    def get_serializer_class(self):
        return DocumentDetailSerializer if self.request.method == 'POST' else DocumentListSerializer

    def get_queryset(self):
        params = self.request.query_params
        queryset = models.Document.objects.select_related('category', 'counterparty').annotate(
            files_count=Count('documentfile')
        )

        archived = params.get('archived', '0')
        if archived in ('1', 'true'):
            queryset = queryset.filter(archived=True)
        elif archived != 'all':
            queryset = queryset.filter(archived=False)

        for param, field in (('category', 'category_id'), ('counterparty', 'counterparty_id')):
            value = params.get(param, '')
            if value.isdigit():
                queryset = queryset.filter(**{field: int(value)})

        tag = params.get('tag', '')
        if tag.isdigit():
            ct = ContentType.objects.get_for_model(models.Document)
            tagged_ids = models.TaggedItem.objects.filter(content_type=ct, tag_id=int(tag)).values_list(
                'object_id', flat=True
            )
            queryset = queryset.filter(pk__in=list(tagged_ids))

        search = params.get('search', '').strip()
        if search:
            if len(search) > 100:
                raise serializers.ValidationError({'search': _("Search keyword must be at most 100 characters.")})
            for word in models.normalize_search_text(search).split():
                queryset = queryset.filter(search_text__contains=word)

        ordering = DOCUMENT_ORDERINGS.get(params.get('ordering', ''), ['category__order', 'title'])
        queryset = queryset.order_by(*ordering, 'pk')

        # Status is computed (it depends on today's date and the category), so it is filtered in Python.
        # A building's document register stays in the hundreds, which keeps this cheap.
        wanted_status = params.get('status', '')
        if wanted_status:
            return [d for d in queryset if d.get_status() == wanted_status]
        return queryset

    def get_serializer_context(self):
        context = super().get_serializer_context()
        context['tags_by_document'] = getattr(self, '_tags_by_document', {})
        return context

    def list(self, request, *args, **kwargs):
        queryset = self.get_queryset()
        page = self.paginate_queryset(queryset)
        items = page if page is not None else list(queryset)
        self._tags_by_document = _tags_by_document([d.pk for d in items])
        serializer = self.get_serializer(items, many=True)
        if page is not None:
            return self.get_paginated_response(serializer.data)
        return Response(serializer.data)

    def perform_create(self, serializer):
        serializer.save(created_by_user=self.request.user)


class DocumentDetailAPIView(generics.RetrieveUpdateDestroyAPIView):
    permission_classes = [DocumentPermission]
    serializer_class = DocumentDetailSerializer
    queryset = models.Document.objects.select_related('category', 'counterparty', 'responsible_user', 'supersedes')

    @transaction.atomic
    def perform_destroy(self, instance):
        for f in instance.documentfile_set.all():
            f.delete()
        instance.delete()


class DocumentFileUploadAPIView(APIView):
    permission_classes = [DocumentPermission]
    parser_classes = [MultiPartParser, FormParser]

    def post(self, request, pk):
        document = get_object_or_404(models.Document, pk=pk)
        serializer = DocumentFileUploadSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        uploaded = serializer.validated_data['file']
        uploaded.name = PurePosixPath(uploaded.name.replace('\\', '/')).name
        document_file = models.DocumentFile.objects.create(
            document=document,
            file=uploaded,
            description=serializer.validated_data.get('description', ''),
            size=uploaded.size,
            uploaded_by_user=request.user,
        )
        models.Document.objects.filter(pk=document.pk).update(updated_date=document_file.uploaded_date)
        document.refresh_search_text()
        return Response(DocumentFileSerializer(document_file).data, status=status.HTTP_201_CREATED)


class DocumentFileDetailAPIView(APIView):
    permission_classes = [DocumentPermission]

    def delete(self, request, pk, file_id):
        document_file = get_object_or_404(models.DocumentFile, pk=file_id, document_id=pk)
        document = document_file.document
        document_file.delete()
        document.refresh_search_text()
        return Response(status=status.HTTP_204_NO_CONTENT)


# Same-origin framing is allowed so the SPA can show PDFs in its built-in preview.
@method_decorator(xframe_options_sameorigin, name='dispatch')
class DocumentFileDownloadAPIView(APIView):
    permission_classes = [DocumentPermission]

    def get(self, request, pk, file_id):
        document_file = get_object_or_404(models.DocumentFile, pk=file_id, document_id=pk)
        as_attachment = request.query_params.get('download') == '1'
        return FileResponse(
            document_file.file.open('rb'), as_attachment=as_attachment, filename=document_file.basename
        )


def _categories_with_counts():
    return models.DocumentCategory.objects.annotate(
        documents_count=Count('document', filter=Q(document__archived=False)),
        archived_count=Count('document', filter=Q(document__archived=True)),
    ).order_by('order', 'name')


class DocumentCategoryListAPIView(generics.ListCreateAPIView):
    permission_classes = [DocumentPermission]
    serializer_class = DocumentCategorySerializer
    pagination_class = None

    def get_queryset(self):
        return _categories_with_counts()

    def perform_create(self, serializer):
        # New categories go to the end of the list unless an order was given.
        if 'order' not in serializer.validated_data:
            last = models.DocumentCategory.objects.order_by('-order').values_list('order', flat=True).first()
            serializer.save(order=(last or 0) + 10)
        else:
            serializer.save()


class DocumentCategoryDetailAPIView(generics.RetrieveUpdateDestroyAPIView):
    permission_classes = [DocumentPermission]
    serializer_class = DocumentCategorySerializer

    def get_queryset(self):
        return _categories_with_counts()

    def destroy(self, request, *args, **kwargs):
        category = self.get_object()
        if models.Document.objects.filter(category=category).exists():
            return Response(
                {'detail': _("The category still contains documents. Move them elsewhere or hide the category.")},
                status=status.HTTP_409_CONFLICT,
            )
        category.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class DocumentCategoryReorderAPIView(APIView):
    """Saves the order of categories as given by a list of their ids."""

    permission_classes = [DocumentPermission]

    def post(self, request):
        ids = request.data.get('ids')
        if not isinstance(ids, list) or not all(isinstance(i, int) for i in ids):
            return Response({'ids': [_("Expected a list of category ids.")]}, status=status.HTTP_400_BAD_REQUEST)
        categories = {c.pk: c for c in models.DocumentCategory.objects.filter(pk__in=ids)}
        if len(categories) != len(set(ids)) or len(ids) != len(set(ids)):
            return Response({'ids': [_("Unknown or duplicate category id.")]}, status=status.HTTP_400_BAD_REQUEST)
        with transaction.atomic():
            for position, pk in enumerate(ids, start=1):
                category = categories[pk]
                if category.order != position * 10:
                    category.order = position * 10
                    category.save(update_fields=['order'])
        serializer = DocumentCategorySerializer(_categories_with_counts(), many=True)
        return Response(serializer.data)


class CounterpartyListCreateAPIView(generics.ListCreateAPIView):
    permission_classes = [DocumentPermission]
    serializer_class = CounterpartySerializer
    pagination_class = None
    queryset = models.Counterparty.objects.all()


class CounterpartyDetailAPIView(generics.RetrieveUpdateAPIView):
    permission_classes = [DocumentPermission]
    serializer_class = CounterpartySerializer
    queryset = models.Counterparty.objects.all()


class TagCreateSerializer(serializers.ModelSerializer):
    class Meta:
        model = models.Tag
        fields = ['id', 'name', 'color']
        read_only_fields = ['color']

    def validate_name(self, value):
        return value.strip()


class DocumentTagListAPIView(generics.ListCreateAPIView):
    """Tags for the document form; editors create new ones inline (an existing name is returned, not duplicated)."""

    permission_classes = [DocumentPermission]
    pagination_class = None
    queryset = models.Tag.objects.all()

    def get_serializer_class(self):
        return TagCreateSerializer if self.request.method == 'POST' else TagSlimSerializer

    def create(self, request, *args, **kwargs):
        name = str(request.data.get('name', '')).strip()
        existing = models.Tag.objects.filter(name__iexact=name).first() if name else None
        if existing:
            return Response(TagSlimSerializer(existing).data, status=status.HTTP_200_OK)
        return super().create(request, *args, **kwargs)


class DocumentUserListAPIView(generics.ListAPIView):
    """Users who can be set as the responsible person: everyone who can see the documents."""

    permission_classes = [DocumentPermission]
    serializer_class = UserSlimSerializer
    pagination_class = None

    def get_queryset(self):
        perm_ids = list(
            Permission.objects.filter(codename='svjis_view_documents', content_type__app_label='articles').values_list(
                'pk', flat=True
            )
        )
        return (
            User.objects.filter(is_active=True)
            .filter(Q(is_superuser=True) | Q(groups__permissions__in=perm_ids) | Q(user_permissions__in=perm_ids))
            .distinct()
            .order_by('last_name', 'first_name')
        )
