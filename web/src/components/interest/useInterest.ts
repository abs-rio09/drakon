import { useState, useSyncExternalStore } from 'react'
import { addInterest, ApiError, removeInterest, type InterestForm } from '../../lib/api'
import { trackHeart } from '../../features/analytics/tracker'
import { forgetInterest, interestedSlugs, rememberInterest, subscribeInterests, visitorKey } from '../../lib/interest'

// The heart of a coming-soon product, as a toggle (like a "like"): tap to
// say "I'm interested", tap again to take it back. The browser remembers
// which hearts it filled; the server counts each browser once (and a
// signed-in customer once, on every device). No count comes back: only the
// owner sees how many, in admin.
export function useInterest(slug: string) {
  const liked = useSyncExternalStore(subscribeInterests, () => interestedSlugs().includes(slug))
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [fields, setFields] = useState<Record<string, string>>({})
  // True once this visitor filled the heart here, now (not a heart from an
  // earlier visit): the page then says thank you and asks to share.
  const [justLiked, setJustLiked] = useState(false)

  async function run(work: () => Promise<void>) {
    if (sending) return
    setSending(true)
    setError('')
    setFields({})
    try {
      await work()
    } catch (err) {
      if (err instanceof ApiError) {
        setFields(err.fields)
        setError(err.message)
      } else {
        setError('Something went wrong. Please try again.')
      }
    } finally {
      setSending(false)
    }
  }

  const like = (details: Omit<InterestForm, 'visitorKey'> = {}) =>
    run(async () => {
      await addInterest(slug, { visitorKey: visitorKey(), ...details })
      rememberInterest(slug)
      setJustLiked(true)
      trackHeart(`/product/${slug}`)
    })

  const unlike = () =>
    run(async () => {
      await removeInterest(slug, visitorKey())
      forgetInterest(slug)
      setJustLiked(false)
    })

  return { liked, justLiked: liked && justLiked, sending, error, fields, like, unlike }
}
