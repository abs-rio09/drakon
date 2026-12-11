import { useId, useState, type FormEvent } from 'react'
import { useSite } from '../../features/site/SiteContext'
import { addInterest, ApiError } from '../../lib/api'
import { interestedSlugs, rememberInterest, visitorKey } from '../../lib/interest'
import type { Product } from '../../lib/types'
import { CheckIcon } from '../icons'
import { Combobox } from '../ui/Combobox'
import { Field, inputClass } from '../ui/Field'
import { button, ghostButton } from '../ui/styles'
import { InterestBar } from './InterestBar'

// The "I'm interested" box of a coming-soon product. One tap counts you;
// name, district and email are optional (no phone number at this stage:
// decided 2026-12-11). The email is only for "it is ready" news.
export function InterestBox({ product, onCounted }: { product: Product; onCounted: (p: Product) => void }) {
  const { delivery } = useSite()
  const id = useId()
  const [done, setDone] = useState(() => interestedSlugs().includes(product.slug))
  const [more, setMore] = useState(false)
  const [name, setName] = useState('')
  const [district, setDistrict] = useState('')
  const [email, setEmail] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [fields, setFields] = useState<Record<string, string>>({})

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (sending) return
    setSending(true)
    setError('')
    setFields({})
    try {
      const res = await addInterest(product.slug, { visitorKey: visitorKey(), name, district, email })
      rememberInterest(product.slug)
      setDone(true)
      if (res.interest) onCounted({ ...product, interest: res.interest })
    } catch (err) {
      if (err instanceof ApiError) {
        setFields(err.fields)
        if (Object.keys(err.fields).length > 0) setMore(true)
        setError(err.message)
      } else {
        setError('Something went wrong. Please try again.')
      }
    } finally {
      setSending(false)
    }
  }

  const districtOptions = delivery.districts.map((d) => ({ value: d.name, label: d.name }))

  return (
    <div className="flex flex-col gap-5 rounded-2xl border border-line bg-surface-raised p-5 sm:p-6">
      <InterestBar product={product} />
      <p className="text-caption text-ink-subtle">
        We make it only when enough people want it. Nothing to pay now, and no phone number needed.
      </p>

      {done ? (
        <div role="status" className="flex flex-col gap-1 rounded-xl border border-line px-4 py-3">
          <span className="inline-flex items-center gap-2 text-label font-normal text-ink-strong">
            <CheckIcon size={16} /> You're on the list
          </span>
          <span className="text-caption text-ink-subtle">
            Thank you. Share it with friends who would like it: every tap brings it closer.
          </span>
        </div>
      ) : (
        <form onSubmit={submit} noValidate className="flex flex-col gap-4">
          {more ? (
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
          )}
          {error && (
            <p role="alert" className="text-caption text-danger-text">
              {error}
            </p>
          )}
          <button type="submit" disabled={sending} className={button('primary', 'xl') + ' w-full'}>
            {sending ? 'Adding you…' : "I'm interested"}
          </button>
        </form>
      )}
    </div>
  )
}
