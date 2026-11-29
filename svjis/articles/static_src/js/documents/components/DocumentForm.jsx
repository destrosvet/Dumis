import { useEffect, useState } from 'react'
import { apiFetch } from '../../api.js'
import { navigate } from '../router.js'
import { userName } from '../format.js'
import { makeUploadItem, titleFromFileName, uploadQueue } from '../upload.js'
import FileDropzone from './FileDropzone.jsx'

const EMPTY = {
  title: '',
  category: '',
  counterparty: '',
  reference_number: '',
  description: '',
  issued_date: '',
  valid_from: '',
  valid_to: '',
  notice_period_days: '',
  auto_renewal: false,
  last_review_date: '',
  review_interval_months: '',
  next_review_date: '',
  annual_amount: '',
  responsible_user: '',
  supersedes: '',
  tag_ids: [],
}

const NEW_COUNTERPARTY = '__new__'

// API detail (nested objects) -> flat form state of ids and strings.
function toFormState(doc) {
  const state = { ...EMPTY }
  Object.keys(EMPTY).forEach((key) => {
    const value = doc[key]
    if (value === null || value === undefined) return
    state[key] = typeof value === 'object' && 'id' in value ? String(value.id) : value
  })
  state.tag_ids = (doc.tags || []).map((t) => t.id)
  return state
}

// Flat form state -> API payload ('' becomes null for optional fields).
function toPayload(state) {
  const payload = {}
  Object.entries(state).forEach(([key, value]) => {
    if (key === 'tag_ids' || key === 'auto_renewal') payload[key] = value
    else if (['title', 'reference_number', 'description'].includes(key)) payload[key] = value
    else payload[key] = value === '' ? null : value
  })
  return payload
}

function filesWord(n) {
  if (n === 1) return 'soubor'
  if (n >= 2 && n <= 4) return 'soubory'
  return 'souborů'
}

function Field({ label, error, children, hint, wide }) {
  return (
    <div className={`doc-field ${wide ? 'doc-field--wide' : ''}`}>
      {label && <label className="form-label">{label}</label>}
      {children}
      {hint && <p className="form-hint">{hint}</p>}
      {error && <p className="form-error">{Array.isArray(error) ? error.join(' ') : error}</p>}
    </div>
  )
}

function Section({ title, subtitle, children }) {
  return (
    <section className="doc-section">
      <header className="doc-section__header">
        <h2 className="doc-section__title">{title}</h2>
        {subtitle && <p className="doc-section__subtitle">{subtitle}</p>}
      </header>
      {children}
    </section>
  )
}

function Chips({ items, isActive, onToggle, role, prefix }) {
  return (
    <div className="doc-chips" role={role === 'radio' ? 'radiogroup' : undefined}>
      {items.map((item) => {
        const active = isActive(item)
        return (
          <button
            key={item.id}
            type="button"
            role={role === 'radio' ? 'radio' : undefined}
            aria-checked={role === 'radio' ? active : undefined}
            aria-pressed={role === 'radio' ? undefined : active}
            className={`doc-chip doc-chip--${item.color || 'slate'} ${active ? 'is-active' : ''}`}
            onClick={() => onToggle(item)}
          >
            {prefix && (active ? '✓ ' : '+ ')}
            {item.name}
          </button>
        )
      })}
    </div>
  )
}

