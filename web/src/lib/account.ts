// Customer accounts (Sign in with Google). Pure helpers, so they can be
// tested with node --test (no React here).

// The address that starts a Google sign-in. It is a page visit, not a
// fetch: the browser goes to Google and comes back to `next`.
// The Go API refuses any `next` that is not a page of this site.
export function googleSigninHref(next: string): string {
  const page = next.startsWith('/') && !next.startsWith('//') && !next.startsWith('/signin') ? next : '/account'
  return '/api/auth/google/start?next=' + encodeURIComponent(page)
}

// What a failed sign-in means, from /signin?error=<code> (api customer_auth.go).
export function signinErrorText(code: string | null): string | null {
  switch (code) {
    case null:
    case '':
      return null
    case 'off':
      return 'Signing in is not open yet. You can still tap the heart on any piece without an account.'
    case 'cancelled':
      return 'Google sign-in was cancelled. Try again when you are ready.'
    case 'expired':
      return 'The sign-in took too long or was started in another tab. Please try again.'
    case 'email':
      return 'Google has not confirmed the email of this account yet. Confirm it with Google, or use another Google account.'
    case 'closed':
      return 'This account was closed. Report a problem if you want it back.'
    case 'taken':
      return 'Another Google account already uses this email here. Sign in with that account instead.'
    default:
      return 'Something went wrong with Google sign-in. Please try again.'
  }
}
