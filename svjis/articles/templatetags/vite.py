import json

from django import template
from django.conf import settings
from django.contrib.staticfiles.storage import staticfiles_storage
from django.utils.safestring import mark_safe

register = template.Library()

MANIFEST_PATH = settings.BASE_DIR / 'articles' / 'static' / 'dist' / 'manifest.json'


def _load_manifest():
    if not MANIFEST_PATH.exists():
        return {}
    return json.loads(MANIFEST_PATH.read_text())


@register.simple_tag
def vite_asset(entry):
    data = _load_manifest().get(entry)
    if data is None:
        return ''
    return staticfiles_storage.url(f"dist/{data['file']}")


def _collect_css(manifest, key, seen):
    """CSS of an entry and of every chunk it imports: Vite moves styles shared by two entries into the chunk."""
    if key in seen:
        return []
    seen.add(key)
    data = manifest.get(key, {})
    css = []
    for imported in data.get('imports', []):
        css += _collect_css(manifest, imported, seen)
    css += data.get('css', [])
    return css


@register.simple_tag
def vite_css(entry):
    manifest = _load_manifest()
    files = list(dict.fromkeys(_collect_css(manifest, entry, set())))
    links = [f'<link rel="stylesheet" href="{staticfiles_storage.url(f"dist/{css}")}">' for css in files]
    return mark_safe('\n'.join(links))
