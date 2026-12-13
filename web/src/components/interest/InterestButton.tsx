import { useState } from 'react'
import { addInterest, ApiError } from '../../lib/api'
import { interestedSlugs, rememberInterest, visitorKey } from '../../lib/interest'
import type { Interest, Product } from '../../lib/types'
import { CheckIcon } from '../icons'
import { button } from '../ui/styles'

// The one-tap "I'm interested" button on a coming-soon product card.
// It only counts this browser (the same visitor key as the product page's
// InterestBox): no name, email or phone number. The product page still
// offers the optional details. Secondary style: ember stays for the one
// main action on the screen.
export function InterestButton({ product, onCounted }: { product: Product; onCounted: (i: Interest) => void }) {
  const [done, setDone] = useState(() => interestedSlugs().includes(product.slug))
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')

  async function tap() {
    if (sending || done) return
    setSending(true)
    setError('')
    try {
      const res = await addInterest(product.slug, { visitorKey: visitorKey() })
      rememberInterest(product.slug)
      setDone(true)
      if (res.interest) onCounted(res.interest)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong. Please try again.')
    } finally {
      setSending(false)
    }
  }

  // relative z-10: above the card's invisible link box, so the tap counts
  // interest instead of opening the product page.
  return (
    <div className="relative z-10 flex flex-col gap-2">
      {done ? (
        <span
          role="status"
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-line text-label text-ink-muted"
        >
          <CheckIcon size={16} /> You're on the list
        </span>
      ) : (
        <button
          type="button"
          onClick={tap}
          disabled={sending}
          aria-label={`I'm interested in ${product.name}`}
          className={button('secondary') + ' w-full'}
        >
          {sending ? 'Adding you…' : "I'm interested"}
        </button>
      )}
      {error && (
        <p role="alert" className="text-caption text-danger-text">
          {error}
        </p>
      )}
    </div>
  )
}
