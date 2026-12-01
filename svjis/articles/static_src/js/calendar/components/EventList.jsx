import { useEffect, useState } from 'react'
import { apiFetch } from '../../api.js'
import { navigate } from '../../documents/router.js'
import { formatDate, recurrenceLabel, relativeDays, userName } from '../format.js'
import { CategoryBadge, StatusBadge, VisibilityBadge } from './Badges.jsx'

// All event series for the board: what is planned, how it repeats and when it is next due.
export default function EventList({ params, categories }) {
  const [events, setEvents] = useState(null)
  const [error, setError] = useState(null)
  const category = params.get('category') || ''
  const archived = params.get('archived') === '1'

  useEffect(() => {
    const query = new URLSearchParams()
    if (category) query.set('category', category)
    if (archived) query.set('archived', '1')
    setEvents(null)
    apiFetch(`calendar/events/?${query}`).then(setEvents).catch(setError)
  }, [category, archived])

  function setParam(key, value) {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    navigate('/events', next)
  }

  return (
    <section className="main-content doc-app">
      <h1 className="page-title">{archived ? 'Archivované události' : 'Všechny série a události'}</h1>
      <div className="filter-container">
        <div className="filter-item" style={{ display: 'flex', gap: '0.5rem', flex: '1 1 auto', flexWrap: 'wrap' }}>
          <select className="common-input" style={{ width: 'auto' }} aria-label="Kategorie" value={category} onChange={(e) => setParam('category', e.target.value)}>
            <option value="">Všechny kategorie</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <label className="doc-switch">
            <input type="checkbox" checked={archived} onChange={(e) => setParam('archived', e.target.checked ? '1' : '')} />
            <span className="doc-switch__track" />
            Archiv
          </label>
        </div>
        <div className="filter-item">
          <a href="#/new" className="btn--primary">
            Nová událost
          </a>
        </div>
      </div>

      {error && <p className="alert alert-warning">Nepodařilo se načíst události.</p>}
      {!error && !events && <p>Načítání…</p>}
      {events && events.length === 0 && <div className="doc-empty">Žádné události.</div>}
      {events && events.length > 0 && (
        <div className="table-wrapper">
          <table className="list full-width">
            <thead>
              <tr>
                <th>Název</th>
                <th className="hide-on-mobile">Kategorie</th>
                <th className="hide-on-mobile">Opakování</th>
                <th>Další termín</th>
                <th className="hide-on-mobile">Viditelnost</th>
              </tr>
            </thead>
            <tbody>
              {events.map((e) => (
                <tr key={e.id} className="row-link" onClick={() => navigate(`/event/${e.id}`)}>
                  <td>
                    <a href={`#/event/${e.id}`} onClick={(ev) => ev.stopPropagation()}>
                      <strong>{e.title}</strong>
                    </a>
                    <div className="form-hint">{[e.subject, e.counterparty?.name, userName(e.responsible_user)].filter(Boolean).join(' · ')}</div>
                  </td>
                  <td className="hide-on-mobile">
                    <CategoryBadge category={e.category} />
                  </td>
                  <td className="hide-on-mobile">{recurrenceLabel(e)}</td>
                  <td>
                    {e.next ? (
                      <span className="doc-when">
                        {formatDate(e.next.date)}
                        <small>
                          {relativeDays(e.next.date)} <StatusBadge status={e.next.status} />
                        </small>
                      </span>
                    ) : (
                      <span className="doc-muted">—</span>
                    )}
                  </td>
                  <td className="hide-on-mobile">
                    <VisibilityBadge visibility={e.visibility} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
