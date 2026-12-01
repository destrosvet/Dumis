import { STATUS_COLORS, STATUS_LABELS, VISIBILITY_LABELS } from '../format.js'

export function StatusBadge({ status }) {
  if (!status) return null
  return <span className={`badge badge--${STATUS_COLORS[status] || 'slate'}`}>{STATUS_LABELS[status] || status}</span>
}

export function CategoryBadge({ category }) {
  if (!category) return null
  return <span className={`badge badge--${category.color || 'slate'}`}>{category.name}</span>
}

export function VisibilityBadge({ visibility }) {
  if (!visibility) return null
  return (
    <span className={`cal-visibility cal-visibility--${visibility}`} title="Pro koho je událost viditelná">
      {VISIBILITY_LABELS[visibility]}
    </span>
  )
}
