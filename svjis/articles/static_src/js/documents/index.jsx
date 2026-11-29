import './documents.css'
import { createRoot } from 'react-dom/client'
import DocumentsApp from './DocumentsApp.jsx'

const root = document.getElementById('documents-root')
if (root) {
  const canEdit = root.dataset.canEdit === '1'
  createRoot(root).render(<DocumentsApp canEdit={canEdit} />)
}
