export { formatDate, relativeDays, userName } from '../documents/format.js'

export const STATUS_LABELS = {
  done: 'Provedeno',
  overdue: 'Po termínu',
  attention: 'Blíží se',
  planned: 'Naplánováno',
  past: 'Proběhlo',
}

export const STATUS_COLORS = {
  done: 'green',
  overdue: 'red',
  attention: 'amber',
  planned: 'slate',
  past: 'slate',
}

export const VISIBILITY_OPTIONS = [
  ['public', 'Veřejná', 'Vidí ji kdokoli, i bez přihlášení (např. odstávky).'],
  ['owners', 'Vlastníci', 'Vidí ji přihlášení vlastníci a nájemníci.'],
  ['board', 'Jen výbor', 'Interní termín, např. revize nebo výpovědní lhůta.'],
]

export const VISIBILITY_LABELS = Object.fromEntries(VISIBILITY_OPTIONS.map(([k, label]) => [k, label]))

export const FREQ_OPTIONS = [
  ['daily', 'dní', 'den'],
  ['weekly', 'týdnů', 'týden'],
  ['monthly', 'měsíců', 'měsíc'],
  ['yearly', 'let', 'rok'],
]

export const ROLE_LABELS = {
  protocol: 'Protokol',
  contract: 'Smlouva',
  invitation: 'Pozvánka',
  minutes: 'Zápis',
  other: 'Dokument',
}

export const RESULT_LABELS = {
  ok: 'Bez závad',
  defects: 'Zjištěny závady',
}

const UNIT_FORMS = {
  daily: ['den', 'dny', 'dní'],
  weekly: ['týden', 'týdny', 'týdnů'],
  monthly: ['měsíc', 'měsíce', 'měsíců'],
  yearly: ['rok', 'roky', 'let'],
}

function plural(n, forms) {
  if (n === 1) return forms[0]
  if (n >= 2 && n <= 4) return forms[1]
  return forms[2]
}

// "Každý rok", "Každé 2 roky", "Každých 5 let od posledního provedení"
export function recurrenceLabel(event) {
  if (!event || event.recurrence === 'none') return 'Jednorázová'
  const n = Number(event.recurrence_interval) || 1
  const unit = plural(n, UNIT_FORMS[event.recurrence_freq] || UNIT_FORMS.yearly)
  const text = n === 1 ? `Každý ${unit}` : n <= 4 ? `Každé ${n} ${unit}` : `Každých ${n} ${unit}`
  return event.recurrence === 'after_done' ? `${text} od posledního provedení` : text
}

export const MONTHS = ['leden', 'únor', 'březen', 'duben', 'květen', 'červen', 'červenec', 'srpen', 'září', 'říjen', 'listopad', 'prosinec']
export const WEEKDAYS_SHORT = ['po', 'út', 'st', 'čt', 'pá', 'so', 'ne']
const WEEKDAYS = ['neděle', 'pondělí', 'úterý', 'středa', 'čtvrtek', 'pátek', 'sobota']

export function parseISO(value) {
  const [y, m, d] = value.slice(0, 10).split('-').map(Number)
  return new Date(y, m - 1, d)
}

export function toISO(d) {
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function weekday(value) {
  return WEEKDAYS[parseISO(value).getDay()]
}

export function timeRange(item) {
  if (!item.start_time) return ''
  return item.end_time ? `${item.start_time}–${item.end_time}` : item.start_time
}

export function todayISO() {
  return toISO(new Date())
}
