import { STATUS_COLORS, STATUS_LABELS } from '../format.js'

export function StatusBadge({ status }) {
  if (!status) return null
  return <span className={`badge badge--${STATUS_COLORS[status] || 'slate'}`}>{STATUS_LABELS[status] || status}</span>
}

export function CategoryBadge({ category }) {
  if (!category) return null
  return <span className={`badge badge--${category.color || 'slate'}`}>{category.name}</span>
}

export function TagBadges({ tags }) {
  if (!tags || tags.length === 0) return null
  return (
    <>
      {tags.map((t) => (
        <span key={t.id} className={`badge badge--${t.color || 'slate'}`} style={{ marginRight: '0.25rem' }}>
          {t.name}
        </span>
      ))}
    </>
  )
}
