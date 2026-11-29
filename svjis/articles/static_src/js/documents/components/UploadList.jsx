import { formatSize } from '../format.js'
import { FileIcon, XIcon } from './Icons.jsx'

// Staged / uploading files: editable description, remove button, progress bar.
export default function UploadList({ items, onChange, onRemove, busy }) {
  if (!items.length) return null
  return (
    <ul className="doc-upload-list">
      {items.map((item) => (
        <li key={item.id} className={`doc-upload-item is-${item.status}`}>
          <FileIcon name={item.file.name} />
          <div className="doc-upload-item__body">
            <div className="doc-upload-item__name" title={item.file.name}>
              {item.file.name}
              <span className="doc-muted"> · {formatSize(item.file.size)}</span>
            </div>
            {item.status === 'pending' && !busy ? (
              <input
                className="doc-input doc-input--sm"
                placeholder="Popis (nepovinné), např. Dodatek č. 2"
                maxLength={100}
                value={item.description}
                onChange={(e) => onChange(item.id, { description: e.target.value })}
              />
            ) : (
              item.description && <div className="doc-muted">{item.description}</div>
            )}
            {(item.status === 'uploading' || item.status === 'done') && (
              <div className="doc-progress">
                <div className="doc-progress__bar" style={{ width: `${item.progress}%` }} />
              </div>
            )}
            {item.status === 'error' && <div className="doc-error">{item.error}</div>}
          </div>
          <div className="doc-upload-item__state">
            {item.status === 'done' && <span className="doc-check">✓</span>}
            {item.status === 'uploading' && <span className="doc-muted">{item.progress} %</span>}
            {(item.status === 'pending' || item.status === 'error') && !busy && (
              <button type="button" className="doc-icon-btn" title="Odebrat" onClick={() => onRemove(item.id)}>
                <XIcon />
              </button>
            )}
          </div>
        </li>
      ))}
    </ul>
  )
}
