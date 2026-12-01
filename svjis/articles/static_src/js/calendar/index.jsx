import { createRoot } from 'react-dom/client'
import CalendarApp from './CalendarApp.jsx'
import '../documents/documents.css'
import './calendar.css'

const root = document.getElementById('calendar-root')
if (root) {
  const canEdit = root.dataset.canEdit === '1'
  createRoot(root).render(<CalendarApp canEdit={canEdit} />)
}
