import { useEffect, useState } from 'react'
import { apiFetch } from '../../api.js'
import { navigate } from '../../documents/router.js'
import { CalendarIcon } from '../../documents/components/Icons.jsx'
import { formatDate, recurrenceLabel, relativeDays, RESULT_LABELS, ROLE_LABELS, STATUS_COLORS, timeRange, userName } from '../format.js'
import { CategoryBadge, StatusBadge, VisibilityBadge } from './Badges.jsx'
import CompleteDialog from './CompleteDialog.jsx'
import { DateBlock } from './AgendaRow.jsx'

const DOCUMENTS_URL = '/documents/'

function Fact({ label, children }) {
  if (children === null || children === undefined || children === '' || children === false) return null
  return (
    <div className="doc-fact">
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  )
}

function DocumentLinks({ links, canEdit, onRemove }) {
  if (!links || links.length === 0) return null
  return (
    <ul className="cal-doc-links">
      {links.map((link) => (
        <li key={link.id}>
          <span className="cal-doc-links__role">{ROLE_LABELS[link.role] || link.role}</span>
          <a href={`${DOCUMENTS_URL}#/doc/${link.document.id}`}>{link.document.title}</a>
          {canEdit && (
            <button type="button" className="btn--ghost btn--sm" title="Odpojit (dokument zůstane v Dokumentech)" onClick={() => onRemove(link)}>
              Odpojit
            </button>
          )}
        </li>
      ))}
    </ul>
  )
}

