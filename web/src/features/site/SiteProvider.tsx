import { useEffect, useState, type ReactNode } from 'react'
import { LogoContent } from '../../components/Logo'
import { LoadError } from '../../components/ui/LoadState'
import { getDeliveryInfo, getPublicSettings } from '../../lib/api'
import { useApi } from '../../lib/useApi'
import { SiteContext } from './SiteContext'

const loadSite = () => Promise.all([getPublicSettings(), getDeliveryInfo()])

// After this long, the free API server was asleep: say why it is slow.
const SLOW_START_MS = 6000

// The free API server sleeps when nobody visits, so the first visit can take a while.
function Opening() {
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), SLOW_START_MS)
    return () => clearTimeout(timer)
  }, [])
  return (
    <p role="status" className="max-w-text text-center text-body text-ink-subtle">
      {slow ? 'Opening the shop. It was resting, so this can take up to a minute…' : 'Opening the shop…'}
    </p>
  )
}

// Loads the settings and delivery charges before showing any page, so no
// page ever shows a made-up number. Business numbers come only from the API.
export function SiteProvider({ children }: { children: ReactNode }) {
  const site = useApi('site', loadSite)

  if (site.status !== 'ready') {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-8 px-4">
        <span className="inline-flex items-center gap-2">
          <LogoContent />
        </span>
        {site.status === 'error' ? (
          <LoadError error={site.error} onRetry={site.reload} />
        ) : (
          <Opening />
        )}
      </div>
    )
  }

  const [settings, delivery] = site.data
  return <SiteContext value={{ settings, delivery }}>{children}</SiteContext>
}
