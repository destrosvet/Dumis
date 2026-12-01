import { useEffect, useState } from 'react'
import { apiFetch } from '../api.js'
import { useHashRoute } from '../documents/router.js'
import Agenda from './components/Agenda.jsx'
import MonthView from './components/MonthView.jsx'
import EventDetail from './components/EventDetail.jsx'
import EventForm from './components/EventForm.jsx'
import EventList from './components/EventList.jsx'
import CategoryManager from './components/CategoryManager.jsx'

export default function CalendarApp({ canEdit }) {
  const route = useHashRoute()
  const [categories, setCategories] = useState([])
  const [lookups, setLookups] = useState({ users: [], counterparties: [], entrances: [], document_categories: [], can_view_documents: false })

  function loadCategories() {
    apiFetch('calendar/categories/').then(setCategories).catch(() => {})
  }

  function loadLookups() {
    loadCategories()
    if (canEdit) apiFetch('calendar/lookups/').then(setLookups).catch(() => {})
  }

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(loadLookups, [])

  const eventMatch = route.path.match(/^\/event\/(\d+)(\/edit)?$/)

  if (route.path === '/categories' && canEdit) {
    return <CategoryManager categories={categories} documentCategories={lookups.document_categories} onChanged={loadCategories} />
  }
  if (route.path === '/events' && canEdit) {
    return <EventList params={route.params} categories={categories} />
  }
  if (route.path === '/new' && canEdit) {
    return (
      <EventForm
        categories={categories}
        lookups={lookups}
        onLookupsChanged={loadLookups}
        initialCategory={route.params.get('category')}
        initialDate={route.params.get('date')}
      />
    )
  }
  if (eventMatch && eventMatch[2] && canEdit) {
    return <EventForm eventId={eventMatch[1]} categories={categories} lookups={lookups} onLookupsChanged={loadLookups} />
  }
  if (eventMatch) {
    return <EventDetail eventId={eventMatch[1]} canEdit={canEdit} canViewDocuments={lookups.can_view_documents} />
  }
  if (route.path === '/month') {
    return <MonthView params={route.params} categories={categories} canEdit={canEdit} />
  }
  return <Agenda params={route.params} categories={categories} canEdit={canEdit} />
}
