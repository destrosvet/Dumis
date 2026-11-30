import { useEffect, useState } from 'react'
import { apiFetch } from '../api.js'
import { useHashRoute } from './router.js'
import DocumentList from './components/DocumentList.jsx'
import DocumentDetail from './components/DocumentDetail.jsx'
import DocumentForm from './components/DocumentForm.jsx'
import CategoryManager from './components/CategoryManager.jsx'

export default function DocumentsApp({ canEdit }) {
  const route = useHashRoute()
  const [lookups, setLookups] = useState({ categories: [], counterparties: [], tags: [], users: [] })

  function loadLookups() {
    Promise.all([
      apiFetch('document-categories/'),
      apiFetch('counterparties/'),
      apiFetch('document-tags/'),
      apiFetch('document-users/'),
    ])
      .then(([categories, counterparties, tags, users]) => setLookups({ categories, counterparties, tags, users }))
      .catch(() => {})
  }

  useEffect(loadLookups, [])

  const detailMatch = route.path.match(/^\/doc\/(\d+)(\/edit)?$/)

  if (route.path === '/categories' && canEdit) {
    return <CategoryManager onLookupsChanged={loadLookups} />
  }
  if (route.path === '/new' && canEdit) {
    return <DocumentForm lookups={lookups} onLookupsChanged={loadLookups} initialCategory={route.params.get('category')} />
  }
  if (detailMatch && detailMatch[2] && canEdit) {
    return <DocumentForm documentId={detailMatch[1]} lookups={lookups} onLookupsChanged={loadLookups} />
  }
  if (detailMatch) {
    return <DocumentDetail documentId={detailMatch[1]} canEdit={canEdit} />
  }
  return <DocumentList params={route.params} lookups={lookups} canEdit={canEdit} />
}
