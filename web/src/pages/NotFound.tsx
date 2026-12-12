import { Link } from 'react-router'
import { PageMeta } from '../components/ui/PageMeta'
import { container, primaryButton, textLink } from '../components/ui/styles'

// searchFor: words to look for instead (from a broken product address), so
// a link cut short in a message still leads somewhere useful.
export default function NotFound({ searchFor = '' }: { searchFor?: string }) {
  const search = searchFor ? `/search?${new URLSearchParams({ q: searchFor })}` : '/search'
  return (
    <div className={container + ' flex flex-col items-center gap-6 py-32 text-center'}>
      <PageMeta title="Page not found: Drakon" noindex />
      <h1 className="text-heading-2 text-ink-strong sm:text-heading-1">Page not found</h1>
      <p className="max-w-text text-body-lg text-ink-muted">This page does not exist, or it has moved.</p>
      <div className="flex flex-wrap items-center justify-center gap-x-8 gap-y-4">
        <Link to="/" className={primaryButton}>
          Back to the shop
        </Link>
        <Link to={search} className={textLink + ' text-label text-ink-muted'}>
          {searchFor ? `Search for “${searchFor}”` : 'Search the shop'}
        </Link>
      </div>
    </div>
  )
}
