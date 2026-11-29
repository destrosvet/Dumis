import { useEffect } from 'react'
import { DownloadIcon, XIcon } from './Icons.jsx'

const IMAGE_EXT = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg']

export function isPreviewable(name) {
  const ext = (name.split('.').pop() || '').toLowerCase()
  return ext === 'pdf' || IMAGE_EXT.includes(ext)
}

// Full-screen viewer for PDFs (browser's built-in viewer) and images.
export default function FilePreview({ file, onClose }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
    }
  }, [onClose])

  const ext = (file.basename.split('.').pop() || '').toLowerCase()
  return (
    <div className="doc-modal" role="dialog" aria-modal="true" onClick={onClose}>
      <div className="doc-modal__panel" onClick={(e) => e.stopPropagation()}>
        <header className="doc-modal__header">
          <strong title={file.basename}>{file.description || file.basename}</strong>
          <div className="doc-modal__actions">
            <a className="doc-icon-btn" href={`${file.download_url}?download=1`} title="Stáhnout">
              <DownloadIcon />
            </a>
            <button type="button" className="doc-icon-btn" onClick={onClose} title="Zavřít (Esc)">
              <XIcon />
            </button>
          </div>
        </header>
        <div className="doc-modal__body">
          {IMAGE_EXT.includes(ext) ? (
            <img src={file.download_url} alt={file.basename} />
          ) : (
            <iframe src={file.download_url} title={file.basename} />
          )}
        </div>
      </div>
    </div>
  )
}
