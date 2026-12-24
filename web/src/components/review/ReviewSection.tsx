import { useId, useState, type SubmitEvent } from 'react'
import { addReview, ApiError, getReviews, type Review } from '../../lib/api'
import { formatDate } from '../../lib/dates'
import { countOf } from '../../lib/text'
import type { Product } from '../../lib/types'
import { useApi } from '../../lib/useApi'
import { AlertIcon, CheckIcon } from '../icons'
import { describedBy } from '../ui/describedBy'
import { Field, FieldError, inputClass, textareaClass } from '../ui/Field'
import { button, container, ghostButton } from '../ui/styles'
import { averageText, reviewWords } from './reviewText'
import { StarPicker, Stars } from './Stars'

// Comments and reviews at the bottom of a product page. Anyone can write
// one, no account needed. It is saved as waiting, and shows here only after
// the owner makes it public in Admin > Reviews.
export function ReviewSection({ product }: { product: Product }) {
  const comingSoon = product.status === 'COMING_SOON'
  const words = reviewWords(comingSoon)
  const list = useApi(`reviews:${product.slug}`, () => getReviews(product.slug))
  const average = list.data ? averageText(list.data.average, list.data.rated) : ''

  return (
    <section id="reviews" aria-labelledby="reviews-title" className="scroll-mt-18 border-t border-line">
      <div className={container + ' grid gap-12 py-20 sm:py-24 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-20'}>
        <div className="flex flex-col gap-6">
          <div className="flex flex-col gap-2">
            <h2 id="reviews-title" className="text-heading-3 text-ink-strong sm:text-heading-2">
              {words.title}
            </h2>
            {list.data && list.data.total > 0 && (
              <p className="text-body text-ink-muted tabular-nums">
                {[countOf(list.data.total, words.one), average].filter(Boolean).join(' · ')}
              </p>
            )}
          </div>
          {list.status === 'loading' && <p className="text-body text-ink-subtle">Loading…</p>}
          {list.status === 'error' && (
            <p className="text-body text-ink-muted">
              We could not load these right now.{' '}
              <button type="button" onClick={list.reload} className={ghostButton + ' min-h-11 px-1'}>
                Try again
              </button>
            </p>
          )}
          {list.data &&
            (list.data.reviews.length === 0 ? (
              <p className="text-body text-ink-muted">{words.empty}</p>
            ) : (
              <ul className="flex flex-col divide-y divide-line border-t border-line">
                {list.data.reviews.map((r) => (
                  <ReviewItem key={r.id} review={r} />
                ))}
              </ul>
            ))}
        </div>
        <ReviewForm slug={product.slug} title={words.formTitle} word={words.one} withStars={!comingSoon} />
      </div>
    </section>
  )
}

function ReviewItem({ review }: { review: Review }) {
  return (
    <li className="flex flex-col gap-2 py-6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <span className="text-body font-medium text-ink-strong wrap-anywhere">{review.name}</span>
        <span className="text-caption text-ink-subtle">{formatDate(review.createdAt)}</span>
      </div>
      {review.rating !== null && <Stars rating={review.rating} />}
      <p className="text-body whitespace-pre-line text-ink wrap-anywhere">{review.message}</p>
    </li>
  )
}

function ReviewForm({ slug, title, word, withStars }: { slug: string; title: string; word: string; withStars: boolean }) {
  const id = useId()
  const [name, setName] = useState('')
  const [message, setMessage] = useState('')
  const [rating, setRating] = useState<number | null>(null)
  const [sending, setSending] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<ApiError | null>(null)
  const fields = error?.fields ?? {}

  async function onSubmit(e: SubmitEvent) {
    e.preventDefault()
    setSending(true)
    setError(null)
    try {
      await addReview(slug, { name, message, rating })
      setSent(true)
      setMessage('')
      setRating(null)
    } catch (err) {
      setError(err instanceof ApiError ? err : new ApiError(0, 'NETWORK', 'Something went wrong. Please try again.'))
    } finally {
      setSending(false)
    }
  }

  if (sent) {
    return (
      <div role="status" className="flex flex-col gap-3 self-start rounded-2xl border border-line bg-surface-raised p-5 sm:p-6">
        <p className="flex items-start gap-2 text-body-lg text-ink-strong">
          <CheckIcon size={20} className="mt-1 shrink-0" />
          Thank you. We got your {word}.
        </p>
        <p className="text-body text-ink-muted">We read each one first. It shows on this page after we approve it.</p>
        <button type="button" onClick={() => setSent(false)} className={ghostButton + ' min-h-11 self-start'}>
          Write another
        </button>
      </div>
    )
  }

  return (
    <form
      onSubmit={onSubmit}
      noValidate
      aria-labelledby={`${id}-title`}
      className="flex flex-col gap-5 self-start rounded-2xl border border-line bg-surface-raised p-5 sm:p-6"
    >
      <div className="flex flex-col gap-1">
        <h3 id={`${id}-title`} className="text-body-lg font-medium text-ink-strong">
          {title}
        </h3>
        <p className="text-caption text-ink-subtle">No account needed. It shows here after we approve it.</p>
      </div>
      {withStars && (
        <div className="flex flex-col gap-2">
          <StarPicker name={`${id}-rating`} value={rating} onChange={setRating} />
          {fields.rating && <FieldError id={`${id}-rating-error`}>{fields.rating}</FieldError>}
        </div>
      )}
      <Field id={`${id}-name`} label="Your name" required hint="Everyone can see it." error={fields.name}>
        <input
          id={`${id}-name`}
          value={name}
          maxLength={60}
          autoComplete="name"
          onChange={(e) => setName(e.target.value)}
          aria-required="true"
          aria-invalid={fields.name ? true : undefined}
          aria-describedby={describedBy(`${id}-name`, true, fields.name)}
          className={inputClass}
        />
      </Field>
      <Field
        id={`${id}-message`}
        label={`Your ${word}`}
        required
        hint="Please do not write your phone number or address."
        error={fields.message}
      >
        <textarea
          id={`${id}-message`}
          rows={4}
          maxLength={1000}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          aria-required="true"
          aria-invalid={fields.message ? true : undefined}
          aria-describedby={describedBy(`${id}-message`, true, fields.message)}
          className={textareaClass}
        />
      </Field>
      <button type="submit" disabled={sending} className={button('secondary', 'md') + ' self-start'}>
        {sending ? 'Sending…' : `Send ${word}`}
      </button>
      {error && Object.keys(fields).length === 0 && (
        <p role="alert" className="flex items-start gap-2 text-label font-normal text-danger-text">
          <AlertIcon size={16} className="mt-0.5 shrink-0" />
          {error.message}
        </p>
      )}
    </form>
  )
}
