// File uploads go through XMLHttpRequest (not fetch) so the UI can show per-file progress.
function getCookie(name) {
  const match = document.cookie.match(new RegExp('(^|; )' + name + '=([^;]*)'))
  return match ? decodeURIComponent(match[2]) : null
}

export function uploadDocumentFile(documentId, file, description, onProgress) {
  return new Promise((resolve, reject) => {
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
      else reject({ status: xhr.status, data })
    }
    xhr.onerror = () => reject({ status: 0, data: null })
    const body = new FormData()
    body.append('file', file)
    body.append('description', description || '')
    xhr.send(body)
  })
}

let nextId = 1
export function toQueueItems(files) {
  return Array.from(files).map((file) => ({ id: nextId++, file, description: '', status: 'pending', progress: 0, error: null }))
}

// Uploads the pending items one by one, reporting each state change through setItems.
export async function uploadQueue(documentId, items, setItems) {
  let failed = 0
  for (const item of items) {
    if (item.status === 'done') continue
    const update = (patch) => setItems((current) => current.map((i) => (i.id === item.id ? { ...i, ...patch } : i)))
    update({ status: 'uploading', progress: 0, error: null })
    try {
      await uploadDocumentFile(documentId, item.file, item.description, (progress) => update({ progress }))
      update({ status: 'done', progress: 100 })
    } catch (err) {
      failed += 1
      update({ status: 'error', error: err.data?.file?.[0] || 'Nahrání se nezdařilo.' })
    }
  }
  return failed
}

// "Smlouva_o_pojisteni-2026.pdf" -> "Smlouva o pojisteni 2026"
export function titleFromFileName(name) {
  return name
    .replace(/\.[^.]+$/, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}
