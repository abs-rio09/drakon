import { useState } from 'react'
import { Link } from 'react-router'
import { AlertIcon } from '../components/icons'
import { LoadError, Loading } from '../components/ui/LoadState'
import { PageIntro } from '../components/ui/PageIntro'
import { PageMeta } from '../components/ui/PageMeta'
import { button, container, panel } from '../components/ui/styles'
import { useMe } from '../features/account/useMe'
import { YourHearts } from '../features/account/YourHearts'
import { signOut } from '../lib/api'
import { resetVisitor } from '../lib/interest'

// /account — the signed-in customer: name, email, their hearts, sign out.
// Orders come here in a later step.
export default function Account() {
  const account = useMe()
  const me = account.data
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function onSignOut() {
    setBusy(true)
    setError(null)
    try {
      await signOut()
      // This browser forgets the account's hearts and becomes a new guest.
      resetVisitor()
      // A fresh page load: every part of the site forgets the account.
      window.location.assign('/')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'We could not sign you out. Please try again.')
      setBusy(false)
    }
  }

  return (
    <div className={container + ' flex flex-col gap-10 py-16 sm:py-20'}>
      <PageMeta title="Your account: Drakon" noindex />
      {account.status === 'error' ? (
        <LoadError error={account.error} onRetry={account.reload} />
      ) : !me ? (
        <Loading label="Opening your account" />
      ) : !me.customer ? (
        <>
          <PageIntro title="Your account">
            <p>You are not signed in.</p>
          </PageIntro>
          <Link to="/signin?next=/account" className={button('primary', 'md') + ' self-start'}>
            Sign in
          </Link>
        </>
      ) : (
        <>
          <PageIntro title="Your account" />
          <section aria-label="Profile" className={panel + ' flex max-w-form flex-col gap-6 p-6 sm:p-8'}>
            <dl className="flex flex-col gap-4">
              {me.customer.name && (
                <div className="flex flex-col gap-1">
                  <dt className="text-label text-ink-muted">Name</dt>
                  <dd className="text-body-lg text-ink-strong wrap-anywhere">{me.customer.name}</dd>
                </div>
              )}
              <div className="flex flex-col gap-1">
                <dt className="text-label text-ink-muted">Email</dt>
                <dd className="text-body-lg text-ink-strong wrap-anywhere">{me.customer.email}</dd>
              </div>
            </dl>
            <p className="text-label text-ink-muted">Signed in with Google. Your phone number is asked only when you order.</p>
            {error && (
              <p role="alert" className="flex items-start gap-2 text-label text-danger-text">
                <AlertIcon size={16} className="mt-0.5 shrink-0" />
                {error}
              </p>
            )}
            <button type="button" onClick={onSignOut} disabled={busy} className={button('secondary', 'md') + ' self-start'}>
              {busy ? 'Signing out…' : 'Sign out'}
            </button>
          </section>
          <YourHearts />
        </>
      )}
    </div>
  )
}
