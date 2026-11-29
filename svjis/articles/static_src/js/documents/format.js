export const STATUS_LABELS = {
  valid: 'Platný',
  attention: 'Vyžaduje pozornost',
  overdue: 'Po termínu',
  archived: 'Archiv',
}

export const STATUS_COLORS = {
  valid: 'green',
  attention: 'amber',
  overdue: 'red',
  archived: 'slate',
}

export function formatDate(value) {
  if (!value) return ''
  const [y, m, d] = value.slice(0, 10).split('-')
  return `${Number(d)}. ${Number(m)}. ${y}`
}

export function formatSize(bytes) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} kB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

export function formatAmount(value) {
  if (value === null || value === undefined || value === '') return ''
  return `${Number(value).toLocaleString('cs-CZ')} Kč`
}

export function userName(user) {
  return user ? `${user.first_name} ${user.last_name}`.trim() : ''
}

// The date the board has to act by, worded for the document's category.
export function actionLabel(category) {
  if (!category) return ''
  if (category.tracking === 'validity') return 'Vypovědět do'
  if (category.tracking === 'review') return 'Další revize'
  return ''
}
