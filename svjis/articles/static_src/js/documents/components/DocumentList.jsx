import { useEffect, useState } from 'react'
import { apiFetch } from '../../api.js'
import { navigate } from '../router.js'
import { actionLabel, formatDate, relativeDays, STATUS_LABELS } from '../format.js'
import { CategoryBadge, StatusBadge, TagBadges } from './Badges.jsx'
import Paginator from '../../homepage/components/Paginator.jsx'

const FILTER_KEYS = ['search', 'category', 'counterparty', 'tag', 'status', 'archived', 'ordering']

function buildApiUrl(params) {
  const query = new URLSearchParams()
  FILTER_KEYS.forEach((key) => {
    const value = params.get(key)
    if (value) query.set(key, value)
  })
  const qs = query.toString()
  return `/api/v1/documents/${qs ? `?${qs}` : ''}`
}

export default function DocumentList({ params, lookups, canEdit }) {
  const [url, setUrl] = useState(() => buildApiUrl(params))
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [searchInput, setSearchInput] = useState(params.get('search') || '')

  const paramsKey = params.toString()
  useEffect(() => {
    setUrl(buildApiUrl(params))
    setSearchInput(params.get('search') || '')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paramsKey])

  useEffect(() => {
    let cancelled = false
    setError(null)
    apiFetch(url)
      .then((result) => !cancelled && setData(result))
      .catch((err) => !cancelled && setError(err))
    return () => {
      cancelled = true
    }
  }, [url])

  function setParam(key, value) {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    navigate('/', next)
  }

  function handleSearch(e) {
    e.preventDefault()
    setParam('search', searchInput.trim())
  }

  const archived = params.get('archived') === '1'
  const category = lookups.categories.find((c) => String(c.id) === params.get('category'))
  let header = 'Všechny dokumenty'
  if (category) header = category.name
  if (archived) header = category ? `Archiv: ${category.name}` : 'Archiv'

  const newLink = category ? `#/new?category=${category.id}` : '#/new'

  return (
    <section className="main-content">
      <h1 className="page-title">{header}</h1>

      <form className="filter-container" onSubmit={handleSearch}>
        <div className="filter-item" style={{ flex: '1 1 18rem', display: 'flex', gap: '0.5rem' }}>
          <input
            type="search"
            className="common-input"
            placeholder="Hledat v názvu, protistraně, štítcích, souborech…"
            aria-label="Hledat"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
          />
          <button type="submit" className="btn--secondary">
            Hledat
          </button>
        </div>
        {canEdit && (
          <div className="filter-item">
            <a href={newLink} className="btn--primary">
              Nový dokument
            </a>
          </div>
        )}
      </form>

      <div className="filter-container">
        <div className="filter-item" style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
          <select
            className="common-input"
            style={{ width: 'auto' }}
            aria-label="Kategorie"
            value={params.get('category') || ''}
            onChange={(e) => setParam('category', e.target.value)}
          >
            <option value="">Všechny kategorie</option>
            {lookups.categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <select
            className="common-input"
            style={{ width: 'auto' }}
            aria-label="Protistrana"
            value={params.get('counterparty') || ''}
            onChange={(e) => setParam('counterparty', e.target.value)}
          >
            <option value="">Všechny protistrany</option>
            {lookups.counterparties.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          {lookups.tags.length > 0 && (
            <select
              className="common-input"
              style={{ width: 'auto' }}
              aria-label="Štítek"
              value={params.get('tag') || ''}
              onChange={(e) => setParam('tag', e.target.value)}
            >
              <option value="">Všechny štítky</option>
              {lookups.tags.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          )}
          {!archived && (
            <select
              className="common-input"
              style={{ width: 'auto' }}
              aria-label="Stav"
              value={params.get('status') || ''}
              onChange={(e) => setParam('status', e.target.value)}
            >
              <option value="">Všechny stavy</option>
              {['valid', 'attention', 'overdue'].map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABELS[s]}
                </option>
              ))}
            </select>
          )}
          <select
            className="common-input"
            style={{ width: 'auto' }}
            aria-label="Řazení"
            value={params.get('ordering') || ''}
            onChange={(e) => setParam('ordering', e.target.value)}
          >
            <option value="">Řadit podle kategorie</option>
            <option value="title">Podle názvu</option>
            <option value="-updated">Naposledy změněné</option>
            <option value="valid_to">Podle konce platnosti</option>
            <option value="next_review">Podle další revize</option>
          </select>
        </div>
      </div>

      {error && <p className="alert alert-warning">Nepodařilo se načíst dokumenty.</p>}
      {!error && !data && <p>Načítání…</p>}
      {data && data.results.length === 0 && (
        <div className="doc-empty">
          {params.toString() ? 'Žádné dokumenty neodpovídají zadání.' : 'Zatím tu nejsou žádné dokumenty.'}
          {canEdit && (
            <div style={{ marginTop: '0.75rem' }}>
              <a href={newLink} className="btn--primary">
                Přidat první dokument
              </a>
            </div>
          )}
        </div>
      )}

      {data && data.results.length > 0 && (
        <div className="table-wrapper">
          <table className="list full-width">
            <thead>
              <tr>
                <th>Název</th>
                <th className="hide-on-mobile">Kategorie</th>
                <th className="hide-on-mobile">Protistrana</th>
                <th>Termín</th>
                <th>Stav</th>
              </tr>
            </thead>
            <tbody>
              {data.results.map((d) => (
                <tr key={d.id} className="row-link" onClick={() => navigate(`/doc/${d.id}`)}>
                  <td>
                    <a href={`#/doc/${d.id}`} onClick={(e) => e.stopPropagation()}>
                      <strong>{d.title}</strong>
                    </a>
                    {d.reference_number && <div className="form-hint">č. {d.reference_number}</div>}
                    <div>
                      <TagBadges tags={d.tags} />
                    </div>
                  </td>
                  <td className="hide-on-mobile">
                    <CategoryBadge category={d.category} />
                  </td>
                  <td className="hide-on-mobile">{d.counterparty ? d.counterparty.name : ''}</td>
                  <td>
                    {d.action_date && (
                      <span className="doc-when">
                        <small>{actionLabel(d.category)}</small>
                        {formatDate(d.action_date)}
                        {!d.archived && <small>{relativeDays(d.action_date)}</small>}
                      </span>
                    )}
                  </td>
                  <td>
                    <StatusBadge status={d.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {data && (
        <Paginator
          hasPrevious={Boolean(data.previous)}
          hasNext={Boolean(data.next)}
          onPrevious={() => setUrl(data.previous)}
          onNext={() => setUrl(data.next)}
        />
      )}
    </section>
  )
}
