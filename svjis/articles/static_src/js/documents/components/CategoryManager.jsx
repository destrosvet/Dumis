import { useEffect, useState } from 'react'
import { apiFetch } from '../../api.js'
import { TRACKING_HINTS } from '../format.js'

const COLORS = [
  ['slate', 'Šedá'],
  ['brand', 'Tyrkysová'],
  ['blue', 'Modrá'],
  ['indigo', 'Indigo'],
  ['purple', 'Fialová'],
  ['pink', 'Růžová'],
  ['red', 'Červená'],
  ['orange', 'Oranžová'],
  ['amber', 'Jantarová'],
  ['green', 'Zelená'],
  ['cyan', 'Azurová'],
]

const TRACKING_OPTIONS = [
  ['none', 'Nic nehlídat', 'Archivní dokumenty, např. zápisy nebo stanovy.'],
  ['validity', 'Platnost a výpověď', 'Smlouvy: hlídá konec platnosti a lhůtu pro výpověď.'],
  ['review', 'Pravidelná revize', 'Revize a kontroly: hlídá termín další revize.'],
]

const EMPTY = { name: '', color: 'slate', tracking: 'none', default_review_interval_months: '', hidden: false }

function documentCountLabel(n) {
  if (n === 1) return '1 dokument'
  if (n >= 2 && n <= 4) return `${n} dokumenty`
  return `${n} dokumentů`
}

function errorText(error) {
  if (!error) return null
  return Array.isArray(error) ? error.join(' ') : String(error)
}

function CategoryEditor({ initial, onSave, onCancel, busy, errors }) {
  const [form, setForm] = useState(() => ({
    ...EMPTY,
    ...initial,
    default_review_interval_months: initial?.default_review_interval_months ?? '',
  }))
  const set = (key, value) => setForm((f) => ({ ...f, [key]: value }))

  function handleSubmit(e) {
    e.preventDefault()
    onSave({
      name: form.name,
      color: form.color,
      tracking: form.tracking,
      hidden: form.hidden,
      default_review_interval_months:
        form.tracking === 'review' && form.default_review_interval_months !== ''
          ? Number(form.default_review_interval_months)
          : null,
    })
  }

  return (
    <form className="doc-cat-editor" onSubmit={handleSubmit}>
      <div className="doc-field">
        <label className="doc-label" htmlFor="doc-cat-name">
          Název
        </label>
        <input
          id="doc-cat-name"
          className="doc-input"
          required
          maxLength={50}
          autoFocus
          placeholder="např. Energie"
          value={form.name}
          onChange={(e) => set('name', e.target.value)}
        />
        {errors.name && <p className="doc-error">{errorText(errors.name)}</p>}
      </div>

      <div className="doc-field">
        <span className="doc-label">Barva</span>
        <div className="doc-swatches" role="radiogroup" aria-label="Barva">
          {COLORS.map(([value, label]) => (
            <button
              type="button"
              key={value}
              role="radio"
              aria-checked={form.color === value}
              title={label}
              aria-label={label}
              className={`doc-swatch color-${value}${form.color === value ? ' is-selected' : ''}`}
              onClick={() => set('color', value)}
            />
          ))}
        </div>
      </div>

      <div className="doc-field">
        <span className="doc-label">Co se u dokumentů hlídá</span>
        <div className="doc-category-picker" role="radiogroup" aria-label="Co se u dokumentů hlídá">
          {TRACKING_OPTIONS.map(([value, label, hint]) => (
            <button
              type="button"
              key={value}
              role="radio"
              aria-checked={form.tracking === value}
              className={`doc-category-option color-${form.color}${form.tracking === value ? ' is-selected' : ''}`}
              onClick={() => set('tracking', value)}
            >
              <span className="doc-category-option__dot" />
              <span className="doc-category-option__name">{label}</span>
              <span className="doc-category-option__hint">{hint}</span>
            </button>
          ))}
        </div>
        {initial?.id && initial.tracking !== form.tracking && initial.documents_count + initial.archived_count > 0 && (
          <p className="doc-hint">
            Změna se projeví u všech dokumentů v kategorii. Již vyplněná data zůstanou uložená.
          </p>
        )}
      </div>

      {form.tracking === 'review' && (
        <div className="doc-field doc-cat-editor__interval">
          <label className="doc-label" htmlFor="doc-cat-interval">
            Výchozí interval revize
          </label>
          <div className="doc-input-group">
            <input
              id="doc-cat-interval"
              type="number"
              min={1}
              max={240}
              className="doc-input"
              placeholder="např. 12"
              value={form.default_review_interval_months}
              onChange={(e) => set('default_review_interval_months', e.target.value)}
            />
            <span>měsíců</span>
          </div>
          <p className="doc-hint">Předvyplní se u nového dokumentu, dá se změnit.</p>
        </div>
      )}

      <div className="doc-field">
        <label className="doc-switch">
          <input type="checkbox" checked={form.hidden} onChange={(e) => set('hidden', e.target.checked)} />
          <span className="doc-switch__track" />
          Skrýt kategorii
        </label>
        <p className="doc-hint">
          Skrytá kategorie se nenabízí u nových dokumentů. Stávající dokumenty v ní zůstanou a půjdou dál najít.
        </p>
      </div>

      {errors.non_field_errors && <p className="doc-error">{errorText(errors.non_field_errors)}</p>}

      <div className="doc-cat-editor__actions">
        <button type="button" className="btn--secondary" onClick={onCancel} disabled={busy}>
          Zrušit
        </button>
        <button type="submit" className="btn--primary" disabled={busy}>
          {busy ? 'Ukládám…' : initial?.id ? 'Uložit změny' : 'Přidat kategorii'}
        </button>
      </div>
    </form>
  )
}

