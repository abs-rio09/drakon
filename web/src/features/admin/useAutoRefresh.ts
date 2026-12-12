import { useEffect, useRef } from 'react'
import { idleAfterMs, shouldRefresh } from './refreshRule'

// Calls refresh every `ms` while the owner works with this tab, at once when
// they come back to it (tab shown again, or the first touch after a quiet
// spell). A dashboard then shows new orders and a true "time left" without
// a reload.
export function useAutoRefresh(refresh: () => void, ms: number) {
  const latest = useRef(refresh)
  useEffect(() => {
    latest.current = refresh
  })
  useEffect(() => {
    const visible = () => document.visibilityState === 'visible'
    let lastActivity = Date.now()
    const timer = window.setInterval(() => {
      if (shouldRefresh(visible(), Date.now(), lastActivity)) latest.current()
    }, ms)
    const onVisible = () => {
      if (!visible()) return
      lastActivity = Date.now()
      latest.current()
    }
    const onActivity = () => {
      const now = Date.now()
      const wasIdle = now - lastActivity >= idleAfterMs
      lastActivity = now
      if (wasIdle) latest.current() // back after a quiet spell: fresh numbers now
    }
    const activity = ['pointerdown', 'pointermove', 'keydown', 'scroll'] as const
    document.addEventListener('visibilitychange', onVisible)
    for (const type of activity) window.addEventListener(type, onActivity, { passive: true })
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
      for (const type of activity) window.removeEventListener(type, onActivity)
    }
  }, [ms])
}
