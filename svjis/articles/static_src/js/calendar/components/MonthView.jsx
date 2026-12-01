import { useEffect, useState } from 'react'
import { apiFetch } from '../../api.js'
import { navigate } from '../../documents/router.js'
import { MONTHS, WEEKDAYS_SHORT, toISO, todayISO } from '../format.js'

function parseMonth(value) {
  const match = /^(\d{4})-(\d{2})$/.exec(value || '')
  const now = new Date()
  return match ? { year: Number(match[1]), month: Number(match[2]) - 1 } : { year: now.getFullYear(), month: now.getMonth() }
}

function monthKey(year, month) {
  const d = new Date(year, month, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

// Six Monday-first weeks covering the month.
function gridDays(year, month) {
  const first = new Date(year, month, 1)
  const offset = (first.getDay() + 6) % 7
  const start = new Date(year, month, 1 - offset)
  return Array.from({ length: 42 }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i))
}

function open(item) {
  if (item.url.startsWith('#')) navigate(item.url.slice(1))
  else window.location.href = item.url
}

export default function MonthView({ params, categories, canEdit }) {
  const { year, month } = parseMonth(params.get('m'))
  const category = params.get('category') || ''
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)

  const days = gridDays(year, month)
  const from = toISO(days[0])
  const to = toISO(days[days.length - 1])

  useEffect(() => {
    const query = new URLSearchParams({ from, to })
    if (category) query.set('category', category)
    let cancelled = false
    setData(null)
    setError(null)
    apiFetch(`calendar/agenda/?${query}`)
      .then((result) => !cancelled && setData(result))
      .catch((err) => !cancelled && setError(err))
    return () => {
      cancelled = true
    }
  }, [from, to, category])

  function go(m) {
    const next = new URLSearchParams(params)
    next.set('m', m)
    navigate('/month', next)
  }

  const byDay = {}
  ;(data?.results || []).forEach((item) => {
    ;(byDay[item.date] = byDay[item.date] || []).push(item)
  })
  const today = todayISO()

  return (
    <section className="main-content doc-app">
      <div className="cal-month-header">
        <h1 className="page-title">
          {MONTHS[month].charAt(0).toUpperCase() + MONTHS[month].slice(1)} {year}
        </h1>
        <div className="cal-month-header__nav">
          <button type="button" className="btn--secondary btn--sm" onClick={() => go(monthKey(year, month - 1))} aria-label="Předchozí měsíc">
            ←
          </button>
          <button type="button" className="btn--secondary btn--sm" onClick={() => go(monthKey(new Date().getFullYear(), new Date().getMonth()))}>
            Dnes
          </button>
          <button type="button" className="btn--secondary btn--sm" onClick={() => go(monthKey(year, month + 1))} aria-label="Další měsíc">
            →
          </button>
          <select
            className="common-input"
            style={{ width: 'auto' }}
            aria-label="Kategorie"
            value={category}
            onChange={(e) => {
              const next = new URLSearchParams(params)
              if (e.target.value) next.set('category', e.target.value)
              else next.delete('category')
              navigate('/month', next)
            }}
          >
            <option value="">Všechny kategorie</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <a href="#/" className="btn--secondary btn--sm">
            Seznam
          </a>
        </div>
      </div>

      {error && <p className="alert alert-warning">Nepodařilo se načíst kalendář.</p>}

      <div className={`cal-grid${data ? '' : ' is-loading'}`}>
        {WEEKDAYS_SHORT.map((d) => (
          <div key={d} className="cal-grid__weekday">
            {d}
          </div>
        ))}
        {days.map((d) => {
          const iso = toISO(d)
          const items = byDay[iso] || []
          const outside = d.getMonth() !== month
          return (
            <div key={iso} className={`cal-grid__day${outside ? ' is-outside' : ''}${iso === today ? ' is-today' : ''}`}>
              <div className="cal-grid__date">
                {canEdit ? (
                  <a href={`#/new?date=${iso}`} title="Přidat událost na tento den">
                    {d.getDate()}
                  </a>
                ) : (
                  d.getDate()
                )}
              </div>
              {items.map((item) => (
                <button
                  type="button"
                  key={item.key}
                  className={`cal-chip color-${item.category.color} cal-chip--${item.status}`}
                  title={`${item.title}${item.start_time ? ` · ${item.start_time}` : ''}`}
                  onClick={() => open(item)}
                >
                  {item.start_time && <span className="cal-chip__time">{item.start_time}</span>}
                  {item.title}
                </button>
              ))}
            </div>
          )
        })}
      </div>

    </section>
  )
}
