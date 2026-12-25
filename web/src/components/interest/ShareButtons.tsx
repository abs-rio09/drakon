import { useState } from 'react'
import { trackShare } from '../../features/analytics/tracker'
import { shareUrl, type ShareVia } from '../../lib/analytics'
import { whatsappShareUrl } from '../../lib/interest'
import { CheckIcon } from '../icons'
import { button } from '../ui/styles'

// Share a product without any social page of our own: WhatsApp, the
// phone's share menu (Messenger, Telegram, SMS…), or copy the link.
// The link preview (photo and name) comes from the Worker (worker/seo.ts).
// Each link carries ?src=share-wa / share-apps / share-copy, so admin can
// count the visits and hearts that shares brought (never who shared).
export function ShareButtons({
  title,
  path,
  lead = 'Share with a friend',
}: {
  title: string
  path: string
  lead?: string
}) {
  const page =
    typeof window === 'undefined' ? 'https://drakon.invalid' + path : new URL(path, window.location.origin).toString()
  const link = (via: ShareVia) => shareUrl(page, via)
  const [copied, setCopied] = useState(false)
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function'
  const shared = (via: ShareVia) => trackShare(path, via)

  async function copy() {
    shared('copy')
    const url = link('copy')
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    } catch {
      window.prompt('Copy this link', url)
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <span className="text-label text-ink-muted">{lead}</span>
      <div className="flex flex-wrap gap-3">
        <a
          href={whatsappShareUrl(title, link('wa'))}
          target="_blank"
          rel="noopener noreferrer"
          className={button('secondary', 'sm')}
          onClick={() => shared('wa')}
        >
          WhatsApp
        </a>
        {canShare && (
          <button
            type="button"
            className={button('secondary', 'sm')}
            onClick={() => {
              shared('apps')
              navigator.share({ title, text: title, url: link('apps') }).catch(() => undefined)
            }}
          >
            More apps
          </button>
        )}
        <button type="button" onClick={copy} className={button('secondary', 'sm')} aria-live="polite">
          {copied ? (
            <span className="inline-flex items-center gap-2">
              <CheckIcon size={16} /> Link copied
            </span>
          ) : (
            'Copy link'
          )}
        </button>
      </div>
    </div>
  )
}
