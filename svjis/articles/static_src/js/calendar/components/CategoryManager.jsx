import { useState } from 'react'
import { apiFetch } from '../../api.js'
import { VISIBILITY_LABELS, VISIBILITY_OPTIONS } from '../format.js'

const COLORS = ['slate', 'brand', 'blue', 'indigo', 'purple', 'pink', 'red', 'orange', 'amber', 'green', 'cyan']

const EMPTY = { name: '', color: 'slate', default_visibility: 'owners', default_track_completion: false, document_category: '', hidden: false }

function errorText(error) {
  if (!error) return null
  return Array.isArray(error) ? error.join(' ') : String(error)
}

function CategoryEditor({ initial, documentCategories, onSave, onCancel, busy, errors }) {
  const [form, setForm] = useState(() => ({ ...EMPTY, ...initial, document_category: initial?.document_category ?? '' }))
  const set = (key, value) => setForm((f) => ({ ...f, [key]: value }))

  return (
    <form
      className="doc-cat-editor doc-card doc-card__body"
      onSubmit={(e) => {
        e.preventDefault()
        onSave({ ...form, document_category: form.document_category === '' ? null : Number(form.document_category) })
      }}
    >
      <div className="doc-field">
        <label className="doc-label" htmlFor="cal-cat-name">
          Název
        </label>
        <input id="cal-cat-name" className="doc-input" required maxLength={50} autoFocus value={form.name} onChange={(e) => set('name', e.target.value)} />
        {errors.name && <p className="doc-error">{errorText(errors.name)}</p>}
      </div>
      <div className="doc-field">
        <span className="doc-label">Barva</span>
        <div className="doc-swatches">
          {COLORS.map((c) => (
            <button
              type="button"
              key={c}
              className={`doc-swatch color-${c}${form.color === c ? ' is-selected' : ''}`}
              aria-label={c}
              aria-pressed={form.color === c}
              onClick={() => set('color', c)}
            />
          ))}
        </div>
      </div>
      <div className="doc-grid">
        <div className="doc-field">
          <label className="doc-label" htmlFor="cal-cat-visibility">
            Výchozí viditelnost nových událostí
          </label>
          <select id="cal-cat-visibility" className="doc-input" value={form.default_visibility} onChange={(e) => set('default_visibility', e.target.value)}>
            {VISIBILITY_OPTIONS.map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <div className="doc-field">
          <label className="doc-label" htmlFor="cal-cat-doc">
            Kam ukládat protokoly
          </label>
          <select id="cal-cat-doc" className="doc-input" value={form.document_category} onChange={(e) => set('document_category', e.target.value)}>
            <option value="">— první archivní kategorie —</option>
            {documentCategories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="doc-field" style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
        <label className="doc-switch">
          <input type="checkbox" checked={form.default_track_completion} onChange={(e) => set('default_track_completion', e.target.checked)} />
          <span className="doc-switch__track" />
          Události se odškrtávají jako provedené (revize, kontroly)
        </label>
        <label className="doc-switch">
          <input type="checkbox" checked={form.hidden} onChange={(e) => set('hidden', e.target.checked)} />
          <span className="doc-switch__track" />
          Skrytá (nenabízí se pro nové události)
        </label>
      </div>
      {errors.detail && <p className="doc-error">{errorText(errors.detail)}</p>}
      <div className="doc-cat-editor__actions">
        <button type="button" className="btn--secondary" onClick={onCancel}>
          Zrušit
        </button>
        <button type="submit" className="btn--primary" disabled={busy}>
          Uložit
        </button>
      </div>
    </form>
  )
}

export default function CategoryManager({ categories, documentCategories, onChanged }) {
  const [editing, setEditing] = useState(null) // category id, 'new' or null
  const [errors, setErrors] = useState({})
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState(null)

  async function save(data) {
    setBusy(true)
    setErrors({})
    try {
      if (editing === 'new') await apiFetch('calendar/categories/', { method: 'POST', body: JSON.stringify(data) })
      else await apiFetch(`calendar/categories/${editing}/`, { method: 'PATCH', body: JSON.stringify(data) })
      setEditing(null)
      onChanged()
    } catch (err) {
      setErrors(err.data || {})
    } finally {
      setBusy(false)
    }
  }

  async function remove(category) {
    if (!window.confirm(`Smazat kategorii ${category.name}?`)) return
    setMessage(null)
    try {
      await apiFetch(`calendar/categories/${category.id}/`, { method: 'DELETE' })
      onChanged()
    } catch (err) {
      setMessage(err.data?.detail || 'Kategorii se nepodařilo smazat.')
    }
  }

  async function move(index, delta) {
    const ids = categories.map((c) => c.id)
    const [id] = ids.splice(index, 1)
    ids.splice(index + delta, 0, id)
    await apiFetch('calendar/categories/reorder/', { method: 'POST', body: JSON.stringify({ ids }) })
    onChanged()
  }

  return (
    <section className="main-content doc-app">
      <p className="doc-back">
        <a href="#/">← Zpět na kalendář</a>
      </p>
      <h1 className="page-title">Kategorie kalendáře</h1>
      {message && <p className="alert alert-warning">{message}</p>}
      <ul className="doc-cat-list">
        {categories.map((c, index) =>
          editing === c.id ? (
            <li key={c.id} className="doc-cat-list__editing">
              <CategoryEditor initial={c} documentCategories={documentCategories} onSave={save} onCancel={() => setEditing(null)} busy={busy} errors={errors} />
            </li>
          ) : (
            <li key={c.id} className={`doc-cat-row color-${c.color}${c.hidden ? ' is-hidden' : ''}`}>
              <div className="doc-cat-row__order">
                <button type="button" className="doc-icon-btn" disabled={index === 0} onClick={() => move(index, -1)} aria-label="Posunout nahoru">
                  ▲
                </button>
                <button type="button" className="doc-icon-btn" disabled={index === categories.length - 1} onClick={() => move(index, 1)} aria-label="Posunout dolů">
                  ▼
                </button>
              </div>
              <span className="doc-cat-row__dot" />
              <div className="doc-cat-row__main">
                <span className="doc-cat-row__name">
                  {c.name} {c.hidden && <span className="badge badge--slate">Skrytá</span>}
                </span>
                <span className="doc-muted">
                  {VISIBILITY_LABELS[c.default_visibility]}
                  {c.default_track_completion ? ' · odškrtává se provedení' : ''} · {c.events_count} událostí
                </span>
              </div>
              <div className="doc-cat-row__actions">
                <button type="button" className="btn--secondary btn--sm" onClick={() => setEditing(c.id)}>
                  Upravit
                </button>
                <button type="button" className="btn--ghost btn--sm doc-danger" disabled={c.events_count > 0} onClick={() => remove(c)}>
                  Smazat
                </button>
              </div>
            </li>
          ),
        )}
      </ul>
      {editing === 'new' ? (
        <CategoryEditor documentCategories={documentCategories} onSave={save} onCancel={() => setEditing(null)} busy={busy} errors={errors} />
      ) : (
        <button type="button" className="btn--primary" style={{ marginTop: '1rem' }} onClick={() => setEditing('new')}>
          Přidat kategorii
        </button>
      )}
    </section>
  )
}
