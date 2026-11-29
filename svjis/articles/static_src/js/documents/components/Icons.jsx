const base = { width: 20, height: 20, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' }

export function UploadIcon(props) {
  return (
    <svg {...base} {...props}>
      <path d="M12 16V4M7 9l5-5 5 5" />
      <path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" />
    </svg>
  )
}

export function FileIcon({ name = '', ...props }) {
  const ext = (name.split('.').pop() || '').toLowerCase()
  const label = ext.length <= 4 ? ext.toUpperCase() : 'FILE'
  const color = ext === 'pdf' ? '#dc2626' : ['jpg', 'jpeg', 'png', 'gif', 'webp'].includes(ext) ? '#0d9488' : ['xls', 'xlsx', 'csv'].includes(ext) ? '#16a34a' : ['doc', 'docx'].includes(ext) ? '#2563eb' : '#64748b'
  return (
    <svg width="34" height="40" viewBox="0 0 34 40" {...props} aria-hidden="true">
      <path d="M4 1h18l11 11v24a3 3 0 0 1-3 3H4a3 3 0 0 1-3-3V4a3 3 0 0 1 3-3z" fill="#fff" stroke="#cbd5e1" />
      <path d="M22 1v8a3 3 0 0 0 3 3h8" fill="none" stroke="#cbd5e1" />
      <rect x="0" y="22" width={Math.max(20, label.length * 7 + 6)} height="12" rx="2" fill={color} />
      <text x="3" y="31" fontSize="8.5" fontWeight="700" fill="#fff" fontFamily="Inter, sans-serif">
        {label}
      </text>
    </svg>
  )
}

export function XIcon(props) {
  return (
    <svg {...base} width={16} height={16} {...props}>
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  )
}

export function EyeIcon(props) {
  return (
    <svg {...base} width={16} height={16} {...props}>
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  )
}

export function DownloadIcon(props) {
  return (
    <svg {...base} width={16} height={16} {...props}>
      <path d="M12 4v12M7 11l5 5 5-5M4 20h16" />
    </svg>
  )
}

export function TrashIcon(props) {
  return (
    <svg {...base} width={16} height={16} {...props}>
      <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" />
    </svg>
  )
}

export function CalendarIcon(props) {
  return (
    <svg {...base} width={18} height={18} {...props}>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M3 10h18M8 3v4M16 3v4" />
    </svg>
  )
}
