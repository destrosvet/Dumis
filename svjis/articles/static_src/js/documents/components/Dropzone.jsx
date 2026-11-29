import { useRef, useState } from 'react'
import { UploadIcon } from './Icons.jsx'

const ACCEPT = '.pdf,.doc,.docx,.xls,.xlsx,.odt,.ods,.txt,.csv,image/*'

export default function Dropzone({ onFiles, compact = false, disabled = false }) {
  const inputRef = useRef(null)
  const [over, setOver] = useState(false)
  const depth = useRef(0)

  function handleDrop(e) {
    e.preventDefault()
    depth.current = 0
    setOver(false)
    if (disabled) return
    const files = Array.from(e.dataTransfer.files || [])
    if (files.length) onFiles(files)
  }

  return (
    <div
      className={`doc-dropzone${over ? ' is-over' : ''}${compact ? ' is-compact' : ''}${disabled ? ' is-disabled' : ''}`}
      role="button"
      tabIndex={0}
      onClick={() => !disabled && inputRef.current?.click()}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && !disabled && inputRef.current?.click()}
      onDragEnter={(e) => {
        e.preventDefault()
        depth.current += 1
        setOver(true)
      }}
      onDragOver={(e) => e.preventDefault()}
      onDragLeave={() => {
        depth.current -= 1
        if (depth.current <= 0) setOver(false)
      }}
      onDrop={handleDrop}
    >
      <span className="doc-dropzone__icon">
        <UploadIcon width={compact ? 20 : 28} height={compact ? 20 : 28} />
      </span>
      <span className="doc-dropzone__text">
        <strong>{over ? 'Pusťte soubory sem' : 'Přetáhněte soubory sem'}</strong>
        <span> nebo klikněte pro výběr</span>
        {!compact && <small>PDF, Word, Excel, obrázky · více souborů najednou · max. 50 MB na soubor</small>}
      </span>
      <input
        ref={inputRef}
        type="file"
        multiple
        accept={ACCEPT}
        hidden
        onChange={(e) => {
          const files = Array.from(e.target.files || [])
          if (files.length) onFiles(files)
          e.target.value = ''
        }}
      />
    </div>
  )
}
