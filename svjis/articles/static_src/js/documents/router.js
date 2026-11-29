import { useEffect, useState } from 'react'

// Minimal hash router: "#/doc/12?x=1" -> { path: '/doc/12', params: URLSearchParams('x=1') }.
// Hash routes keep the whole module on one Django URL (/documents/) and make every view linkable.
function parseHash() {
  const raw = window.location.hash.replace(/^#/, '') || '/'
  const [path, query = ''] = raw.split('?')
  return { path: path || '/', params: new URLSearchParams(query) }
}

export function useHashRoute() {
  const [route, setRoute] = useState(parseHash)
  useEffect(() => {
    const onChange = () => setRoute(parseHash())
    window.addEventListener('hashchange', onChange)
    return () => window.removeEventListener('hashchange', onChange)
  }, [])
  return route
}

export function navigate(path, params) {
  const query = params ? params.toString() : ''
  window.location.hash = query ? `${path}?${query}` : path
}
