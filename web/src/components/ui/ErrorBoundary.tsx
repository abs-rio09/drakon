import { Component, type ErrorInfo, type ReactNode } from 'react'
import { reportError } from '../../lib/errorReport'
import { button } from './styles'

// The last safety net: without it, a crash while drawing a page leaves a
// blank screen. The usual cause is a visitor with an old tab open after a
// new deploy: the page asks for a file that no longer exists. A reload
// fetches the new version, so that is what we offer.
// (A class, because React has no hook for catching errors.)
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Page crashed', error, info.componentStack)
    reportError(error) // counted on the admin Problems page
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <main role="alert" className="flex min-h-screen flex-col items-center justify-center gap-6 px-4 text-center">
        <h1 className="text-heading-2 text-ink-strong">This page could not open</h1>
        <p className="max-w-text text-body-lg text-ink-muted">
          Your cart is safe. Reload the page, and if it happens again, try the home page.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-4">
          <button type="button" onClick={() => window.location.reload()} className={button('secondary', 'md')}>
            Reload the page
          </button>
          <a href="/" className={button('secondary', 'md')}>
            Home page
          </a>
          <a href={'/report?from=' + encodeURIComponent(window.location.pathname)} className={button('secondary', 'md')}>
            Tell us what happened
          </a>
        </div>
      </main>
    )
  }
}
