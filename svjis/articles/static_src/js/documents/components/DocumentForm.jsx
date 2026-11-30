import { useEffect, useState } from 'react'
import { apiFetch } from '../../api.js'
import { navigate } from '../router.js'
import { addDaysISO, addMonthsISO, formatDate, relativeDays, TRACKING_HINTS, userName } from '../format.js'
import { toQueueItems, uploadQueue, titleFromFileName } from '../upload.js'
import Dropzone from './Dropzone.jsx'
import UploadList from './UploadList.jsx'
import TagInput from './TagInput.jsx'

const EMPTY = {
  title: '',
  category: '',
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

function toPayload(state) {
  const payload = {}
  Object.entries(state).forEach(([key, value]) => {
    if (['tag_ids', 'auto_renewal', 'title', 'reference_number', 'description'].includes(key)) payload[key] = value
    else payload[key] = value === '' ? null : value
  })
  return payload
}

function Field({ label, error, hint, children, wide }) {
  return (
    <div className={`doc-field${wide ? ' doc-field--wide' : ''}`}>
      <label className="doc-label">{label}</label>
      {children}
      {hint && <p className="doc-hint">{hint}</p>}
      {error && <p className="doc-error">{Array.isArray(error) ? error.join(' ') : error}</p>}
    </div>
  )
}

function Section({ title, subtitle, children }) {
  return (
    <section className="doc-card">
      <header className="doc-card__header">
        <h2>{title}</h2>
        {subtitle && <p>{subtitle}</p>}
      </header>
      <div className="doc-card__body">{children}</div>
    </section>
  )
}

export default function DocumentForm({ documentId, lookups, onLookupsChanged, initialCategory }) {
  const [form, setForm] = useState(() => ({ ...EMPTY, category: initialCategory || '' }))
  const [counterpartyName, setCounterpartyName] = useState('')
  const [loaded, setLoaded] = useState(!documentId)
  const [queue, setQueue] = useState([])
  const [errors, setErrors] = useState({})
  const [busy, setBusy] = useState(false)
  const [candidates, setCandidates] = useState([])
  const [titleTouched, setTitleTouched] = useState(Boolean(documentId))
  // Set once a new document is created, so a retry after a failed upload updates it instead of creating a duplicate.
  const [savedId, setSavedId] = useState(documentId || null)

  useEffect(() => {
    if (!documentId) return
    apiFetch(`documents/${documentId}/`).then((doc) => {
      setForm(toFormState(doc))
      setCounterpartyName(doc.counterparty ? doc.counterparty.name : '')
      setLoaded(true)
    })
  }, [documentId])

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

  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }))

  function addFiles(files) {
    setQueue((current) => [...current, ...toQueueItems(files)])
    if (!titleTouched && !form.title && files.length) set('title', titleFromFileName(files[0].name))
  }

  async function resolveCounterparty() {
    const name = counterpartyName.trim()
    if (!name) return null
    const existing = lookups.counterparties.find((c) => c.name.toLowerCase() === name.toLowerCase())
    if (existing) return existing.id
    try {
      const created = await apiFetch('counterparties/', { method: 'POST', body: JSON.stringify({ name }) })
      return created.id
    } catch (err) {
      throw { data: { counterparty: err.data?.name || ['Protistranu se nepodařilo založit.'] } }
    }
  }

  async function handleSubmit(e) {
    e.preventDefault()
    setBusy(true)
    setErrors({})
    try {
      const payload = toPayload(form)
      payload.counterparty = await resolveCounterparty()
      const saved = await apiFetch(savedId ? `documents/${savedId}/` : 'documents/', {
        method: savedId ? 'PATCH' : 'POST',
        body: JSON.stringify(payload),
      })
      setSavedId(saved.id)
      const failed = await uploadQueue(saved.id, queue, setQueue)
      onLookupsChanged()
      if (failed === 0) navigate(`/doc/${saved.id}`)
      else {
        // The document is saved; stay here so the user sees which files failed and can retry or remove them.
        setErrors({ non_field_errors: [`Dokument je uložený, ale ${failed} soubor(ů) se nepodařilo nahrát. Zkuste to znovu nebo je odeberte.`] })
      }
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

  // Live preview of the date the board will be reminded about.
  let deadlinePreview = null
  if (tracking === 'validity' && form.valid_to) {
    const date = addDaysISO(form.valid_to, -(Number(form.notice_period_days) || 0))
    deadlinePreview = `Vypovědět nejpozději ${formatDate(date)} (${relativeDays(date)})`
  }
  const interval = Number(form.review_interval_months) || category?.default_review_interval_months
  let reviewPreview = null
  if (tracking === 'review') {
    const next = form.next_review_date || (form.last_review_date && interval ? addMonthsISO(form.last_review_date, interval) : '')
    if (next) reviewPreview = `Další revize ${formatDate(next)} (${relativeDays(next)})`
  }

  return (
    <section className="main-content doc-app">
      <p className="doc-back">
        <a href={documentId ? `#/doc/${documentId}` : '#/'}>← {documentId ? 'Zpět na dokument' : 'Zpět na seznam'}</a>
      </p>
      <h1 className="page-title">{documentId ? 'Upravit dokument' : 'Nový dokument'}</h1>
      {errors.non_field_errors && <p className="alert alert-warning">{errors.non_field_errors.join(' ')}</p>}

      <form onSubmit={handleSubmit} className="doc-form">
        <Section title="Soubory" subtitle={documentId ? 'Přidejte další soubory, stávající najdete v detailu.' : 'Začněte nahráním – název dokumentu se doplní z prvního souboru.'}>
          <Dropzone onFiles={addFiles} disabled={busy} compact={queue.length > 0} />
          <UploadList
            items={queue}
            busy={busy}
            onChange={(id, patch) => setQueue((q) => q.map((i) => (i.id === id ? { ...i, ...patch } : i)))}
            onRemove={(id) => setQueue((q) => q.filter((i) => i.id !== id))}
          />
        </Section>

        <Section title="Základní údaje">
          <Field label="Název" error={errors.title} wide>
            <input
              className="doc-input doc-input--lg"
              required
              maxLength={200}
              placeholder="např. Pojištění domu 2026"
              value={form.title}
              onChange={(e) => {
                setTitleTouched(true)
                set('title', e.target.value)
              }}
            />
          </Field>

          <Field label="Kategorie" error={errors.category} wide>
            <div className="doc-category-picker" role="radiogroup">
              {/* Hidden categories take no new documents; a document already in one keeps it selectable. */}
              {lookups.categories.filter((c) => !c.hidden || String(c.id) === String(form.category)).map((c) => (
                <button
                  type="button"
                  key={c.id}
                  role="radio"
                  aria-checked={String(c.id) === String(form.category)}
                  className={`doc-category-option color-${c.color}${String(c.id) === String(form.category) ? ' is-selected' : ''}`}
                  onClick={() => set('category', String(c.id))}
                >
                  <span className="doc-category-option__dot" />
                  <span className="doc-category-option__name">{c.name}</span>
                  <span className="doc-category-option__hint">{TRACKING_HINTS[c.tracking]}</span>
                </button>
              ))}
            </div>
            {/* keeps native "required" validation for the picker */}
            <input className="doc-sr-only" tabIndex={-1} required value={form.category} onChange={() => {}} aria-hidden="true" />
          </Field>

          <div className="doc-grid">
            <Field label="Protistrana" error={errors.counterparty} hint="Vyberte ze seznamu, nebo napište novou firmu">
              <input
                className="doc-input"
                list="doc-counterparties"
                maxLength={100}
                placeholder="např. Kooperativa"
                value={counterpartyName}
                onChange={(e) => setCounterpartyName(e.target.value)}
              />
              <datalist id="doc-counterparties">
                {lookups.counterparties.map((c) => (
                  <option key={c.id} value={c.name} />
                ))}
              </datalist>
            </Field>
            <Field label="Číslo smlouvy / pojistky" error={errors.reference_number}>
              <input className="doc-input" maxLength={100} value={form.reference_number} onChange={(e) => set('reference_number', e.target.value)} />
            </Field>
            <Field label="Datum vystavení" error={errors.issued_date}>
              <input type="date" className="doc-input" value={form.issued_date} onChange={(e) => set('issued_date', e.target.value)} />
            </Field>
          </div>
        </Section>

        {showValidity && (
          <Section title="Platnost a výpověď" subtitle="Systém upozorní výbor včas před posledním dnem pro výpověď.">
            <div className="doc-grid">
              <Field label="Platnost od" error={errors.valid_from}>
                <input type="date" className="doc-input" value={form.valid_from} onChange={(e) => set('valid_from', e.target.value)} />
              </Field>
              <Field label="Platnost do" error={errors.valid_to} hint="Prázdné = doba neurčitá">
                <input type="date" className="doc-input" value={form.valid_to} onChange={(e) => set('valid_to', e.target.value)} />
              </Field>
              <Field label="Výpovědní lhůta" error={errors.notice_period_days}>
                <div className="doc-input-group">
                  <input type="number" min="0" className="doc-input" value={form.notice_period_days} onChange={(e) => set('notice_period_days', e.target.value)} />
                  <span>dní</span>
                </div>
              </Field>
            </div>
            <label className="doc-switch">
              <input type="checkbox" checked={form.auto_renewal} onChange={(e) => set('auto_renewal', e.target.checked)} />
              <span className="doc-switch__track" />
              Smlouva se automaticky prodlužuje
            </label>
            {deadlinePreview && <div className="doc-callout">{deadlinePreview}</div>}
          </Section>
        )}

        {showReview && (
          <Section title="Revize" subtitle="Další termín se dopočítá z poslední revize a intervalu.">
            <div className="doc-grid">
              <Field label="Poslední revize" error={errors.last_review_date}>
                <input type="date" className="doc-input" value={form.last_review_date} onChange={(e) => set('last_review_date', e.target.value)} />
              </Field>
              <Field label="Interval" error={errors.review_interval_months}>
                <div className="doc-input-group">
                  <input
                    type="number"
                    min="1"
                    className="doc-input"
                    placeholder={category?.default_review_interval_months ? String(category.default_review_interval_months) : ''}
                    value={form.review_interval_months}
                    onChange={(e) => set('review_interval_months', e.target.value)}
                  />
                  <span>měsíců</span>
                </div>
              </Field>
              <Field label="Další revize" error={errors.next_review_date} hint="Vyplňte jen pro jiný než vypočtený termín">
                <input type="date" className="doc-input" value={form.next_review_date} onChange={(e) => set('next_review_date', e.target.value)} />
              </Field>
            </div>
            {reviewPreview && <div className="doc-callout">{reviewPreview}</div>}
          </Section>
        )}

        <Section title="Další údaje">
          <div className="doc-grid">
            <Field label="Částka za rok" error={errors.annual_amount}>
              <div className="doc-input-group">
                <input type="number" step="0.01" min="0" className="doc-input" value={form.annual_amount} onChange={(e) => set('annual_amount', e.target.value)} />
                <span>Kč</span>
              </div>
            </Field>
            <Field label="Odpovědná osoba" error={errors.responsible_user}>
              <select className="doc-input" value={form.responsible_user} onChange={(e) => set('responsible_user', e.target.value)}>
                <option value="">—</option>
                {lookups.users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {userName(u)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Nahrazuje dokument" error={errors.supersedes} hint="Např. loňskou revizi nebo předchozí smlouvu">
              <select className="doc-input" value={form.supersedes} onChange={(e) => set('supersedes', e.target.value)}>
                <option value="">—</option>
                {candidates.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.title}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <Field label="Poznámka" error={errors.description} wide>
            <textarea className="doc-input" rows={3} value={form.description} onChange={(e) => set('description', e.target.value)} />
          </Field>
          <Field label="Štítky" error={errors.tag_ids} hint="Začněte psát pro výběr existujícího štítku, čárkou nebo Enterem přidáte nový" wide>
            <TagInput
              allTags={lookups.tags}
              selectedIds={form.tag_ids}
              onChange={(ids) => set('tag_ids', ids)}
              onTagCreated={onLookupsChanged}
            />
          </Field>
        </Section>

        <div className="doc-actionbar">
          <a className="btn--secondary" href={documentId ? `#/doc/${documentId}` : '#/'}>
            Zrušit
          </a>
          <button type="submit" className="btn--primary" disabled={busy}>
            {busy ? (queue.some((i) => i.status === 'uploading') ? 'Nahrávám soubory…' : 'Ukládám…') : queue.length ? `Uložit a nahrát ${queue.length} soubor${queue.length === 1 ? '' : queue.length < 5 ? 'y' : 'ů'}` : 'Uložit'}
          </button>
        </div>
      </form>
    </section>
  )
}