export default function DocumentForm({ documentId, lookups, onLookupsChanged, initialCategory }) {
  const [form, setForm] = useState(() => ({ ...EMPTY, category: initialCategory || '' }))
  const [loaded, setLoaded] = useState(!documentId)
  const [newCounterparty, setNewCounterparty] = useState('')
  const [uploads, setUploads] = useState([])
  const [errors, setErrors] = useState({})
  const [busy, setBusy] = useState(false)
  // Set once a new document is created, so a retry after a failed upload does not create it twice.
  const [createdId, setCreatedId] = useState(null)
  const [candidates, setCandidates] = useState([])

  useEffect(() => {
    if (!documentId) return
    apiFetch(`documents/${documentId}/`).then((doc) => {
      setForm(toFormState(doc))
      setLoaded(true)
    })
  }, [documentId])

  // Documents of the same category that this one may supersede (e.g. last year's chimney revision).
  useEffect(() => {
    if (!form.category) {
      setCandidates([])
      return
    }
    apiFetch(`documents/?category=${form.category}&archived=all&ordering=-updated`)
      .then((data) => setCandidates(data.results.filter((d) => String(d.id) !== String(documentId))))
      .catch(() => setCandidates([]))
  }, [form.category, documentId])

  const category = lookups.categories.find((c) => String(c.id) === String(form.category))
  const tracking = category ? category.tracking : 'none'
  const showValidity = tracking === 'validity' || form.valid_from || form.valid_to || form.notice_period_days
  const showReview = tracking === 'review' || form.last_review_date || form.next_review_date

  function set(key, value) {
    setForm((current) => ({ ...current, [key]: value }))
  }

  function toggleTag(id) {
    setForm((current) => ({
      ...current,
      tag_ids: current.tag_ids.includes(id) ? current.tag_ids.filter((t) => t !== id) : [...current.tag_ids, id],
    }))
  }

  function addUploads(files) {
    setUploads((current) => [...current, ...files.map(makeUploadItem)])
    // Dropping a scan first is the quickest way to start: name the document after the first file.
    setForm((current) =>
      current.title.trim() ? current : { ...current, title: titleFromFileName(files[0].name).slice(0, 200) },
    )
  }

  function updateUpload(key, patch) {
    setUploads((current) => current.map((item) => (item.key === key ? { ...item, ...patch } : item)))
  }

  function removeUpload(key) {
    setUploads((current) => current.filter((item) => item.key !== key))
  }

  async function saveDocument() {
    const payload = toPayload(form)
    if (form.counterparty === NEW_COUNTERPARTY) {
      const created = await apiFetch('counterparties/', {
        method: 'POST',
        body: JSON.stringify({ name: newCounterparty.trim() }),
      }).catch((err) => {
        throw { data: { counterparty: err.data?.name || ['Protistranu se nepodařilo založit.'] } }
      })
      payload.counterparty = created.id
      set('counterparty', String(created.id))
      onLookupsChanged()
    }
    const id = documentId || createdId
    const saved = await apiFetch(id ? `documents/${id}/` : 'documents/', {
      method: id ? 'PATCH' : 'POST',
      body: JSON.stringify(payload),
    })
    if (!documentId) setCreatedId(saved.id)
    return saved.id
  }

  async function handleSubmit(e) {
    e.preventDefault()
    if (!form.category) {
      setErrors({ category: ['Vyberte kategorii.'] })
      return
    }
    setBusy(true)
    setErrors({})
    try {
      const id = await saveDocument()
      const failed = await uploadQueue(id, uploads, updateUpload)
      onLookupsChanged()
      if (failed > 0) {
        setErrors({
          non_field_errors: [
            `Dokument je uložen, ale ${failed} ${filesWord(failed)} se nepodařilo nahrát. Zkuste Uložit znovu, nebo je odeberte.`,
          ],
        })
        return
      }
      navigate(`/doc/${id}`)
    } catch (err) {
      setErrors(err.data || { non_field_errors: ['Uložení se nezdařilo.'] })
    } finally {
      setBusy(false)
    }
  }

  if (!loaded) {
    return (
      <section className="main-content">
        <p>Načítání…</p>
      </section>
    )
  }

  const pending = uploads.filter((u) => u.status !== 'done').length
  const cancelHref = documentId ? `#/doc/${documentId}` : createdId ? `#/doc/${createdId}` : '#/'
  let submitLabel = 'Uložit'
  if (busy) submitLabel = pending > 0 ? 'Nahrávám soubory…' : 'Ukládám…'
  else if (pending > 0) submitLabel = `Uložit a nahrát ${pending} ${filesWord(pending)}`

  return (
    <section className="main-content doc-form">
      <a className="doc-back" href={cancelHref}>
        ← {documentId ? 'Zpět na dokument' : 'Zpět na seznam'}
      </a>
      <h1 className="page-title">{documentId ? 'Upravit dokument' : 'Nový dokument'}</h1>
      {errors.non_field_errors && <p className="alert alert-warning">{errors.non_field_errors.join(' ')}</p>}

      <form onSubmit={handleSubmit}>
        <Section
          title="Soubory"
          subtitle={
            documentId
              ? 'Přidejte dodatky, přílohy nebo nové skeny.'
              : 'Smlouvu, dodatky i přílohy můžete nahrát najednou. Název se doplní podle prvního souboru.'
          }
        >
          <FileDropzone items={uploads} onAdd={addUploads} onChange={updateUpload} onRemove={removeUpload} disabled={busy} />
        </Section>

        <Section title="Základní údaje">
          <div className="doc-grid">
            <Field label="Název *" error={errors.title} wide>
              <input
                className="form-input"
                required
                maxLength={200}
                placeholder="např. Pojistná smlouva domu 2026"
                value={form.title}
                onChange={(e) => set('title', e.target.value)}
              />
            </Field>
            <Field label="Kategorie *" error={errors.category} wide>
              <Chips
                role="radio"
                items={lookups.categories}
                isActive={(c) => String(c.id) === String(form.category)}
                onToggle={(c) => set('category', String(c.id))}
              />
            </Field>
            <Field label="Protistrana" error={errors.counterparty}>
              <select className="form-input" value={form.counterparty} onChange={(e) => set('counterparty', e.target.value)}>
                <option value="">—</option>
                {lookups.counterparties.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
                <option value={NEW_COUNTERPARTY}>+ Nová protistrana…</option>
              </select>
              {form.counterparty === NEW_COUNTERPARTY && (
                <input
                  className="form-input"
                  style={{ marginTop: '0.5rem' }}
                  placeholder="Název firmy"
                  required
                  autoFocus
                  maxLength={100}
                  value={newCounterparty}
                  onChange={(e) => setNewCounterparty(e.target.value)}
                />
              )}
            </Field>
            <Field label="Číslo smlouvy / pojistky" error={errors.reference_number}>
              <input className="form-input" maxLength={100} value={form.reference_number} onChange={(e) => set('reference_number', e.target.value)} />
            </Field>
            <Field label="Datum vystavení" error={errors.issued_date}>
              <input type="date" className="form-input" value={form.issued_date} onChange={(e) => set('issued_date', e.target.value)} />
            </Field>
          </div>
        </Section>

        {showValidity && (
          <Section title="Platnost" subtitle="Podle těchto údajů Dumis upozorní na konec platnosti a na poslední den pro výpověď.">
            <div className="doc-grid">
              <Field label="Platnost od" error={errors.valid_from}>
                <input type="date" className="form-input" value={form.valid_from} onChange={(e) => set('valid_from', e.target.value)} />
              </Field>
              <Field label="Platnost do" error={errors.valid_to} hint="Prázdné = doba neurčitá">
                <input type="date" className="form-input" value={form.valid_to} onChange={(e) => set('valid_to', e.target.value)} />
              </Field>
              <Field label="Výpovědní lhůta (dny)" error={errors.notice_period_days}>
                <input
                  type="number"
                  min="0"
                  className="form-input"
                  value={form.notice_period_days}
                  onChange={(e) => set('notice_period_days', e.target.value)}
                />
              </Field>
              <Field label="Prolongace" error={errors.auto_renewal}>
                <label className="doc-switch">
                  <input type="checkbox" checked={form.auto_renewal} onChange={(e) => set('auto_renewal', e.target.checked)} />
                  <span className="doc-switch__track" aria-hidden="true" />
                  <span>Smlouva se sama prodlužuje</span>
                </label>
              </Field>
            </div>
          </Section>
        )}

        {showReview && (
          <Section title="Revize">
            <div className="doc-grid">
              <Field label="Poslední revize" error={errors.last_review_date}>
                <input type="date" className="form-input" value={form.last_review_date} onChange={(e) => set('last_review_date', e.target.value)} />
              </Field>
              <Field
                label="Interval (měsíce)"
                error={errors.review_interval_months}
                hint={category?.default_review_interval_months ? `Výchozí pro kategorii: ${category.default_review_interval_months}` : ''}
              >
                <input
                  type="number"
                  min="1"
                  className="form-input"
                  value={form.review_interval_months}
                  onChange={(e) => set('review_interval_months', e.target.value)}
                />
              </Field>
              <Field label="Další revize" error={errors.next_review_date} hint="Prázdné = dopočítá se z poslední revize">
                <input type="date" className="form-input" value={form.next_review_date} onChange={(e) => set('next_review_date', e.target.value)} />
              </Field>
            </div>
          </Section>
        )}

        <Section title="Další údaje">
          <div className="doc-grid">
            <Field label="Částka za rok" error={errors.annual_amount}>
              <div className="doc-input-suffix">
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  className="form-input"
                  value={form.annual_amount}
                  onChange={(e) => set('annual_amount', e.target.value)}
                />
                <span>Kč</span>
              </div>
            </Field>
            <Field label="Odpovědná osoba" error={errors.responsible_user}>
              <select className="form-input" value={form.responsible_user} onChange={(e) => set('responsible_user', e.target.value)}>
                <option value="">—</option>
                {lookups.users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {userName(u)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Nahrazuje dokument" error={errors.supersedes}>
              <select className="form-input" value={form.supersedes} onChange={(e) => set('supersedes', e.target.value)}>
                <option value="">—</option>
                {candidates.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.title}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Popis / poznámka" error={errors.description} wide>
              <textarea className="form-textarea form-input" rows={3} value={form.description} onChange={(e) => set('description', e.target.value)} />
            </Field>
            {lookups.tags.length > 0 && (
              <Field label="Štítky" error={errors.tag_ids} hint="Štítky se spravují v Administraci → Štítky" wide>
                <Chips prefix items={lookups.tags} isActive={(t) => form.tag_ids.includes(t.id)} onToggle={(t) => toggleTag(t.id)} />
              </Field>
            )}
          </div>
        </Section>

        <div className="doc-actionbar">
          <button type="submit" className="btn--primary" disabled={busy}>
            {submitLabel}
          </button>
          <a className="btn--secondary" href={cancelHref}>
            Zrušit
          </a>
        </div>
      </form>
    </section>
  )
}