function AttachDocument({ eventId, onAttached }) {
  const [search, setSearch] = useState('')
  const [results, setResults] = useState([])
  const [role, setRole] = useState('other')
  const [error, setError] = useState(null)

  useEffect(() => {
    const term = search.trim()
    if (term.length < 2) {
      setResults([])
      return
    }
    const timer = setTimeout(() => {
      apiFetch(`documents/?archived=all&search=${encodeURIComponent(term)}`)
        .then((data) => setResults(data.results.slice(0, 8)))
        .catch(() => setResults([]))
    }, 250)
    return () => clearTimeout(timer)
  }, [search])

  function attach(doc) {
    setError(null)
    apiFetch(`calendar/events/${eventId}/documents/`, { method: 'POST', body: JSON.stringify({ document: doc.id, role }) })
      .then((data) => {
        setSearch('')
        onAttached(data)
      })
      .catch((err) => setError(err.data?.document?.[0] || 'Dokument se nepodařilo připojit.'))
  }

  return (
    <div className="cal-attach">
      <div style={{ display: 'flex', gap: '0.5rem' }}>
        <select className="doc-input" style={{ width: 'auto' }} value={role} onChange={(e) => setRole(e.target.value)} aria-label="Typ dokumentu">
          {Object.entries(ROLE_LABELS).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
        <input className="doc-input" placeholder="Připojit existující dokument – začněte psát název…" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>
      {results.length > 0 && (
        <ul className="doc-tags__menu" style={{ position: 'static', marginTop: '0.35rem' }}>
          {results.map((doc) => (
            <li key={doc.id} onClick={() => attach(doc)}>
              {doc.title} <span className="doc-muted">· {doc.category.name}</span>
            </li>
          ))}
        </ul>
      )}
      {error && <p className="doc-error">{error}</p>}
    </div>
  )
}

function MoveForm({ item, onSave, onCancel }) {
  const [value, setValue] = useState(item.date)
  return (
    <form
      className="cal-move"
      onSubmit={(e) => {
        e.preventDefault()
        onSave(value)
      }}
    >
      <input type="date" className="doc-input doc-input--sm" required value={value} onChange={(e) => setValue(e.target.value)} />
      <button type="submit" className="btn--primary btn--sm">
        Přesunout
      </button>
      <button type="button" className="btn--ghost btn--sm" onClick={onCancel}>
        Zpět
      </button>
    </form>
  )
}

export default function EventDetail({ eventId, canEdit, canViewDocuments }) {
  const [event, setEvent] = useState(null)
  const [error, setError] = useState(null)
  const [completing, setCompleting] = useState(null)
  const [moving, setMoving] = useState(null)

  function load() {
    return apiFetch(`calendar/events/${eventId}/`).then(setEvent).catch(setError)
  }

  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventId])

  function occurrence(payload) {
    return apiFetch(`calendar/events/${eventId}/occurrence/`, { method: 'POST', body: JSON.stringify(payload) }).then(setEvent)
  }

  function resetOccurrence(plannedDate, message) {
    if (!window.confirm(message)) return
    apiFetch(`calendar/events/${eventId}/occurrence/?planned_date=${plannedDate}`, { method: 'DELETE' }).then(setEvent)
  }

  function removeLink(link) {
    if (!window.confirm(`Odpojit dokument „${link.document.title}“? V Dokumentech zůstane.`)) return
    apiFetch(`calendar/events/${eventId}/documents/${link.id}/`, { method: 'DELETE' }).then(setEvent)
  }

  function setArchived(archived) {
    apiFetch(`calendar/events/${eventId}/`, { method: 'PATCH', body: JSON.stringify({ archived }) }).then(setEvent)
  }

  function handleDelete() {
    if (!window.confirm('Opravdu událost trvale smazat i s historií? Připojené dokumenty v Dokumentech zůstanou. Pro ukončení série stačí Archivovat.')) return
    apiFetch(`calendar/events/${eventId}/`, { method: 'DELETE' }).then(() => navigate('/'))
  }

  if (error) {
    return (
      <section className="main-content">
        <p className="alert alert-warning">{error.status === 404 ? 'Událost neexistuje nebo k ní nemáte přístup.' : 'Událost se nepodařilo načíst.'}</p>
        <a href="#/">Zpět na kalendář</a>
      </section>
    )
  }
  if (!event) {
    return (
      <section className="main-content">
        <p>Načítání…</p>
      </section>
    )
  }

  const next = event.upcoming[0]
  const cp = event.counterparty
  const done = event.history.filter((h) => h.done_date)
  const changed = event.history.filter((h) => !h.done_date && (h.cancelled || h.moved_to))

  return (
    <section className="main-content doc-app">
      <p className="doc-back">
        <a
          href="#/"
          onClick={(e) => {
            if (window.history.length > 1) {
              e.preventDefault()
              window.history.back()
            }
          }}
        >
          ← Zpět na kalendář
        </a>
      </p>

      <header className="doc-detail-header">
        <div>
          <div className="doc-detail-header__badges">
            <CategoryBadge category={event.category} />
            {canEdit && <VisibilityBadge visibility={event.visibility} />}
            {event.archived && <span className="badge badge--slate">Archiv</span>}
          </div>
          <h1 className="page-title">{event.title}</h1>
          <p className="doc-muted">{[recurrenceLabel(event), event.subject, event.location].filter(Boolean).join(' · ')}</p>
        </div>
        {canEdit && (
          <div className="doc-detail-header__actions">
            {next && event.tracks_completion && (
              <button type="button" className="btn--primary btn--sm" onClick={() => setCompleting(next)}>
                Označit jako provedeno
              </button>
            )}
            <a className="btn--secondary btn--sm" href={`#/event/${event.id}/edit`}>
              Upravit
            </a>
            <button type="button" className="btn--secondary btn--sm" onClick={() => setArchived(!event.archived)}>
              {event.archived ? 'Obnovit' : 'Archivovat'}
            </button>
            <button type="button" className="btn--ghost btn--sm doc-danger" onClick={handleDelete}>
              Smazat
            </button>
          </div>
        )}
      </header>

      {next && !event.archived && (
        <div className={`doc-deadline tone-${STATUS_COLORS[next.status] === 'slate' ? 'green' : STATUS_COLORS[next.status]}`}>
          <CalendarIcon />
          <div>
            <strong>
              {event.tracks_completion ? 'Další termín' : 'Nejbližší termín'} {formatDate(next.date)}
              {next.start_time ? ` v ${timeRange(next)}` : ''}
            </strong>
            <span> · {relativeDays(next.date)}</span>
            {next.date !== next.planned_date && <div className="doc-muted">Přesunuto z {formatDate(next.planned_date)}</div>}
          </div>
        </div>
      )}

      <div className="doc-detail-layout">
        <div className="doc-detail-main">
          {event.upcoming.length > 0 && (
            <section className="doc-card">
              <header className="doc-card__header">
                <h2>Nejbližší termíny</h2>
              </header>
              <div className="doc-card__body">
                <ul className="cal-list cal-list--compact">
                  {event.upcoming.map((item) => (
                    <li key={item.key} className={`cal-row cal-row--${item.status}`}>
                      <DateBlock value={item.date} />
                      <div className="cal-row__main">
                        <span className="cal-row__title">{formatDate(item.date)}</span>
                        <span className="cal-row__meta">
                          {timeRange(item) && <span>{timeRange(item)}</span>}
                          {item.date !== item.planned_date && <span>přesunuto z {formatDate(item.planned_date)}</span>}
                          <span>{relativeDays(item.date)}</span>
                        </span>
                      </div>
                      <div className="cal-row__side">
                        <StatusBadge status={item.status} />
                        {canEdit && moving === item.key && (
                          <MoveForm
                            item={item}
                            onCancel={() => setMoving(null)}
                            onSave={(value) => occurrence({ planned_date: item.planned_date, moved_to: value }).then(() => setMoving(null))}
                          />
                        )}
                        {canEdit && moving !== item.key && (
                          <div className="cal-row__actions">
                            {event.tracks_completion && (
                              <button type="button" className="btn--secondary btn--sm" onClick={() => setCompleting(item)}>
                                Provedeno
                              </button>
                            )}
                            <button type="button" className="btn--ghost btn--sm" onClick={() => setMoving(item.key)}>
                              Přesunout
                            </button>
                            {event.recurrence !== 'after_done' && (
                              <button
                                type="button"
                                className="btn--ghost btn--sm"
                                onClick={() => window.confirm(`Zrušit termín ${formatDate(item.date)}?`) && occurrence({ planned_date: item.planned_date, cancelled: true })}
                              >
                                Zrušit
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            </section>
          )}

          {(done.length > 0 || event.tracks_completion) && (
            <section className="doc-card">
              <header className="doc-card__header">
                <h2>
                  Historie provedení <span className="doc-muted">({done.length})</span>
                </h2>
              </header>
              <div className="doc-card__body">
                {done.length === 0 && <p className="doc-muted">Zatím nic. Po provedení klikněte na „Označit jako provedeno“ a nahrajte protokol.</p>}
                <ol className="cal-history">
                  {done.map((h) => (
                    <li key={h.id} className={h.result === 'defects' ? 'has-defects' : ''}>
                      <div className="cal-history__head">
                        <strong>{formatDate(h.done_date)}</strong>
                        {h.result && <span className={`badge badge--${h.result === 'defects' ? 'red' : 'green'}`}>{RESULT_LABELS[h.result]}</span>}
                        {h.done_by && <span className="doc-muted">{userName(h.done_by)}</span>}
                        {h.planned_date !== h.done_date && <span className="doc-muted">plánováno {formatDate(h.planned_date)}</span>}
                        {canEdit && (
                          <button
                            type="button"
                            className="btn--ghost btn--sm"
                            onClick={() => resetOccurrence(h.planned_date, 'Zrušit záznam o provedení? Připojené protokoly zůstanou v Dokumentech.')}
                          >
                            Vrátit
                          </button>
                        )}
                      </div>
                      {h.note && <p className="cal-history__note">{h.note}</p>}
                      <DocumentLinks links={h.documents} canEdit={canEdit} onRemove={removeLink} />
                    </li>
                  ))}
                </ol>
                {canEdit && changed.length > 0 && (
                  <div className="cal-changed">
                    <span className="doc-label">Zrušené a přesunuté termíny</span>
                    <ul>
                      {changed.map((h) => (
                        <li key={h.id}>
                          {formatDate(h.planned_date)} {h.cancelled ? 'zrušeno' : `→ ${formatDate(h.moved_to)}`}
                          <button type="button" className="btn--ghost btn--sm" onClick={() => resetOccurrence(h.planned_date, 'Vrátit termín na původní datum?')}>
                            Vrátit
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </section>
          )}

          {(canViewDocuments || event.documents.length > 0) && (
            <section className="doc-card">
              <header className="doc-card__header">
                <h2>
                  Dokumenty <span className="doc-muted">({event.documents.length})</span>
                </h2>
                <p>Smlouva, pozvánka, zápis… Protokoly k jednotlivým provedením jsou v historii.</p>
              </header>
              <div className="doc-card__body">
                <DocumentLinks links={event.documents} canEdit={canEdit} onRemove={removeLink} />
                {canEdit && canViewDocuments && <AttachDocument eventId={event.id} onAttached={setEvent} />}
              </div>
            </section>
          )}

          {event.description && (
            <section className="doc-card">
              <header className="doc-card__header">
                <h2>Popis</h2>
              </header>
              <div className="doc-card__body" style={{ whiteSpace: 'pre-line' }}>
                {event.description}
              </div>
            </section>
          )}
        </div>

        <aside className="doc-card doc-detail-side">
          <header className="doc-card__header">
            <h2>Údaje</h2>
          </header>
          <dl className="doc-card__body doc-facts">
            <Fact label="Začátek">
              {formatDate(event.start_date)}
              {event.start_time ? ` ${event.start_time.slice(0, 5)}` : ''}
            </Fact>
            <Fact label="Konec">
              {event.end_date || event.end_time
                ? `${event.end_date ? formatDate(event.end_date) : ''}${event.end_time ? ` ${event.end_time.slice(0, 5)}` : ''}`
                : ''}
            </Fact>
            <Fact label="Opakování">{recurrenceLabel(event)}</Fact>
            <Fact label="Opakovat do">{formatDate(event.recurrence_until)}</Fact>
            <Fact label="Předmět">{event.subject}</Fact>
            <Fact label="Místo">{event.location}</Fact>
            <Fact label="Vchod">{event.entrance?.description}</Fact>
            <Fact label="Dodavatel">
              {cp && (
                <>
                  {cp.name}
                  {cp.contact_person && <div className="doc-muted">{cp.contact_person}</div>}
                  {cp.phone && <div className="doc-muted">{cp.phone}</div>}
                  {cp.email && (
                    <div>
                      <a href={`mailto:${cp.email}`}>{cp.email}</a>
                    </div>
                  )}
                </>
              )}
            </Fact>
            <Fact label="Odpovídá">{userName(event.responsible_user)}</Fact>
            <Fact label="Hlídat provedení">{canEdit ? (event.tracks_completion ? 'Ano' : 'Ne') : ''}</Fact>
            <Fact label="Vložil">{event.created_by && `${userName(event.created_by)}, ${formatDate(event.created_date)}`}</Fact>
          </dl>
        </aside>
      </div>

      {completing && (
        <CompleteDialog
          item={completing}
          eventTitle={event.title}
          onClose={() => setCompleting(null)}
          onDone={(data) => {
            setCompleting(null)
            setEvent(data)
          }}
        />
      )}
    </section>
  )
}
