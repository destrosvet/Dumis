import { useEffect, useState } from 'react'
import { apiFetch } from '../../api.js'
import { navigate } from '../../documents/router.js'
import { FREQ_OPTIONS, recurrenceLabel, userName, VISIBILITY_OPTIONS } from '../format.js'

const EMPTY = {
  title: '',
  category: '',
  description: '',
  location: '',
  subject: '',
  entrance: '',
  start_date: '',
  start_time: '',
  end_date: '',
  end_time: '',
  recurrence: 'none',
  recurrence_freq: 'yearly',
  recurrence_interval: 1,
  recurrence_until: '',
  track_completion: false,
  visibility: 'owners',
  responsible_user: '',
}

const NULLABLE = ['entrance', 'start_time', 'end_date', 'end_time', 'recurrence_until', 'responsible_user']

const RECURRENCE_OPTIONS = [
  ['none', 'Jednorázová', 'Např. shromáždění nebo odstávka.'],
  ['fixed', 'Pevný rozvrh', 'Např. schůze výboru každý měsíc, odečty každý rok.'],
  ['after_done', 'Od posledního provedení', 'Revize: další termín se počítá od data, kdy se skutečně provedla.'],
]

function toFormState(event) {
  const state = { ...EMPTY }
  Object.keys(EMPTY).forEach((key) => {
    const value = event[key]
    if (value === null || value === undefined) return
    state[key] = typeof value === 'object' && 'id' in value ? String(value.id) : value
  })
  ;['start_time', 'end_time'].forEach((key) => {
    if (state[key]) state[key] = state[key].slice(0, 5)
  })
  return state
}

