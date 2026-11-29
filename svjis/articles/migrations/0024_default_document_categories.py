from django.db import migrations

DEFAULT_CATEGORIES = [
    # (name, order, color, tracking, default review interval in months)
    ('Smlouvy a dodávky', 10, 'blue', 'validity', None),
    ('Revize a kontroly', 20, 'orange', 'review', 12),
    ('Finance', 30, 'green', 'none', None),
    ('Shromáždění a výbor', 40, 'purple', 'none', None),
    ('Právní a základní dokumenty', 50, 'slate', 'none', None),
    ('Technická dokumentace', 60, 'cyan', 'validity', None),
]


def create_categories(apps, schema_editor):
    DocumentCategory = apps.get_model('articles', 'DocumentCategory')
    if DocumentCategory.objects.exists():
        return
    for name, order, color, tracking, interval in DEFAULT_CATEGORIES:
        DocumentCategory.objects.create(
            name=name, order=order, color=color, tracking=tracking, default_review_interval_months=interval
        )


class Migration(migrations.Migration):

    dependencies = [
        ('articles', '0023_documents'),
    ]

    operations = [
        migrations.RunPython(create_categories, migrations.RunPython.noop),
    ]
