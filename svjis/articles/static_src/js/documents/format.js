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

function parseISO(value) {
  const [y, m, d] = value.slice(0, 10).split('-').map(Number)
  return new Date(y, m - 1, d)
}

// "za 21 dní", "dnes", "před 3 dny"
export function relativeDays(value) {
  if (!value) return ''
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const days = Math.round((parseISO(value) - today) / 86400000)
  const word = (n) => (n === 1 ? 'den' : n >= 2 && n <= 4 ? 'dny' : 'dní')
  if (days === 0) return 'dnes'
  if (days > 0) return `za ${days} ${word(days)}`
  return `před ${-days} ${word(-days) === 'den' ? 'dnem' : 'dny'}`
}

export function addDaysISO(value, days) {
  const d = parseISO(value)
  d.setDate(d.getDate() + days)
  return toISO(d)
}

export function addMonthsISO(value, months) {
  const d = parseISO(value)
  const day = d.getDate()
  d.setDate(1)
  d.setMonth(d.getMonth() + months)
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()
  d.setDate(Math.min(day, last))
  return toISO(d)
}

function toISO(d) {
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export const TRACKING_HINTS = {
  validity: 'Hlídá výpověď',
  review: 'Hlídá revize',
  none: 'Archivní',
}
