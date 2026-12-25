import { useId, useState, type FormEvent } from 'react'
import { useSite } from '../../features/site/SiteContext'
import type { Product } from '../../lib/types'
import { Combobox } from '../ui/Combobox'
import { Field, inputClass } from '../ui/Field'
import { ghostButton } from '../ui/styles'
import { HeartButton } from './HeartButton'
import { ShareButtons } from './ShareButtons'
import { useInterest } from './useInterest'

// The heart box of a coming-soon product page. One tap says "I'm
// interested", another takes it back. Name, district and email are
// optional (no phone number at this stage: decided 2026-12-11); the email
// is only for "it is ready" news. No count and no progress bar: only the
// owner sees how many, in admin (decided 2026-12-14).
export function InterestBox({ product }: { product: Product }) {
  const { delivery } = useSite()
  const id = useId()
  const { liked, justLiked, sending, error, fields, like, unlike } = useInterest(product.slug)
  const [more, setMore] = useState(false)
  const [name, setName] = useState('')
  const [district, setDistrict] = useState('')
  const [email, setEmail] = useState('')

  function submit(e: FormEvent) {
    e.preventDefault()
    if (liked) unlike()
    else like({ name, district, email })
  }

  const districtOptions = delivery.districts.map((d) => ({ value: d.name, label: d.name }))
  const open = more || Object.keys(fields).length > 0

  return (
    <div className="flex flex-col gap-8">
      <form
        onSubmit={submit}
        noValidate
        className="flex flex-col gap-4 rounded-2xl border border-line bg-surface-raised p-5 sm:p-6"
      >
        <p className="text-caption text-ink-subtle">We make it only when enough people want it.</p>

        {!liked &&
          (open ? (
            <div className="flex flex-col gap-4 motion-safe:animate-rise">
              <Field id={`${id}-name`} label="Your name" optional error={fields.name}>
                <input
                  id={`${id}-name`}
                  className={inputClass}
                  value={name}
                  maxLength={80}
                  autoComplete="name"
                  onChange={(e) => setName(e.target.value)}
                  aria-invalid={fields.name ? true : undefined}
                />
              </Field>
              <Field id={`${id}-district`} label="District" optional error={fields.district}>
                <Combobox
                  id={`${id}-district`}
                  name="district"
                  listLabel="Districts"
                  value={district}
                  options={districtOptions}
                  onChange={setDistrict}
                  placeholder="Search your district"
                  noMatchText="No district matches"
                  aria-invalid={fields.district ? true : undefined}
                />
              </Field>
              <Field
                id={`${id}-email`}
                label="Email"
                optional
                hint="Only to tell you when it is ready. Never shown, never shared."
                error={fields.email}
              >
                <input
                  id={`${id}-email`}
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  className={inputClass}
                  value={email}
                  maxLength={254}
                  onChange={(e) => setEmail(e.target.value)}
                  aria-invalid={fields.email ? true : undefined}
                />
              </Field>
            </div>
          ) : (
            <button type="button" onClick={() => setMore(true)} className={ghostButton + ' self-start min-h-11'}>
              Add your name or email (optional)
            </button>
          ))}

        {error && (
          <p role="alert" className="text-caption text-danger-text">
            {error}
          </p>
        )}

        <HeartButton liked={liked} sending={sending} onToggle={() => undefined} name={product.name} main submit />

        <p role="status" className="min-h-5 text-caption text-ink-subtle">
          {liked
            ? "You're on the list. Tap the heart again to take it back."
            : 'Nothing to pay, and no phone number needed.'}
        </p>

        {justLiked && (
          <div className="flex flex-col gap-1 border-t border-line pt-4 motion-safe:animate-rise">
            <p className="text-body text-ink-strong">Thank you. One more step helps the most.</p>
            <p className="text-caption text-ink-muted">
              Send it to one friend who would love it. Every heart brings the first batch closer.
            </p>
          </div>
        )}
      </form>

      <ShareButtons
        title={`${product.name}, coming soon from DRAKON`}
        path={`/product/${product.slug}`}
        lead={justLiked ? 'Send it to a friend' : 'Share with a friend'}
      />
    </div>
  )
}
