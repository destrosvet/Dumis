import { useEffect, useState } from 'react'
import { apiFetch } from '../../api.js'
import { navigate } from '../router.js'
import { actionLabel, formatAmount, formatDate, formatSize, relativeDays, STATUS_COLORS, userName } from '../format.js'
import { toQueueItems, uploadQueue } from '../upload.js'
import { CategoryBadge, StatusBadge, TagBadges } from './Badges.jsx'
import Dropzone from './Dropzone.jsx'
import UploadList from './UploadList.jsx'
import FilePreview, { isPreviewable } from './FilePreview.jsx'
import { CalendarIcon, DownloadIcon, EyeIcon, FileIcon, TrashIcon } from './Icons.jsx'

function Fact({ label, children }) {
  if (children === null || children === undefined || children === '' || children === false) return null
  return (
    <div className="doc-fact">
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  )
}

export default function DocumentDetail({ documentId, canEdit }) {
  const [doc, setDoc] = useState(null)
  const [error, setError] = useState(null)
  const [queue, setQueue] = useState([])
  const [uploading, setUploading] = useState(false)
  const [preview, setPreview] = useState(null)

  function load() {
    return apiFetch(`documents/${documentId}/`)
      .then(setDoc)
      .catch((err) => setError(err))
  }

  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [documentId])

  async function handleFiles(files) {
    const items = toQueueItems(files)
    setQueue((current) => [...current.filter((i) => i.status !== 'done'), ...items])
    setUploading(true)
    await uploadQueue(documentId, items, setQueue)
    setUploading(false)
    await load()
    // Successful uploads now show in the file list; keep only failures in the queue.
    setQueue((current) => current.filter((i) => i.status !== 'done'))
  }

  function setArchived(archived) {
    apiFetch(`documents/${documentId}/`, { method: 'PATCH', body: JSON.stringify({ archived }) }).then(setDoc)
  }

  function handleDelete() {
    if (!window.confirm('Opravdu dokument trvale smazat i se všemi soubory? Pro běžné vyřazení použijte Archivovat.')) return
    apiFetch(`documents/${documentId}/`, { method: 'DELETE' }).then(() => navigate('/'))
  }

  function handleDeleteFile(file) {
    if (!window.confirm(`Smazat soubor ${file.basename}?`)) return
    apiFetch(`documents/${documentId}/files/${file.id}/`, { method: 'DELETE' }).then(load)
  }

  if (error) {
    return (
      <section className="main-content">
        <p className="alert alert-warning">{error.status === 404 ? 'Dokument neexistuje.' : 'Dokument se nepodařilo načíst.'}</p>
        <a href="#/">Zpět na seznam</a>
      </section>
    )
  }
  if (!doc) {
    return (
      <section className="main-content">
        <p>Načítání…</p>
      </section>
    )
  }

  const cp = doc.counterparty
  const label = actionLabel(doc.category)

  return (
    <section className="main-content doc-app">
      <p className="doc-back">
        <a
          href="#/"
          onClick={(e) => {
            if (window.history.length > 1) {
              e.preventDefault()
              window.history.back()
            }
          }}
        >
          ← Zpět na seznam
        </a>
      </p>

      <header className="doc-detail-header">
        <div>
          <div className="doc-detail-header__badges">
            <CategoryBadge category={doc.category} /> <StatusBadge status={doc.status} />
          </div>
          <h1 className="page-title">{doc.title}</h1>
          <p className="doc-muted">
            {[cp && cp.name, doc.reference_number && `č. ${doc.reference_number}`].filter(Boolean).join(' · ')}
          </p>
          <TagBadges tags={doc.tags} />
        </div>
        {canEdit && (
          <div className="doc-detail-header__actions">
            <a className="btn--primary btn--sm" href={`#/doc/${doc.id}/edit`}>
              Upravit
            </a>
            <button type="button" className="btn--secondary btn--sm" onClick={() => setArchived(!doc.archived)}>
              {doc.archived ? 'Obnovit z archivu' : 'Archivovat'}
            </button>
            <button type="button" className="btn--ghost btn--sm doc-danger" onClick={handleDelete}>
              Smazat
            </button>
          </div>
        )}
      </header>

      {doc.action_date && !doc.archived && (
        <div className={`doc-deadline tone-${STATUS_COLORS[doc.status]}`}>
          <CalendarIcon />
          <div>
            <strong>
              {label} {formatDate(doc.action_date)}
            </strong>
            <span> · {relativeDays(doc.action_date)}</span>
            {doc.auto_renewal && <div className="doc-muted">Smlouva se automaticky prodlužuje, pokud ji nevypovíte.</div>}
          </div>
        </div>
      )}

      <div className="doc-detail-layout">
        <div className="doc-detail-main">
          <section className="doc-card">
            <header className="doc-card__header">
              <h2>
                Soubory <span className="doc-muted">({doc.files.length})</span>
              </h2>
            </header>
            <div className="doc-card__body">
              {doc.files.length === 0 && !canEdit && <p className="doc-muted">Zatím žádné soubory.</p>}
              {doc.files.length > 0 && (
                <ul className="doc-file-list">
                  {doc.files.map((f) => {
                    const previewable = isPreviewable(f.basename)
                    return (
                      <li key={f.id} className="doc-file">
                        <button
                          type="button"
                          className="doc-file__main"
                          onClick={() => (previewable ? setPreview(f) : (window.location.href = `${f.download_url}?download=1`))}
                          title={previewable ? 'Zobrazit náhled' : 'Stáhnout'}
                        >
                          <FileIcon name={f.basename} />
                          <span className="doc-file__text">
                            <span className="doc-file__name">{f.description || f.basename}</span>
                            <span className="doc-muted">
                              {f.description ? `${f.basename} · ` : ''}
                              {formatSize(f.size)} · {formatDate(f.uploaded_date)}
                              {f.uploaded_by ? ` · ${userName(f.uploaded_by)}` : ''}
                            </span>
                          </span>
                        </button>
                        <div className="doc-file__actions">
                          {previewable && (
                            <button type="button" className="doc-icon-btn" title="Náhled" onClick={() => setPreview(f)}>
                              <EyeIcon />
                            </button>
                          )}
                          <a className="doc-icon-btn" title="Stáhnout" href={`${f.download_url}?download=1`}>
                            <DownloadIcon />
                          </a>
                          {canEdit && (
                            <button type="button" className="doc-icon-btn doc-danger" title="Smazat" onClick={() => handleDeleteFile(f)}>
                              <TrashIcon />
                            </button>
                          )}
                        </div>
                      </li>
                    )
                  })}
                </ul>
              )}
              {canEdit && (
                <>
                  <Dropzone onFiles={handleFiles} compact={doc.files.length > 0} disabled={uploading} />
                  <UploadList items={queue} busy={uploading} onChange={() => {}} onRemove={(id) => setQueue((q) => q.filter((i) => i.id !== id))} />
                </>
              )}
            </div>
          </section>

          {doc.description && (
            <section className="doc-card">
              <header className="doc-card__header">
                <h2>Poznámka</h2>
              </header>
              <div className="doc-card__body" style={{ whiteSpace: 'pre-line' }}>
                {doc.description}
              </div>
            </section>
          )}
        </div>

        <aside className="doc-card doc-detail-side">
          <header className="doc-card__header">
            <h2>Údaje</h2>
          </header>
          <dl className="doc-card__body doc-facts">
            <Fact label="Protistrana">
              {cp && (
                <>
                  <a href={`#/?counterparty=${cp.id}`}>{cp.name}</a>
                  {cp.registration_no && <div className="doc-muted">IČO {cp.registration_no}</div>}
                  {cp.contact_person && <div className="doc-muted">{cp.contact_person}</div>}
                  {cp.phone && <div className="doc-muted">{cp.phone}</div>}
                  {cp.email && (
                    <div>
                      <a href={`mailto:${cp.email}`}>{cp.email}</a>
                    </div>
                  )}
                </>
              )}
            </Fact>
            <Fact label="Číslo">{doc.reference_number}</Fact>
            <Fact label="Vystaveno">{formatDate(doc.issued_date)}</Fact>
            <Fact label="Platnost">
              {(doc.valid_from || doc.valid_to) &&
                `${doc.valid_from ? formatDate(doc.valid_from) : '…'} – ${doc.valid_to ? formatDate(doc.valid_to) : 'neurčito'}`}
            </Fact>
            <Fact label="Výpovědní lhůta">{doc.notice_period_days ? `${doc.notice_period_days} dní` : ''}</Fact>
            <Fact label="Poslední revize">{formatDate(doc.last_review_date)}</Fact>
            <Fact label="Interval revize">{doc.review_interval_months ? `${doc.review_interval_months} měsíců` : ''}</Fact>
            <Fact label="Částka za rok">{formatAmount(doc.annual_amount)}</Fact>
            <Fact label="Odpovídá">{userName(doc.responsible_user)}</Fact>
            <Fact label="Nahrazuje">{doc.supersedes && <a href={`#/doc/${doc.supersedes.id}`}>{doc.supersedes.title}</a>}</Fact>
            <Fact label="Nahrazeno">
              {doc.superseded_by.length > 0 &&
                doc.superseded_by.map((s) => (
                  <div key={s.id}>
                    <a href={`#/doc/${s.id}`}>{s.title}</a>
                  </div>
                ))}
            </Fact>
            <Fact label="Vložil">{doc.created_by && `${userName(doc.created_by)}, ${formatDate(doc.created_date)}`}</Fact>
            <Fact label="Změněno">{formatDate(doc.updated_date)}</Fact>
          </dl>
        </aside>
      </div>

      {preview && <FilePreview file={preview} onClose={() => setPreview(null)} />}
    </section>
  )
}
