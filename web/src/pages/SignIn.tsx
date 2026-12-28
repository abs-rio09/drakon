import { Link, useSearchParams } from 'react-router'
import { AlertIcon } from '../components/icons'
import { LoadError, Loading } from '../components/ui/LoadState'
import { PageIntro } from '../components/ui/PageIntro'
import { PageMeta } from '../components/ui/PageMeta'
import { button, container, inlineLink, textLink } from '../components/ui/styles'
import { useMe } from '../features/account/useMe'
import { googleSigninHref, signinErrorText } from '../lib/account'

// /signin?next=/product/x — "Sign in with Google" (no passwords at DRAKON).
// A failed sign-in comes back here with ?error=<code> (api customer_auth.go).
export default function SignIn() {
  const [params] = useSearchParams()
  const account = useMe()
  const me = account.data
  const error = signinErrorText(params.get('error'))
  const next = params.get('next') ?? '/account'

  return (
    <div className={container + ' flex flex-col gap-10 py-16 sm:py-20'}>
      <PageMeta title="Sign in: Drakon" description="Sign in to DRAKON with your Google account." noindex />
      <PageIntro title="Sign in">
        <p>Use your Google account. DRAKON never sees your Google password, and you do not need a new one.</p>
      </PageIntro>

      <div className="flex max-w-form flex-col gap-6">
        {error && (
          <p role="alert" className="flex items-start gap-2 text-label text-danger-text">
            <AlertIcon size={16} className="mt-0.5 shrink-0" />
            {error}
          </p>
        )}

        {account.status === 'error' ? (
          <LoadError error={account.error} onRetry={account.reload} />
        ) : !me ? (
          <Loading label="Checking your sign-in" />
        ) : me.customer ? (
          <p className="text-body-lg text-ink">
            You are signed in as <span className="text-ink-strong wrap-anywhere">{me.customer.email}</span>.{' '}
            <Link to="/account" className={inlineLink}>
              Your account
            </Link>
          </p>
        ) : me.signinOn ? (
          // A plain link: the browser leaves for Google and comes back.
          <a href={googleSigninHref(next)} className={button('primary', 'lg') + ' w-full'}>
            Continue with Google
          </a>
        ) : (
          !error && <p className="text-body-lg text-ink-muted">{signinErrorText('off')}</p>
        )}

        <div className="flex flex-col gap-3 border-t border-line pt-6 text-label text-ink-muted">
          <p>
            An account is optional. You can tap the heart on any coming-soon piece without one.
          </p>
          <p>
            We keep only your name and email from Google.{' '}
            <Link to="/policies/privacy" className={textLink}>
              Privacy policy
            </Link>
          </p>
        </div>
      </div>
    </div>
  )
}
