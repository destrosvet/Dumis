import { useEffect, useRef, useState } from 'react'
import { formatSize } from '../format.js'

function FileIcon({ name }) {
  const ext = (name.split('.').pop() || '').toLowerCase()
  const isPdf = ext === 'pdf'
  return (
    <span className={`doc-fileicon ${isPdf ? 'doc-fileicon--pdf' : ''}`} aria-hidden="true">
      {isPdf ? 'PDF' : ext.slice(0, 4).toUpperCase() || 'FILE'}
    </span>
  )
}

function UploadIcon() {
  return (
    <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
      <path d="M12 16V4m0 0-4.5 4.5M12 4l4.5 4.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

const STATUS_TEXT = { pending: 'Připraveno', uploading: 'Nahrávám…', done: 'Nahráno', error: 'Chyba' }

// Drag & drop area with a list of queued files. The parent owns the items (see makeUploadItem in upload.js).
export default function FileDropzone({ items, onAdd, onChange, onRemove, disabled, title, hint, showDescription = true }) {
  const inputRef = useRef(null)
  const [dragging, setDragging] = useState(false)
  const depth = useRef(0)

  // A file dropped next to the zone would otherwise make the browser navigate away and lose the form.
  useEffect(() => {
    const prevent = (e) => {
      if (e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files')) e.preventDefault()
    }
    window.addEventListener('dragover', prevent)
    window.addEventListener('drop', prevent)
    return () => {
      window.removeEventListener('dragover', prevent)
      window.removeEventListener('drop', prevent)
    }
  }, [])

  function addFiles(fileList) {
    const files = Array.from(fileList || [])
    if (files.length > 0 && !disabled) onAdd(files)
  }

  function handleDragEnter(e) {
    e.preventDefault()
    depth.current += 1
    if (!disabled) setDragging(true)
  }

  function handleDragLeave(e) {
    e.preventDefault()
    depth.current -= 1
    if (depth.current <= 0) {
      depth.current = 0
      setDragging(false)
    }
  }

  function handleDrop(e) {
    e.preventDefault()
    depth.current = 0
    setDragging(false)
    addFiles(e.dataTransfer.files)
  }

  function openPicker() {
    if (!disabled) inputRef.current?.click()
  }

  return (
    <div>
      <div
        className={`doc-dropzone ${dragging ? 'is-dragging' : ''} ${disabled ? 'is-disabled' : ''}`}
        role="button"
        tabIndex={disabled ? -1 : 0}
        onClick={openPicker}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            openPicker()
          }
        }}
        onDragEnter={handleDragEnter}
        onDragOver={(e) => e.preventDefault()}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        <UploadIcon />
        <div className="doc-dropzone__title">{dragging ? 'Pusťte soubory sem' : title || 'Přetáhněte soubory sem'}</div>
        <div className="doc-dropzone__hint">
          nebo <span className="doc-dropzone__link">vyberte z počítače</span>
          {hint ? ` · ${hint}` : ' · PDF, obrázky, dokumenty · můžete vybrat více souborů'}
        </div>
        <input
          ref={inputRef}
          type="file"
          multiple
          hidden
          onChange={(e) => {
            addFiles(e.target.files)
            e.target.value = ''
          }}
        />
      </div>

      {items.length > 0 && (
        <ul className="doc-filelist">
          {items.map((item) => (
            <li key={item.key} className={`doc-filelist__item is-${item.status}`}>
              <FileIcon name={item.file.name} />
              <div className="doc-filelist__main">
                <div className="doc-filelist__name" title={item.file.name}>
                  {item.file.name}
                </div>
                <div className="doc-filelist__meta">
                  {formatSize(item.file.size)} · <span className="doc-filelist__status">{item.error || STATUS_TEXT[item.status]}</span>
                </div>
                {item.status === 'uploading' && (
                  <div className="doc-progress" aria-label={`Nahráno ${item.progress} %`}>
                    <div className="doc-progress__bar" style={{ width: `${item.progress}%` }} />
                  </div>
                )}
              </div>
              {showDescription && (
                <input
                  type="text"
                  className="form-input doc-filelist__desc"
                  placeholder="Popis (např. Dodatek č. 2)"
                  maxLength={100}
                  value={item.description}
                  disabled={item.status === 'uploading' || item.status === 'done'}
                  onChange={(e) => onChange(item.key, { description: e.target.value })}
                />
              )}
              <button
                type="button"
                className="doc-filelist__remove"
                title="Odebrat"
                aria-label={`Odebrat ${item.file.name}`}
                disabled={item.status === 'uploading'}
                onClick={() => onRemove(item.key)}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
