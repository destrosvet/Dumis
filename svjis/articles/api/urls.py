from django.urls import path

from . import calendar, documents, views

urlpatterns = [
    path('articles/', views.ArticleListAPIView.as_view(), name='api_article_list'),
    path('articles/top/', views.TopArticlesAPIView.as_view(), name='api_article_top'),
    path('news/', views.NewsListAPIView.as_view(), name='api_news_list'),
    path('surveys/', views.SurveyListAPIView.as_view(), name='api_survey_list'),
    path('surveys/<int:survey_id>/vote/', views.SurveyVoteAPIView.as_view(), name='api_survey_vote'),
    path('useful-links/', views.UsefulLinkListAPIView.as_view(), name='api_useful_link_list'),
    path('article-menus/', views.ArticleMenuTreeAPIView.as_view(), name='api_article_menu_tree'),
    path(
        'admin/building-units/',
        views.AdminBuildingUnitCreateAPIView.as_view(),
        name='api_admin_building_unit_create',
    ),
    path('admin/users/', views.AdminUserCreateAPIView.as_view(), name='api_admin_user_create'),
    path(
        'admin/building-units/<int:pk>/owners/',
        views.AdminBuildingUnitOwnerCreateAPIView.as_view(),
        name='api_admin_building_unit_owner_create',
    ),
    path('documents/', documents.DocumentListCreateAPIView.as_view(), name='api_document_list'),
    path('documents/<int:pk>/', documents.DocumentDetailAPIView.as_view(), name='api_document_detail'),
    path('documents/<int:pk>/files/', documents.DocumentFileUploadAPIView.as_view(), name='api_document_file_upload'),
    path(
        'documents/<int:pk>/files/<int:file_id>/',
        documents.DocumentFileDetailAPIView.as_view(),
        name='api_document_file_detail',
    ),
    path(
        'documents/<int:pk>/files/<int:file_id>/download/',
        documents.DocumentFileDownloadAPIView.as_view(),
        name='api_document_file_download',
    ),
    path('document-categories/', documents.DocumentCategoryListAPIView.as_view(), name='api_document_category_list'),
    path(
        'document-categories/reorder/',
        documents.DocumentCategoryReorderAPIView.as_view(),
        name='api_document_category_reorder',
    ),
    path(
        'document-categories/<int:pk>/',
        documents.DocumentCategoryDetailAPIView.as_view(),
        name='api_document_category_detail',
    ),
    path('counterparties/', documents.CounterpartyListCreateAPIView.as_view(), name='api_counterparty_list'),
    path('counterparties/<int:pk>/', documents.CounterpartyDetailAPIView.as_view(), name='api_counterparty_detail'),
    path('document-tags/', documents.DocumentTagListAPIView.as_view(), name='api_document_tag_list'),
    path('document-users/', documents.DocumentUserListAPIView.as_view(), name='api_document_user_list'),
    path('calendar/agenda/', calendar.CalendarAgendaAPIView.as_view(), name='api_calendar_agenda'),
    path('calendar/lookups/', calendar.CalendarLookupsAPIView.as_view(), name='api_calendar_lookups'),
    path('calendar/events/', calendar.CalendarEventListCreateAPIView.as_view(), name='api_calendar_event_list'),
    path('calendar/events/<int:pk>/', calendar.CalendarEventDetailAPIView.as_view(), name='api_calendar_event_detail'),
    path(
        'calendar/events/<int:pk>/complete/',
        calendar.CalendarEventCompleteAPIView.as_view(),
        name='api_calendar_event_complete',
    ),
    path(
        'calendar/events/<int:pk>/occurrence/',
        calendar.CalendarEventOccurrenceAPIView.as_view(),
        name='api_calendar_event_occurrence',
    ),
    path(
        'calendar/events/<int:pk>/documents/',
        calendar.CalendarEventDocumentListAPIView.as_view(),
        name='api_calendar_event_documents',
    ),
    path(
        'calendar/events/<int:pk>/documents/<int:link_id>/',
        calendar.CalendarEventDocumentDetailAPIView.as_view(),
        name='api_calendar_event_document_detail',
    ),
    path('calendar/categories/', calendar.CalendarCategoryListAPIView.as_view(), name='api_calendar_category_list'),
    path(
        'calendar/categories/reorder/',
        calendar.CalendarCategoryReorderAPIView.as_view(),
        name='api_calendar_category_reorder',
    ),
    path(
        'calendar/categories/<int:pk>/',
        calendar.CalendarCategoryDetailAPIView.as_view(),
        name='api_calendar_category_detail',
    ),
]
