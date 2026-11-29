import { useEffect, useState } from 'react'
import { apiFetch } from '../../api.js'
import { navigate } from '../router.js'
import { actionLabel, formatAmount, formatDate, formatSize, userName } from '../format.js'
import { CategoryBadge, StatusBadge, TagBadges } from './Badges.jsx'

function Row({ label, children }) {
  if (children === null || children === undefined || children === '' || children === false) return null
  return (
    <tr>
      <th>{label}</th>
      <td>{children}</td>
    </tr>
  )
}

function FileUpload({ documentId, onUploaded }) {
  const [file, setFile] = useState(null)
  const [description, setDescription] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  function handleSubmit(e) {
    e.preventDefault()
    if (!file) return
    const body = new FormData()
    body.append('file', file)
    body.append('description', description)
    setBusy(true)
    setError(null)
    apiFetch(`documents/${documentId}/files/`, { method: 'POST', body })
      .then(() => {
        setFile(null)
        setDescription('')
        e.target.reset()
        onUploaded()
      })
      .catch((err) => setError(err.data?.file?.[0] || 'Nahrání souboru se nezdařilo.'))
      .finally(() => setBusy(false))
  }

  return (
    <form onSubmit={handleSubmit} style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginTop: '0.75rem' }}>
      <input type="file" className="common-input" style={{ flex: '1 1 14rem' }} onChange={(e) => setFile(e.target.files[0] || null)} />
      <input
        type="text"
        className="common-input"
        style={{ flex: '1 1 12rem' }}
        placeholder="Popis (např. Dodatek č. 2)"
        maxLength={100}
        value={description}
        onChange={(e) => setDescription(e.target.value)}
      />
      <button type="submit" className="btn--primary" disabled={!file || busy}>
        {busy ? 'Nahrávám…' : 'Nahrát'}
      </button>
      {error && <p className="form-error" style={{ width: '100%' }}>{error}</p>}
    </form>
  )
}

export default function DocumentDetail({ documentId, canEdit }) {
  const [doc, setDoc] = useState(null)
  const [error, setError] = useState(null)

  function load() {
    apiFetch(`documents/${documentId}/`)
      .then(setDoc)
      .catch((err) => setError(err))
  }

  useEffect(load, [documentId])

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

  return (
    <section className="main-content">
      <p>
        <a href="#/" onClick={(e) => { if (window.history.length > 1) { e.preventDefault(); window.history.back() } }}>
          ← Zpět na seznam
        </a>
      </p>
      <h1 className="page-title">{doc.title}</h1>
      <p>
        <CategoryBadge category={doc.category} /> <StatusBadge status={doc.status} /> <TagBadges tags={doc.tags} />
      </p>

      {canEdit && (
        <div className="detail-actions">
          <a className="btn--primary btn--sm" href={`#/doc/${doc.id}/edit`}>
            Upravit
          </a>
          {doc.archived ? (
            <button type="button" className="btn--secondary btn--sm" onClick={() => setArchived(false)}>
              Obnovit z archivu
            </button>
          ) : (
            <button type="button" className="btn--secondary btn--sm" onClick={() => setArchived(true)}>
              Archivovat
            </button>
          )}
          <button type="button" className="btn--danger btn--sm" onClick={handleDelete}>
            Smazat
          </button>
        </div>
      )}

      <div className="edit-layout">
        <div className="edit-main">
          {doc.description && <p style={{ whiteSpace: 'pre-line' }}>{doc.description}</p>}

          <h2 className="comment-title">Soubory</h2>
          {doc.files.length === 0 && <p>Zatím žádné soubory.</p>}
          {doc.files.length > 0 && (
            <div className="table-wrapper">
              <table className="list full-width">
                <thead>
                  <tr>
                    <th>Soubor</th>
                    <th className="hide-on-mobile">Velikost</th>
                    <th className="hide-on-mobile">Nahráno</th>
                    {canEdit && <th>&nbsp;</th>}
                  </tr>
                </thead>
                <tbody>
                  {doc.files.map((f) => (
                    <tr key={f.id}>
                      <td>
                        <a href={f.download_url} target="_blank" rel="noopener">
                          {f.description || f.basename}
                        </a>
                        {f.description && <div className="form-hint">{f.basename}</div>}
                      </td>
                      <td className="hide-on-mobile">{formatSize(f.size)}</td>
                      <td className="hide-on-mobile">
                        {formatDate(f.uploaded_date)}
                        {f.uploaded_by && <div className="form-hint">{userName(f.uploaded_by)}</div>}
                      </td>
                      {canEdit && (
                        <td>
                          <a href={`${f.download_url}?download=1`}>Stáhnout</a>{' '}
                          <button type="button" className="btn--ghost btn--sm" onClick={() => handleDeleteFile(f)}>
                            Smazat
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {canEdit && <FileUpload documentId={doc.id} onUploaded={load} />}
        </div>

        <div className="edit-sidebar">
          <div className="card">
            <div className="card__header card__header--light">Údaje</div>
            <div className="card__body">
              <table className="detail no-border sidebar-fields">
                <tbody>
                  <Row label="Číslo">{doc.reference_number}</Row>
                  <Row label="Protistrana">
                    {cp && (
                      <>
                        <a href={`#/?counterparty=${cp.id}`}>{cp.name}</a>
                        {cp.registration_no && <div className="form-hint">IČO {cp.registration_no}</div>}
                        {cp.contact_person && <div className="form-hint">{cp.contact_person}</div>}
                        {cp.phone && <div className="form-hint">{cp.phone}</div>}
                        {cp.email && (
                          <div className="form-hint">
                            <a href={`mailto:${cp.email}`}>{cp.email}</a>
                          </div>
                        )}
                      </>
                    )}
                  </Row>
                  <Row label={actionLabel(doc.category)}>{doc.action_date && <strong>{formatDate(doc.action_date)}</strong>}</Row>
                  <Row label="Vystaveno">{formatDate(doc.issued_date)}</Row>
                  <Row label="Platnost od">{formatDate(doc.valid_from)}</Row>
                  <Row label="Platnost do">
                    {doc.valid_to ? formatDate(doc.valid_to) : doc.category.tracking === 'validity' && 'doba neurčitá'}
                  </Row>
                  <Row label="Výpovědní lhůta">{doc.notice_period_days ? `${doc.notice_period_days} dní` : ''}</Row>
                  <Row label="Prolongace">{doc.auto_renewal && 'automatická'}</Row>
                  <Row label="Poslední revize">{formatDate(doc.last_review_date)}</Row>
                  <Row label="Interval revize">{doc.review_interval_months ? `${doc.review_interval_months} měs.` : ''}</Row>
                  <Row label="Částka / rok">{formatAmount(doc.annual_amount)}</Row>
                  <Row label="Odpovídá">{userName(doc.responsible_user)}</Row>
                  <Row label="Nahrazuje">
                    {doc.supersedes && <a href={`#/doc/${doc.supersedes.id}`}>{doc.supersedes.title}</a>}
                  </Row>
                  <Row label="Nahrazeno">
                    {doc.superseded_by.length > 0 &&
                      doc.superseded_by.map((s) => (
                        <div key={s.id}>
                          <a href={`#/doc/${s.id}`}>{s.title}</a>
                        </div>
                      ))}
                  </Row>
                  <Row label="Vložil">
                    {doc.created_by && `${userName(doc.created_by)}, ${formatDate(doc.created_date)}`}
                  </Row>
                  <Row label="Změněno">{formatDate(doc.updated_date)}</Row>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
