import { navigate } from '../../documents/router.js'
import { MONTHS, parseISO, relativeDays, timeRange, userName, weekday } from '../format.js'
import { CategoryBadge, StatusBadge, VisibilityBadge } from './Badges.jsx'

const SOURCE_LABELS = { document: 'Dokument', project: 'Projekt' }

export function DateBlock({ value }) {
  const d = parseISO(value)
  return (
    <div className="cal-date">
      <span className="cal-date__day">{d.getDate()}</span>
      <span className="cal-date__month">{MONTHS[d.getMonth()].slice(0, 3)}</span>
      <span className="cal-date__weekday">{weekday(value).slice(0, 2)}</span>
    </div>
  )
}

function open(item) {
  if (item.url.startsWith('#')) navigate(item.url.slice(1))
  else window.location.href = item.url
}

export default function AgendaRow({ item, canEdit, onComplete }) {
  const meta = [
    timeRange(item),
    item.location,
    item.subject,
    item.responsible && canEdit ? userName(item.responsible) : '',
  ].filter(Boolean)
  const canComplete = canEdit && item.source === 'event' && item.tracks_completion && item.status !== 'done'
  const detail = item.source === 'document' ? (item.kind === 'notice' ? 'Poslední den pro výpověď' : 'Termín revize') : ''

  return (
    <li className={`cal-row cal-row--${item.status}`}>
      <DateBlock value={item.date} />
      <button type="button" className="cal-row__main" onClick={() => open(item)}>
        <span className="cal-row__title">
          {item.title}
          {SOURCE_LABELS[item.source] && <span className="cal-source">{SOURCE_LABELS[item.source]}</span>}
        </span>
        <span className="cal-row__meta">
          <CategoryBadge category={item.category} />
          {detail && <span>{detail}</span>}
          {meta.map((m) => (
            <span key={m}>{m}</span>
          ))}
          {item.recurring && <span title="Opakuje se">↻</span>}
        </span>
      </button>
      <div className="cal-row__side">
        <StatusBadge status={item.status} />
        {item.status !== 'done' && item.status !== 'past' && <small className="doc-muted">{relativeDays(item.date)}</small>}
        {canEdit && item.source === 'event' && <VisibilityBadge visibility={item.visibility} />}
        {canComplete && (
          <button type="button" className="btn--secondary btn--sm" onClick={() => onComplete(item)}>
            Provedeno
          </button>
        )}
      </div>
    </li>
  )
}
