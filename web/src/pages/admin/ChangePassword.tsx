import { useState, type SubmitEvent } from 'react'
import { AdminPanel, FormMessage } from '../../components/admin/adminUi'
import { Field, inputClass } from '../../components/ui/Field'
import { button } from '../../components/ui/styles'
import { changePassword } from '../../features/admin/adminApi'
import { useAdmin } from '../../features/admin/AdminContext'
import { useAction } from '../../features/admin/useAction'

// Part of /admin/settings. The server checks every rule again; the "type it
// again" box only catches a typing mistake, so it stays in the browser.
export function ChangePassword() {
  const { admin } = useAdmin()
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [again, setAgain] = useState('')
  const [mismatch, setMismatch] = useState(false)
  const [saved, setSaved] = useState(false)
  const { run, busy, error } = useAction()

  async function onSubmit(e: SubmitEvent) {
    e.preventDefault()
    setSaved(false)
    const different = next !== again
    setMismatch(different)
    if (different) return
    const done = await run(() => changePassword(current, next))
    if (done) {
      setCurrent('')
      setNext('')
      setAgain('')
      setSaved(true)
    }
  }

  const fieldError = error?.fields?.currentPassword ?? error?.fields?.newPassword
  return (
    <AdminPanel id="password-h" title="Your password" aside="Other browsers will need to log in again">
      <form onSubmit={onSubmit} aria-label="Change your password" className="flex max-w-100 flex-col gap-4">
        {/* For password managers: which account the new password belongs to (not shown, not sent). */}
        <input type="text" name="username" autoComplete="username" value={admin?.email ?? ''} readOnly hidden />
        <Field id="pw-current" label="Current password" error={error?.fields?.currentPassword}>
          <input id="pw-current" type="password" required autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} className={inputClass} />
        </Field>
        <Field id="pw-new" label="New password" hint="At least 12 characters." error={error?.fields?.newPassword}>
          <input id="pw-new" type="password" required autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} className={inputClass} />
        </Field>
        <Field id="pw-again" label="Type it again" error={mismatch ? 'The two passwords are not the same.' : undefined}>
          <input id="pw-again" type="password" required autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} className={inputClass} />
        </Field>
        <button type="submit" disabled={busy} className={button('secondary', 'md') + ' self-start'}>
          {busy ? 'Saving…' : 'Change password'}
        </button>
        {error && !fieldError && <FormMessage error>{error.message}</FormMessage>}
        {saved && <FormMessage>Your password is changed.</FormMessage>}
      </form>
    </AdminPanel>
  )
}