function CategoryRow({ category, index, total, onEdit, onMove, onDelete, busy }) {
  const [confirming, setConfirming] = useState(false)
  const count = category.documents_count + category.archived_count
  const canDelete = count === 0

  return (
    <li className={`doc-cat-row color-${category.color}${category.hidden ? ' is-hidden' : ''}`}>
      <div className="doc-cat-row__order">
        <button
          type="button"
          className="doc-icon-btn"
          title="Posunout výš"
          aria-label={`Posunout ${category.name} výš`}
          disabled={busy || index === 0}
          onClick={() => onMove(index, -1)}
        >
          ▲
        </button>
        <button
          type="button"
          className="doc-icon-btn"
          title="Posunout níž"
          aria-label={`Posunout ${category.name} níž`}
          disabled={busy || index === total - 1}
          onClick={() => onMove(index, 1)}
        >
          ▼
        </button>
      </div>
      <span className="doc-cat-row__dot" />
      <div className="doc-cat-row__main">
        <span className="doc-cat-row__name">
          {category.name}
          {category.hidden && <span className="badge badge--slate">Skrytá</span>}
        </span>
        <span className="doc-muted">
          {TRACKING_HINTS[category.tracking]}
          {category.tracking === 'review' && category.default_review_interval_months
            ? ` · každých ${category.default_review_interval_months} měs.`
            : ''}
          {' · '}
          {documentCountLabel(category.documents_count)}
          {category.archived_count > 0 ? ` + ${category.archived_count} v archivu` : ''}
        </span>
      </div>
      <div className="doc-cat-row__actions">
        {confirming ? (
          <>
            <span className="doc-muted">Opravdu smazat?</span>
            <button type="button" className="btn--secondary" onClick={() => setConfirming(false)} disabled={busy}>
              Ne
            </button>
            <button type="button" className="btn--danger" onClick={() => onDelete(category)} disabled={busy}>
              Smazat
            </button>
          </>
        ) : (
          <>
            <button type="button" className="btn--secondary" onClick={() => onEdit(category)} disabled={busy}>
              Upravit
            </button>
            <button
              type="button"
              className="btn--secondary"
              disabled={busy || !canDelete}
              title={canDelete ? 'Smazat kategorii' : 'Kategorie obsahuje dokumenty. Přesuňte je jinam, nebo ji skryjte.'}
              onClick={() => setConfirming(true)}
            >
              Smazat
            </button>
          </>
        )}
      </div>
    </li>
  )
}

