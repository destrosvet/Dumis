import { useEffect, useState } from 'react'
import { apiFetch } from '../../api.js'
import { navigate } from '../router.js'
import { userName } from '../format.js'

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

function Field({ label, error, children, hint }) {
  return (
    <div style={{ marginBottom: '1rem' }}>
      <label className="form-label">{label}</label>
      {children}
      {hint && <p className="form-hint">{hint}</p>}
      {error && <p className="form-error">{Array.isArray(error) ? error.join(' ') : error}</p>}
    </div>
  )
}

const grid = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(12rem, 1fr))', gap: '0 1rem' }

export default function DocumentForm({ documentId, lookups, onLookupsChanged, initialCategory }) {
  const [form, setForm] = useState(() => ({ ...EMPTY, category: initialCategory || '' }))
  const [loaded, setLoaded] = useState(!documentId)
  const [newCounterparty, setNewCounterparty] = useState('')
  const [file, setFile] = useState(null)
  const [errors, setErrors] = useState({})
  const [busy, setBusy] = useState(false)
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

  async function handleSubmit(e) {
    e.preventDefault()
    setBusy(true)
    setErrors({})
    try {
      const payload = toPayload(form)
      if (form.counterparty === NEW_COUNTERPARTY) {
        const created = await apiFetch('counterparties/', {
          method: 'POST',
          body: JSON.stringify({ name: newCounterparty.trim() }),
        }).catch((err) => {
          throw { data: { counterparty: err.data?.name || ['Protistranu se nepodařilo založit.'] } }
        })
        payload.counterparty = created.id
        onLookupsChanged()
      }
      const saved = await apiFetch(documentId ? `documents/${documentId}/` : 'documents/', {
        method: documentId ? 'PATCH' : 'POST',
        body: JSON.stringify(payload),
      })
      if (file) {
        const body = new FormData()
        body.append('file', file)
        await apiFetch(`documents/${saved.id}/files/`, { method: 'POST', body })
      }
      onLookupsChanged()
      navigate(`/doc/${saved.id}`)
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

  return (
    <section className="main-content">
      <h1 className="page-title">{documentId ? 'Upravit dokument' : 'Nový dokument'}</h1>
      {errors.non_field_errors && <p className="alert alert-warning">{errors.non_field_errors.join(' ')}</p>}

      <form onSubmit={handleSubmit}>
        <div style={grid}>
          <Field label="Název *" error={errors.title}>
            <input className="form-input" required maxLength={200} value={form.title} onChange={(e) => set('title', e.target.value)} />
          </Field>
          <Field label="Kategorie *" error={errors.category}>
            <select className="form-input" required value={form.category} onChange={(e) => set('category', e.target.value)}>
              <option value="">Vyberte…</option>
              {lookups.categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <div style={grid}>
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

        {showValidity && (
          <div style={grid}>
            <Field label="Platnost od" error={errors.valid_from}>
              <input type="date" className="form-input" value={form.valid_from} onChange={(e) => set('valid_from', e.target.value)} />
            </Field>
            <Field label="Platnost do" error={errors.valid_to} hint="Prázdné = doba neurčitá">
              <input type="date" className="form-input" value={form.valid_to} onChange={(e) => set('valid_to', e.target.value)} />
            </Field>
            <Field label="Výpovědní lhůta (dny)" error={errors.notice_period_days} hint="Hlídá se poslední den pro výpověď">
              <input type="number" min="0" className="form-input" value={form.notice_period_days} onChange={(e) => set('notice_period_days', e.target.value)} />
            </Field>
            <Field label="Automatická prolongace" error={errors.auto_renewal}>
              <label>
                <input type="checkbox" checked={form.auto_renewal} onChange={(e) => set('auto_renewal', e.target.checked)} /> Smlouva se sama
                prodlužuje
              </label>
            </Field>
          </div>
        )}

        {showReview && (
          <div style={grid}>
            <Field label="Poslední revize" error={errors.last_review_date}>
              <input type="date" className="form-input" value={form.last_review_date} onChange={(e) => set('last_review_date', e.target.value)} />
            </Field>
            <Field
              label="Interval revize (měsíce)"
              error={errors.review_interval_months}
              hint={category?.default_review_interval_months ? `Výchozí pro kategorii: ${category.default_review_interval_months}` : ''}
            >
              <input type="number" min="1" className="form-input" value={form.review_interval_months} onChange={(e) => set('review_interval_months', e.target.value)} />
            </Field>
            <Field label="Další revize" error={errors.next_review_date} hint="Prázdné = dopočítá se z poslední revize a intervalu">
              <input type="date" className="form-input" value={form.next_review_date} onChange={(e) => set('next_review_date', e.target.value)} />
            </Field>
          </div>
        )}

        <div style={grid}>
          <Field label="Částka za rok (Kč)" error={errors.annual_amount}>
            <input type="number" step="0.01" min="0" className="form-input" value={form.annual_amount} onChange={(e) => set('annual_amount', e.target.value)} />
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
        </div>

        <Field label="Popis / poznámka" error={errors.description}>
          <textarea className="form-textarea form-input" rows={4} value={form.description} onChange={(e) => set('description', e.target.value)} />
        </Field>

        {lookups.tags.length > 0 && (
          <Field label="Štítky" error={errors.tag_ids} hint="Štítky se spravují v Administraci → Štítky">
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem' }}>
              {lookups.tags.map((t) => (
                <label key={t.id}>
                  <input type="checkbox" checked={form.tag_ids.includes(t.id)} onChange={() => toggleTag(t.id)} /> {t.name}
                </label>
              ))}
            </div>
          </Field>
        )}

        {!documentId && (
          <Field label="Soubor" hint="Další soubory (dodatky, přílohy) lze přidat v detailu dokumentu">
            <input type="file" className="form-input" onChange={(e) => setFile(e.target.files[0] || null)} />
          </Field>
        )}

        <div className="detail-actions">
          <button type="submit" className="btn--primary" disabled={busy}>
            {busy ? 'Ukládám…' : 'Uložit'}
          </button>
          <a className="btn--secondary" href={documentId ? `#/doc/${documentId}` : '#/'}>
            Zrušit
          </a>
        </div>
      </form>
    </section>
  )
}
