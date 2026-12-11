import { useState } from 'react'
import { whatsappShareUrl } from '../../lib/interest'
import { CheckIcon } from '../icons'
import { button } from '../ui/styles'

// Share a product without any social page of our own: WhatsApp, the
// phone's share menu (Messenger, Telegram, SMS…), or copy the link.
// The link preview (photo and name) comes from the Worker (worker/seo.ts).
export function ShareButtons({ title, path }: { title: string; path: string }) {
  const url = typeof window === 'undefined' ? path : new URL(path, window.location.origin).toString()
  const [copied, setCopied] = useState(false)
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function'

  async function copy() {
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
      <span className="text-label text-ink-muted">Share with a friend</span>
      <div className="flex flex-wrap gap-3">
        <a
          href={whatsappShareUrl(title, url)}
          target="_blank"
          rel="noopener noreferrer"
          className={button('secondary', 'sm')}
        >
          WhatsApp
        </a>
        {canShare && (
          <button
            type="button"
            className={button('secondary', 'sm')}
            onClick={() => navigator.share({ title, text: title, url }).catch(() => undefined)}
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
