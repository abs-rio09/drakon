import { useEffect } from 'react'
import { useLocation } from 'react-router'
import { pageChanged } from './tracker'

// Counts page views and time on page (features/analytics/tracker.ts).
// Renders nothing. Placed once inside <BrowserRouter> in main.tsx.
export function PageTracker() {
  const { pathname, search } = useLocation()
  useEffect(() => {
    pageChanged(pathname, search)
  }, [pathname, search])
  return null
}