function Field({ label, error, hint, children, htmlFor }) {
  return (
    <div className="doc-field">
      <label className="doc-label" htmlFor={htmlFor}>
        {label}
      </label>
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

function OptionCards({ options, value, onChange, name }) {
  return (
    <div className="doc-category-picker cal-option-cards" role="radiogroup" aria-label={name}>
      {options.map(([key, label, hint]) => (
        <button
          type="button"
          key={key}
          role="radio"
          aria-checked={value === key}
          className={`doc-category-option color-brand${value === key ? ' is-selected' : ''}`}
          onClick={() => onChange(key)}
        >
          <span className="doc-category-option__dot" />
          <span className="doc-category-option__name">{label}</span>
          <span className="doc-category-option__hint">{hint}</span>
        </button>
      ))}
    </div>
  )
}

export default function EventForm({ eventId, categories, lookups, onLookupsChanged, initialCategory, initialDate }) {
  const [form, setForm] = useState(() => ({ ...EMPTY, start_date: initialDate || '' }))
  const [counterpartyName, setCounterpartyName] = useState('')
  const [loaded, setLoaded] = useState(!eventId)
  const [errors, setErrors] = useState({})
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!eventId) return
    apiFetch(`calendar/events/${eventId}/`).then((event) => {
      setForm(toFormState(event))
      setCounterpartyName(event.counterparty ? event.counterparty.name : '')
      setLoaded(true)
    })
  }, [eventId])

  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }))

  function chooseCategory(id, isInitial = false) {
    const category = categories.find((c) => String(c.id) === String(id))
    setForm((current) => {
      const next = { ...current, category: String(id) }
      // A new event takes its category's defaults; an existing one keeps what was chosen for it.
      if (category && !eventId) {
        next.visibility = category.default_visibility
        next.track_completion = category.default_track_completion
        if (isInitial || current.recurrence === 'none') {
          next.recurrence = category.default_track_completion ? 'after_done' : 'none'
        }
      }
      return next
    })
  }

  useEffect(() => {
    if (!eventId && initialCategory && categories.length && !form.category) chooseCategory(initialCategory, true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [categories, initialCategory])

  async function handleSubmit(e) {
    e.preventDefault()
    setBusy(true)
    setErrors({})
    const payload = { ...form, counterparty_name: counterpartyName }
    NULLABLE.forEach((key) => {
      if (payload[key] === '') payload[key] = null
    })
    payload.recurrence_interval = Number(payload.recurrence_interval) || 1
    try {
      const saved = await apiFetch(eventId ? `calendar/events/${eventId}/` : 'calendar/events/', {
        method: eventId ? 'PATCH' : 'POST',
        body: JSON.stringify(payload),
      })
      onLookupsChanged()
      navigate(`/event/${saved.id}`)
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

  const repeating = form.recurrence !== 'none'

  return (
    <section className="main-content doc-app">
      <p className="doc-back">
        <a href={eventId ? `#/event/${eventId}` : '#/'}>← {eventId ? 'Zpět na událost' : 'Zpět na kalendář'}</a>
      </p>
      <h1 className="page-title">{eventId ? 'Upravit událost' : 'Nová událost'}</h1>
      {errors.non_field_errors && <p className="alert alert-warning">{errors.non_field_errors.join(' ')}</p>}

      <form onSubmit={handleSubmit} className="doc-form">
        <Section title="Co a kdy">
          <Field label="Název" error={errors.title} htmlFor="cal-title">
            <input
              id="cal-title"
              className="doc-input doc-input--lg"
              required
              maxLength={200}
              placeholder="např. Revize hromosvodu"
              value={form.title}
              onChange={(e) => set('title', e.target.value)}
            />
          </Field>

          <Field label="Kategorie" error={errors.category}>
            <div className="doc-category-picker" role="radiogroup">
              {categories
                .filter((c) => !c.hidden || String(c.id) === String(form.category))
                .map((c) => (
                  <button
                    type="button"
                    key={c.id}
                    role="radio"
                    aria-checked={String(c.id) === String(form.category)}
                    className={`doc-category-option color-${c.color}${String(c.id) === String(form.category) ? ' is-selected' : ''}`}
                    onClick={() => chooseCategory(c.id)}
                  >
                    <span className="doc-category-option__dot" />
                    <span className="doc-category-option__name">{c.name}</span>
                    <span className="doc-category-option__hint">{VISIBILITY_OPTIONS.find(([k]) => k === c.default_visibility)?.[1]}</span>
                  </button>
                ))}
            </div>
            <input className="doc-sr-only" tabIndex={-1} required value={form.category} onChange={() => {}} aria-hidden="true" />
          </Field>

          <div className="doc-grid">
            <Field label={repeating ? 'První termín' : 'Datum'} error={errors.start_date} htmlFor="cal-start-date">
              <input id="cal-start-date" type="date" required className="doc-input" value={form.start_date} onChange={(e) => set('start_date', e.target.value)} />
            </Field>
            <Field label="Čas od" error={errors.start_time} hint="Prázdné = celý den" htmlFor="cal-start-time">
              <input id="cal-start-time" type="time" className="doc-input" value={form.start_time} onChange={(e) => set('start_time', e.target.value)} />
            </Field>
            <Field label="Čas do" error={errors.end_time} htmlFor="cal-end-time">
              <input id="cal-end-time" type="time" className="doc-input" disabled={!form.start_time} value={form.end_time} onChange={(e) => set('end_time', e.target.value)} />
            </Field>
            <Field label="Konec (vícedenní)" error={errors.end_date} hint="Jen pokud trvá více dní" htmlFor="cal-end-date">
              <input id="cal-end-date" type="date" className="doc-input" value={form.end_date} onChange={(e) => set('end_date', e.target.value)} />
            </Field>
          </div>
        </Section>

        <Section title="Opakování">
          <OptionCards name="Opakování" options={RECURRENCE_OPTIONS} value={form.recurrence} onChange={(v) => set('recurrence', v)} />
          {repeating && (
            <div className="doc-grid" style={{ marginTop: '1rem' }}>
              <Field label="Opakovat každých" error={errors.recurrence_interval || errors.recurrence_freq}>
                <div className="doc-input-group cal-interval">
                  <input
                    type="number"
                    min="1"
                    max="100"
                    required
                    className="doc-input"
                    value={form.recurrence_interval}
                    onChange={(e) => set('recurrence_interval', e.target.value)}
                  />
                  <select className="doc-input" value={form.recurrence_freq} onChange={(e) => set('recurrence_freq', e.target.value)}>
                    {FREQ_OPTIONS.map(([key, label]) => (
                      <option key={key} value={key}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
              </Field>
              <Field label="Opakovat do" error={errors.recurrence_until} hint="Prázdné = bez konce" htmlFor="cal-until">
                <input id="cal-until" type="date" className="doc-input" value={form.recurrence_until} onChange={(e) => set('recurrence_until', e.target.value)} />
              </Field>
            </div>
          )}
          {repeating && <div className="doc-callout">{recurrenceLabel(form)}</div>}
          {form.recurrence !== 'after_done' && (
            <label className="doc-switch" style={{ marginTop: '1rem' }}>
              <input type="checkbox" checked={form.track_completion} onChange={(e) => set('track_completion', e.target.checked)} />
              <span className="doc-switch__track" />
              Hlídat provedení (nesplněný termín se zobrazí jako „po termínu“)
            </label>
          )}
        </Section>

        <Section title="Pro koho je viditelná" subtitle="Veřejné události se zobrazí i nepřihlášeným návštěvníkům webu.">
          <OptionCards name="Viditelnost" options={VISIBILITY_OPTIONS} value={form.visibility} onChange={(v) => set('visibility', v)} />
          {errors.visibility && <p className="doc-error">{errors.visibility}</p>}
        </Section>

        <Section title="Podrobnosti">
          <div className="doc-grid">
            <Field label="Předmět revize" error={errors.subject} hint="Zařízení nebo místo, např. výtah ve vchodu A" htmlFor="cal-subject">
              <input id="cal-subject" className="doc-input" maxLength={200} value={form.subject} onChange={(e) => set('subject', e.target.value)} />
            </Field>
            <Field label="Místo" error={errors.location} htmlFor="cal-location">
              <input id="cal-location" className="doc-input" maxLength={200} placeholder="např. společenská místnost" value={form.location} onChange={(e) => set('location', e.target.value)} />
            </Field>
            {lookups.entrances.length > 0 && (
              <Field label="Vchod" error={errors.entrance} htmlFor="cal-entrance">
                <select id="cal-entrance" className="doc-input" value={form.entrance} onChange={(e) => set('entrance', e.target.value)}>
                  <option value="">—</option>
                  {lookups.entrances.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.description}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            <Field label="Dodavatel" error={errors.counterparty || errors.counterparty_name} hint="Vyberte ze seznamu, nebo napište novou firmu" htmlFor="cal-counterparty">
              <input
                id="cal-counterparty"
                className="doc-input"
                list="cal-counterparties"
                maxLength={100}
                value={counterpartyName}
                onChange={(e) => setCounterpartyName(e.target.value)}
              />
              <datalist id="cal-counterparties">
                {lookups.counterparties.map((c) => (
                  <option key={c.id} value={c.name} />
                ))}
              </datalist>
            </Field>
            <Field label="Odpovědná osoba" error={errors.responsible_user} htmlFor="cal-responsible">
              <select id="cal-responsible" className="doc-input" value={form.responsible_user} onChange={(e) => set('responsible_user', e.target.value)}>
                <option value="">—</option>
                {lookups.users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {userName(u)}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <Field label="Popis" error={errors.description} htmlFor="cal-description">
            <textarea id="cal-description" className="doc-input" rows={3} value={form.description} onChange={(e) => set('description', e.target.value)} />
          </Field>
        </Section>

        <div className="doc-actionbar">
          <a className="btn--secondary" href={eventId ? `#/event/${eventId}` : '#/'}>
            Zrušit
          </a>
          <button type="submit" className="btn--primary" disabled={busy}>
            {busy ? 'Ukládám…' : 'Uložit'}
          </button>
        </div>
      </form>
    </section>
  )
}
