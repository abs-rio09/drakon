import { useEffect, useRef } from 'react'

// Calls refresh every `ms` while this browser tab is on screen, and at once
// when the owner comes back to the tab. A dashboard left open all day then
// shows new orders and a true "time left" without a reload. Nothing runs
// while the tab is hidden, so a forgotten tab does not keep the free API
// server awake.
export function useAutoRefresh(refresh: () => void, ms: number) {
  const latest = useRef(refresh)
  useEffect(() => {
    latest.current = refresh
  })
  useEffect(() => {
    const visible = () => document.visibilityState === 'visible'
    const timer = window.setInterval(() => {
      if (visible()) latest.current()
    }, ms)
    const onVisible = () => {
      if (visible()) latest.current()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [ms])
}
