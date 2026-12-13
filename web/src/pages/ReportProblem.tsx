import { useState, type SubmitEvent } from 'react'
import { Link, useSearchParams } from 'react-router'
import { AlertIcon, CheckIcon } from '../components/icons'
import { describedBy } from '../components/ui/describedBy'
import { Field, inputClass, textareaClass } from '../components/ui/Field'
import { PageIntro } from '../components/ui/PageIntro'
import { PageMeta } from '../components/ui/PageMeta'
import { button, container, inlineLink } from '../components/ui/styles'
import { ApiError, sendReport, type ReportTopic } from '../lib/api'

// /report — "Something wrong? Tell us". Goes to the admin Problems page
// (POST /api/reports). ?from=/path says which page the visitor came from.

const topics: { value: ReportTopic; label: string }[] = [
  { value: 'order', label: 'My order' },
  { value: 'delivery', label: 'Delivery' },
  { value: 'product', label: 'A product' },
  { value: 'website', label: 'The website does not work' },
  { value: 'other', label: 'Something else' },
]

const maxMessage = 1000

export default function ReportProblem() {
  const [params] = useSearchParams()
  const from = params.get('from') ?? ''
  const page = from.startsWith('/') ? from.slice(0, 200) : ''

  const [topic, setTopic] = useState<ReportTopic | ''>('')
  const [message, setMessage] = useState('')
  const [contact, setContact] = useState('')
  const [sending, setSending] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<ApiError | null>(null)

  async function onSubmit(e: SubmitEvent) {
    e.preventDefault()
    setSending(true)
    setError(null)
    try {
      await sendReport({ topic, message, page, contact })
      setSent(true)
    } catch (err) {
      setError(err instanceof ApiError ? err : new ApiError(0, 'NETWORK', 'Something went wrong. Please try again.'))
    } finally {
      setSending(false)
    }
  }

  return (
    <div className={container + ' flex flex-col gap-10 py-16 sm:py-20'}>
      <PageMeta title="Report a problem: Drakon" description="Something did not work on DRAKON? Tell us and we will fix it." />
      <PageIntro title="Report a problem">
        <p>Something did not work, or something is wrong with your order? Tell us. We read every message.</p>
      </PageIntro>

      {sent ? (
        <div role="status" className="flex max-w-form flex-col gap-4">
          <p className="flex items-start gap-2 text-body-lg text-ink-strong">
            <CheckIcon size={20} className="mt-1 shrink-0 text-ink-strong" />
            Thank you. We got your message.
          </p>
          <p className="text-body text-ink-muted">
            {contact.trim() ? 'We will answer you as soon as we can.' : 'You left no contact, so we cannot answer you, but we will look at it.'}{' '}
            <Link to="/" className={inlineLink}>
              Back to the shop
            </Link>
          </p>
        </div>
      ) : (
        <form onSubmit={onSubmit} noValidate className="flex max-w-form flex-col gap-6">
          <Field id="rp-topic" label="What is it about?" required error={error?.fields.topic}>
            <select
              id="rp-topic"
              value={topic}
              onChange={(e) => setTopic(e.target.value as ReportTopic | '')}
              aria-invalid={error?.fields.topic ? true : undefined}
              aria-describedby={describedBy('rp-topic', false, error?.fields.topic)}
              className={inputClass}
            >
              <option value="">Choose one</option>
              {topics.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
          </Field>
          <Field
            id="rp-message"
            label="What happened?"
            required
            hint="An order number (DRK-…) or the page helps us find it fast."
            error={error?.fields.message}
          >
            <textarea
              id="rp-message"
              rows={5}
              maxLength={maxMessage}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              aria-invalid={error?.fields.message ? true : undefined}
              aria-describedby={describedBy('rp-message', true, error?.fields.message)}
              className={textareaClass}
            />
          </Field>
          <Field
            id="rp-contact"
            label="Email or phone"
            optional
            hint="Only if you want an answer. We use it for nothing else."
            error={error?.fields.contact}
          >
            <input
              id="rp-contact"
              value={contact}
              maxLength={120}
              autoComplete="email"
              onChange={(e) => setContact(e.target.value)}
              aria-invalid={error?.fields.contact ? true : undefined}
              aria-describedby={describedBy('rp-contact', true, error?.fields.contact)}
              className={inputClass}
            />
          </Field>
          <button type="submit" disabled={sending} className={button('primary', 'md') + ' self-start'}>
            {sending ? 'Sending…' : 'Send'}
          </button>
          {error && Object.keys(error.fields).length === 0 && (
            <p role="alert" className="flex items-start gap-2 text-label font-normal text-danger-text">
              <AlertIcon size={16} className="mt-0.5 shrink-0" />
              {error.message}
            </p>
          )}
        </form>
      )}
    </div>
  )
}
