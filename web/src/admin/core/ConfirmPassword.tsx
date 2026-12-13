import { useEffect, useRef, useState, type SubmitEvent } from 'react'
import { Field, inputClass } from '../../components/ui/Field'
import { button } from '../../components/ui/styles'
import { FormMessage } from './adminUi'
import { confirmPassword } from './adminApi'
import { useAction } from './useAction'

// The password box for risky actions (admin plan A5). A native <dialog>
// opened with showModal(): the page behind cannot be used, Esc cancels,
// focus comes back to the button that started the action. The action
// itself is sent again by adminFetch once this resolves true.
export function ConfirmPasswordDialog({ open, onDone }: { open: boolean; onDone: (ok: boolean) => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const [password, setPassword] = useState('')
  const { run, busy, error, clearError } = useAction()

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) {
      setPassword('')
      clearError()
      dialog.showModal()
    }
    if (!open && dialog.open) dialog.close()
  }, [open, clearError])

  async function onSubmit(e: SubmitEvent) {
    e.preventDefault()
    if (!password) return
    const ok = await run(() => confirmPassword(password))
    setPassword('') // never keep the password in memory longer than needed
    if (ok) onDone(true)
  }

  return (
    <dialog
      ref={ref}
      aria-labelledby="confirm-pw-title"
      onClose={() => open && onDone(false)}
      className="m-auto w-[min(26rem,calc(100vw-2rem))] rounded-2xl border border-line-strong bg-surface-raised p-0 text-ink shadow-overlay backdrop:bg-scrim"
    >
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5 p-5 sm:p-6">
        <div className="flex flex-col gap-2">
          <h2 id="confirm-pw-title" className="text-title text-ink-strong">
            Type your password again
          </h2>
          <p className="text-body text-ink-muted">
            This action is protected. After you type your password, protected actions work without asking for 10 minutes.
          </p>
        </div>
        <Field id="confirm-pw" label="Password" error={error?.fields.password}>
          <input
            id="confirm-pw"
            type="password"
            autoComplete="current-password"
            autoFocus
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={inputClass}
          />
        </Field>
        {error && !error.fields.password && <FormMessage error>{error.message}</FormMessage>}
        <div className="flex flex-wrap gap-3">
          <button type="submit" disabled={busy || !password} className={button('primary')}>
            {busy ? 'Checking…' : 'Confirm'}
          </button>
          <button type="button" onClick={() => onDone(false)} className={button('secondary')}>
            Cancel
          </button>
        </div>
      </form>
    </dialog>
  )
}
