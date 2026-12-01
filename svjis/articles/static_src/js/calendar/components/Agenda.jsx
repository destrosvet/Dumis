import { useEffect, useState } from 'react'
import { apiFetch } from '../../api.js'
import { navigate } from '../../documents/router.js'
import { parseISO, toISO, todayISO } from '../format.js'
import AgendaRow from './AgendaRow.jsx'
import CompleteDialog from './CompleteDialog.jsx'

function addDays(iso, days) {
  const d = parseISO(iso)
  d.setDate(d.getDate() + days)
  return toISO(d)
}

function endOfMonth(iso) {
  const d = parseISO(iso)
  return toISO(new Date(d.getFullYear(), d.getMonth() + 1, 0))
}

function addMonths(iso, months) {
  const d = parseISO(iso)
  return toISO(new Date(d.getFullYear(), d.getMonth() + months, d.getDate()))
}

// Groups the board actually works with: what is late, what is this month, what comes next.
function groupItems(items, today) {
  const monthEnd = endOfMonth(today)
  const quarterEnd = addMonths(today, 3)
  const groups = [
    { key: 'overdue', title: 'Po termínu', items: [] },
    { key: 'month', title: 'Tento měsíc', items: [] },
    { key: 'next', title: 'Další 3 měsíce', items: [] },
    { key: 'later', title: 'Později', items: [] },
  ]
  items.forEach((item) => {
    if (item.date < today) groups[0].items.push(item)
    else if (item.date <= monthEnd) groups[1].items.push(item)
    else if (item.date <= quarterEnd) groups[2].items.push(item)
    else groups[3].items.push(item)
  })
  return groups.filter((g) => g.items.length > 0)
}

export default function Agenda({ params, categories, canEdit }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [completing, setCompleting] = useState(null)
  const [reload, setReload] = useState(0)

  const category = params.get('category') || ''
  const source = params.get('source') || ''

  useEffect(() => {
    const today = todayISO()
    const query = new URLSearchParams({ from: today, to: addDays(today, 365), overdue: '1' })
    if (category) query.set('category', category)
    if (source) query.set('source', source)
    let cancelled = false
    setError(null)
    apiFetch(`calendar/agenda/?${query}`)
      .then((result) => !cancelled && setData(result))
      .catch((err) => !cancelled && setError(err))
    return () => {
      cancelled = true
    }
  }, [category, source, reload])

  function setParam(key, value) {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    navigate('/', next)
  }

  const current = categories.find((c) => String(c.id) === category)
  const groups = data ? groupItems(data.results, data.today) : []
  const newLink = current ? `#/new?category=${current.id}` : '#/new'

  return (
    <section className="main-content doc-app">
      <h1 className="page-title">{current ? current.name : 'Nadcházející termíny'}</h1>

      <div className="filter-container">
        <div className="filter-item" style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', flex: '1 1 auto' }}>
          <select className="common-input" style={{ width: 'auto' }} aria-label="Kategorie" value={category} onChange={(e) => setParam('category', e.target.value)}>
            <option value="">Všechny kategorie</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          {canEdit && (
            <select className="common-input" style={{ width: 'auto' }} aria-label="Zdroj" value={source} onChange={(e) => setParam('source', e.target.value)}>
              <option value="">Události, dokumenty i projekty</option>
              <option value="event">Jen události kalendáře</option>
              <option value="document">Jen termíny dokumentů</option>
              <option value="project">Jen termíny projektů</option>
            </select>
          )}
        </div>
        <div className="filter-item" style={{ display: 'flex', gap: '0.5rem' }}>
          <a href="#/month" className="btn--secondary">
            Měsíc
          </a>
          {canEdit && (
            <a href={newLink} className="btn--primary">
              Nová událost
            </a>
          )}
        </div>
      </div>

      {error && <p className="alert alert-warning">Nepodařilo se načíst kalendář.</p>}
      {!error && !data && <p>Načítání…</p>}
      {data && groups.length === 0 && (
        <div className="doc-empty">
          V příštím roce tu nejsou žádné termíny.
          {canEdit && (
            <div style={{ marginTop: '0.75rem' }}>
              <a href={newLink} className="btn--primary">
                Přidat událost
              </a>
            </div>
          )}
        </div>
      )}
      {groups.map((group) => (
        <section key={group.key} className={`cal-group cal-group--${group.key}`}>
          <h2 className="cal-group__title">
            {group.title} <span className="doc-muted">({group.items.length})</span>
          </h2>
          <ul className="cal-list">
            {group.items.map((item) => (
              <AgendaRow key={item.key} item={item} canEdit={canEdit} onComplete={setCompleting} />
            ))}
          </ul>
        </section>
      ))}

      {completing && (
        <CompleteDialog
          item={completing}
          onClose={() => setCompleting(null)}
          onDone={() => {
            setCompleting(null)
            setReload((n) => n + 1)
          }}
        />
      )}
    </section>
  )
}
