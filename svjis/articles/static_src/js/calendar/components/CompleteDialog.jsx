import { useState } from 'react'
import Dropzone from '../../documents/components/Dropzone.jsx'
import { XIcon } from '../../documents/components/Icons.jsx'
import { formatDate, todayISO } from '../format.js'

function getCookie(name) {
  const match = document.cookie.match(new RegExp('(^|; )' + name + '=([^;]*)'))
  return match ? decodeURIComponent(match[2]) : null
}

// Marks one occurrence as done. Uploaded files become a protocol in Documents, linked to this occurrence.
export default function CompleteDialog({ item, eventTitle, onClose, onDone }) {
  const [doneDate, setDoneDate] = useState(todayISO)
  const [result, setResult] = useState('ok')
  const [note, setNote] = useState('')
  const [files, setFiles] = useState([])
  const [busy, setBusy] = useState(false)
  const [errors, setErrors] = useState({})

  async function handleSubmit(e) {
    e.preventDefault()
    setBusy(true)
    setErrors({})
    const body = new FormData()
    body.append('planned_date', item.planned_date)
    body.append('done_date', doneDate)
    body.append('result', result)
    body.append('note', note)
    files.forEach((f) => body.append('files', f))
    try {
      const response = await fetch(`/api/v1/calendar/events/${item.event_id}/complete/`, {
        method: 'POST',
        body,
        credentials: 'same-origin',
        headers: { 'X-CSRFToken': getCookie('csrftoken') },
      })
      const data = await response.json().catch(() => null)
      if (!response.ok) {
        setErrors(data || { non_field_errors: ['Uložení se nezdařilo.'] })
        return
      }
      onDone(data)
    } finally {
      setBusy(false)
    }
  }

  const errorText = (v) => (Array.isArray(v) ? v.join(' ') : v)

  return (
    <div className="doc-modal" role="dialog" aria-modal="true" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <form className="cal-dialog" onSubmit={handleSubmit}>
        <header className="doc-modal__header">
          <strong>Označit jako provedeno</strong>
          <button type="button" className="doc-icon-btn" onClick={onClose} title="Zavřít">
            <XIcon />
          </button>
        </header>
        <div className="doc-card__body">
          <p className="doc-muted" style={{ marginTop: 0 }}>
            {eventTitle || item.title} · plánováno na {formatDate(item.planned_date)}
          </p>
          {errors.non_field_errors && <p className="alert alert-warning">{errorText(errors.non_field_errors)}</p>}
          {errors.detail && <p className="alert alert-warning">{errorText(errors.detail)}</p>}
          <div className="doc-grid">
            <div className="doc-field">
              <label className="doc-label" htmlFor="cal-done-date">
                Provedeno dne
              </label>
              <input id="cal-done-date" type="date" required className="doc-input" value={doneDate} onChange={(e) => setDoneDate(e.target.value)} />
              {errors.done_date && <p className="doc-error">{errorText(errors.done_date)}</p>}
            </div>
            <div className="doc-field">
              <span className="doc-label">Výsledek</span>
              <div className="cal-segmented" role="radiogroup">
                {[
                  ['ok', 'Bez závad'],
                  ['defects', 'Zjištěny závady'],
                ].map(([value, label]) => (
                  <button
                    type="button"
                    key={value}
                    role="radio"
                    aria-checked={result === value}
                    className={result === value ? 'is-selected' : ''}
                    onClick={() => setResult(value)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <div className="doc-field">
            <label className="doc-label" htmlFor="cal-done-note">
              Poznámka
            </label>
            <textarea
              id="cal-done-note"
              className="doc-input"
              rows={2}
              placeholder={result === 'defects' ? 'Jaké závady a co je potřeba udělat' : ''}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
          <div className="doc-field">
            <span className="doc-label">Protokol</span>
            <Dropzone onFiles={(list) => setFiles((current) => [...current, ...list])} compact disabled={busy} />
            {files.length > 0 && (
              <ul className="cal-file-chips">
                {files.map((f, index) => (
                  <li key={`${f.name}-${index}`} className="doc-tag">
                    {f.name}
                    <button type="button" title="Odebrat" onClick={() => setFiles((current) => current.filter((_, i) => i !== index))}>
                      <XIcon width={12} height={12} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <p className="doc-hint">Soubory se uloží jako nový dokument do Dokumentů a připojí se k tomuto provedení.</p>
            {errors.files && <p className="doc-error">{errorText(errors.files)}</p>}
          </div>
          {item.recurring && item.tracks_completion && (
            <div className="doc-callout">Další termín se dopočítá automaticky.</div>
          )}
        </div>
        <footer className="cal-dialog__footer">
          <button type="button" className="btn--secondary" onClick={onClose}>
            Zrušit
          </button>
          <button type="submit" className="btn--primary" disabled={busy}>
            {busy ? 'Ukládám…' : 'Uložit'}
          </button>
        </footer>
      </form>
    </div>
  )
}