export default function CategoryManager({ onLookupsChanged }) {
  const [categories, setCategories] = useState(null)
  const [editing, setEditing] = useState(null) // null | 'new' | category
  const [busy, setBusy] = useState(false)
  const [errors, setErrors] = useState({})
  const [message, setMessage] = useState(null)

  function load() {
    return apiFetch('document-categories/')
      .then(setCategories)
      .catch(() => setMessage({ tone: 'error', text: 'Kategorie se nepodařilo načíst.' }))
  }

  useEffect(() => {
    load()
  }, [])

  function changed(text) {
    setMessage(text ? { tone: 'info', text } : null)
    onLookupsChanged()
    return load()
  }

  function save(payload) {
    setBusy(true)
    setErrors({})
    const isNew = editing === 'new'
    const request = isNew
      ? apiFetch('document-categories/', { method: 'POST', body: JSON.stringify(payload) })
      : apiFetch(`document-categories/${editing.id}/`, { method: 'PATCH', body: JSON.stringify(payload) })
    request
      .then(() => {
        setEditing(null)
        return changed(isNew ? `Kategorie „${payload.name.trim()}“ byla přidána.` : 'Změny byly uloženy.')
      })
      .catch((err) => setErrors(err.data || { non_field_errors: ['Uložení se nezdařilo.'] }))
      .finally(() => setBusy(false))
  }

  function move(index, delta) {
    const ids = categories.map((c) => c.id)
    const target = index + delta
    ;[ids[index], ids[target]] = [ids[target], ids[index]]
    // Reorder optimistically so the row moves immediately.
    setCategories(ids.map((id) => categories.find((c) => c.id === id)))
    setBusy(true)
    apiFetch('document-categories/reorder/', { method: 'POST', body: JSON.stringify({ ids }) })
      .then((data) => {
        setCategories(data)
        onLookupsChanged()
      })
      .catch(() => {
        setMessage({ tone: 'error', text: 'Pořadí se nepodařilo uložit.' })
        load()
      })
      .finally(() => setBusy(false))
  }

  function remove(category) {
    setBusy(true)
    apiFetch(`document-categories/${category.id}/`, { method: 'DELETE' })
      .then(() => changed(`Kategorie „${category.name}“ byla smazána.`))
      .catch((err) => setMessage({ tone: 'error', text: err.data?.detail || 'Smazání se nezdařilo.' }))
      .finally(() => setBusy(false))
  }

  function startEdit(target) {
    setErrors({})
    setMessage(null)
    setEditing(target)
  }

  return (
    <section className="main-content doc-app">
      <p className="doc-back">
        {/* A full page load (not a hash change) so the side menu picks up renamed or new categories. */}
        <a href="/documents/">← Zpět na dokumenty</a>
      </p>
      <div className="doc-detail-header">
        <div>
          <h1 className="page-title">Kategorie dokumentů</h1>
          <p className="doc-muted">Pořadí odpovídá menu vlevo. Šipkami ho změníte.</p>
        </div>
        {editing !== 'new' && (
          <button type="button" className="btn--primary" onClick={() => startEdit('new')} disabled={busy}>
            Nová kategorie
          </button>
        )}
      </div>

      {message && (
        <p className={`alert ${message.tone === 'error' ? 'alert-error' : 'alert-info'}`} role="status">
          {message.text}
        </p>
      )}

      {editing === 'new' && (
        <section className="doc-card">
          <header className="doc-card__header">
            <h2>Nová kategorie</h2>
          </header>
          <div className="doc-card__body">
            <CategoryEditor onSave={save} onCancel={() => setEditing(null)} busy={busy} errors={errors} />
          </div>
        </section>
      )}

      {categories === null ? (
        <p className="doc-muted">Načítání…</p>
      ) : (
        <ul className="doc-cat-list">
          {categories.map((c, i) =>
            editing && editing !== 'new' && editing.id === c.id ? (
              <li key={c.id} className="doc-card doc-cat-list__editing">
                <header className="doc-card__header">
                  <h2>Upravit kategorii</h2>
                </header>
                <div className="doc-card__body">
                  <CategoryEditor
                    initial={c}
                    onSave={save}
                    onCancel={() => setEditing(null)}
                    busy={busy}
                    errors={errors}
                  />
                </div>
              </li>
            ) : (
              <CategoryRow
                key={c.id}
                category={c}
                index={i}
                total={categories.length}
                busy={busy || editing !== null}
                onEdit={startEdit}
                onMove={move}
                onDelete={remove}
              />
            ),
          )}
        </ul>
      )}
    </section>
  )
}
