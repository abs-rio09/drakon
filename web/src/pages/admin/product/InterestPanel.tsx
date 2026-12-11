import { useState, type SubmitEvent } from 'react'
import { AdminPanel, FormMessage } from '../../../components/admin/adminUi'
import { Field, inputClass } from '../../../components/ui/Field'
import { button, ghostButton } from '../../../components/ui/styles'
import { getInterests, setInterestGoal } from '../../../features/admin/adminApi'
import type { AdminProduct, InterestList } from '../../../features/admin/types'
import { useAction } from '../../../features/admin/useAction'
import { formatDateTime } from '../../../lib/dates'
import { useApi } from '../../../lib/useApi'

// "I'm interested" sign-ups of a coming-soon demo: the count against the
// goal, the goal itself, and who signed up (emails only here, never public).
// "Copy emails" puts them in the clipboard, ready for the BCC line of one
// email when the product launches.
export function InterestPanel({ product }: { product: AdminProduct }) {
  const state = useApi(`admin:interests:${product.id}`, () => getInterests(product.id))
  const [list, setList] = useState<InterestList | null>(null)
  const data = list ?? state.data
  return (
    <AdminPanel id="interest-h" title="Interested people">
      {!data ? (
        <p className="text-caption text-ink-subtle">{state.status === 'error' ? state.error.message : 'Loading…'}</p>
      ) : (
        <InterestBody product={product} data={data} onChange={setList} />
      )}
    </AdminPanel>
  )
}

function InterestBody({ product, data, onChange }: { product: AdminProduct; data: InterestList; onChange: (l: InterestList) => void }) {
  const [goal, setGoal] = useState(data.ownGoal === null ? '' : String(data.ownGoal))
  const [copied, setCopied] = useState(false)
  const { run, busy, error } = useAction()
  const emails = [...new Set(data.interests.map((i) => i.email).filter(Boolean))]
  const percent = data.goal > 0 ? Math.min(100, Math.floor((data.count * 100) / data.goal)) : 0

  async function onSubmit(e: SubmitEvent) {
    e.preventDefault()
    const n = goal.trim() === '' ? null : Number(goal)
    const next = await run(() => setInterestGoal(product.id, n))
    if (next) onChange(next)
  }

  async function copyEmails() {
    try {
      await navigator.clipboard.writeText(emails.join(', '))
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    } catch {
      window.prompt('Copy these emails', emails.join(', '))
    }
  }

  return (
    <>
      <div className="flex flex-col gap-2">
        <span className="text-heading-3 text-ink-strong tabular-nums">
          {data.count} <span className="text-body text-ink-muted">of {data.goal} wanted</span>
        </span>
        <span aria-hidden="true" className="block h-1.5 w-full overflow-hidden rounded-full bg-field">
          <span className="block h-full rounded-full bg-ink-strong" style={{ width: `${percent}%` }} />
        </span>
        {data.count >= data.goal && <FormMessage>Goal reached. Time to plan the first run.</FormMessage>}
      </div>

      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-3">
        <Field
          id="i-goal"
          label="Goal for this product"
          optional
          hint={`Empty = the default from Settings (${data.defaultGoal}).`}
          error={error?.fields.interestGoal}
        >
          <input
            id="i-goal"
            inputMode="numeric"
            value={goal}
            placeholder={`Default (${data.defaultGoal})`}
            onChange={(e) => setGoal(e.target.value.replace(/[^0-9]/g, ''))}
            className={inputClass}
          />
        </Field>
        <button type="submit" disabled={busy} className={button('secondary') + ' self-start'}>
          {busy ? 'Saving…' : 'Save goal'}
        </button>
        {error && !error.fields.interestGoal && <FormMessage error>{error.message}</FormMessage>}
      </form>

      {data.interests.length > 0 && (
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-3">
            <span className="text-label text-ink-muted">Newest first</span>
            {emails.length > 0 && (
              <button type="button" onClick={copyEmails} className={ghostButton + ' min-h-11 px-2'}>
                {copied ? 'Copied' : `Copy ${emails.length === 1 ? '1 email' : `${emails.length} emails`}`}
              </button>
            )}
          </div>
          <ul className="flex max-h-80 flex-col divide-y divide-line overflow-y-auto rounded-xl border border-line">
            {data.interests.map((i, n) => (
              <li key={n} className="flex flex-col px-3 py-2">
                <span className="text-label font-normal text-ink wrap-anywhere">
                  {i.name || 'No name'}
                  {i.district && <span className="text-ink-subtle"> · {i.district}</span>}
                </span>
                <span className="text-caption text-ink-subtle wrap-anywhere">
                  {i.email || 'No email'} · {formatDateTime(i.at)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  )
}
