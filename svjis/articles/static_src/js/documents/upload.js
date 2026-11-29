function getCookie(name) {
  const match = document.cookie.match(new RegExp('(^|; )' + name + '=([^;]*)'))
  return match ? decodeURIComponent(match[2]) : null
}

// Uploads one file to a document. Uses XHR instead of fetch because fetch cannot report upload progress.
export function uploadDocumentFile(documentId, file, description, onProgress) {
  return new Promise((resolve, reject) => {
    const body = new FormData()
    body.append('file', file)
    body.append('description', description || '')

    const xhr = new XMLHttpRequest()
    xhr.open('POST', `/api/v1/documents/${documentId}/files/`)
    xhr.setRequestHeader('X-CSRFToken', getCookie('csrftoken'))
    xhr.withCredentials = true
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress) onProgress(Math.round((e.loaded / e.total) * 100))
    }
    xhr.onload = () => {
      let data = null
      try {
        data = JSON.parse(xhr.responseText)
      } catch {
        data = null
      }
      if (xhr.status >= 200 && xhr.status < 300) resolve(data)
      else if (xhr.status === 413) reject(new Error('Soubor je příliš velký.'))
      else reject(new Error(data?.file?.[0] || data?.detail || 'Nahrání se nezdařilo.'))
    }
    xhr.onerror = () => reject(new Error('Chyba připojení.'))
    xhr.send(body)
  })
}

let counter = 0

export function makeUploadItem(file) {
  counter += 1
  return { key: `${Date.now()}-${counter}`, file, description: '', status: 'pending', progress: 0, error: null }
}

// "Smlouva_o_dilo-2026.pdf" -> "Smlouva o dilo 2026"
export function titleFromFileName(name) {
  return name
    .replace(/\.[^.]+$/, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

// Uploads queued items one after another, reporting state changes through update(key, patch).
// Returns the number of failed uploads.
export async function uploadQueue(documentId, items, update) {
  let failed = 0
  for (const item of items) {
    if (item.status === 'done') continue
    update(item.key, { status: 'uploading', progress: 0, error: null })
    try {
      await uploadDocumentFile(documentId, item.file, item.description, (progress) => update(item.key, { progress }))
      update(item.key, { status: 'done', progress: 100 })
    } catch (err) {
      failed += 1
      update(item.key, { status: 'error', error: err.message })
    }
  }
  return failed
}
