import { Link } from 'react-router'
import { HeartIcon } from '../../components/icons'
import { Loading } from '../../components/ui/LoadState'
import { panel, textLink } from '../../components/ui/styles'
import { countOf } from '../../lib/text'
import { useHearts } from './useHearts'

const statusText: Record<string, string> = {
  COMING_SOON: 'Coming soon',
  ACTIVE: 'On sale now',
  SOLD_OUT: 'Sold out',
}

// "Your hearts" on /account: the coming-soon pieces this customer tapped
// the heart on, on any device, newest first.
export function YourHearts() {
  const hearts = useHearts()

  return (
    <section aria-labelledby="hearts-heading" className={panel + ' flex max-w-form flex-col gap-6 p-6 sm:p-8'}>
      <div className="flex flex-col gap-1">
        <h2 id="hearts-heading" className="text-heading-3 text-ink-strong">
          Your hearts
        </h2>
        {hearts.status === 'ready' && hearts.data.length > 0 && (
          <p className="text-label text-ink-muted">{countOf(hearts.data.length, 'piece')} you would like us to make.</p>
        )}
      </div>

      {hearts.status === 'loading' && <Loading label="Loading your hearts" />}
      {hearts.status === 'error' && (
        <p className="text-label text-ink-muted">
          We could not load your hearts.{' '}
          <button type="button" onClick={hearts.reload} className={textLink}>
            Try again
          </button>
        </p>
      )}
      {hearts.status === 'ready' && hearts.data.length === 0 && (
        <p className="text-body text-ink-muted">
          No hearts yet. Tap the heart on a{' '}
          <Link to="/coming-soon" className={textLink}>
            Coming soon
          </Link>{' '}
          piece and it shows here, on every device you sign in on.
        </p>
      )}
      {hearts.status === 'ready' && hearts.data.length > 0 && (
        <ul className="flex flex-col gap-2">
          {hearts.data.map((h) => (
            <li key={h.slug}>
              <Link
                to={'/product/' + encodeURIComponent(h.slug)}
                className="flex min-h-16 items-center gap-4 rounded-xl p-2 transition-colors duration-fast ease-out-drakon hover:bg-field"
              >
                {h.thumb ? (
                  <img src={h.thumb} alt="" width={48} height={48} loading="lazy" className="size-12 shrink-0 rounded-lg object-cover" />
                ) : (
                  <span aria-hidden="true" className="size-12 shrink-0 rounded-lg bg-field" />
                )}
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="text-body text-ink-strong wrap-anywhere">{h.name}</span>
                  <span className="text-label text-ink-muted">{statusText[h.status] ?? ''}</span>
                </span>
                <HeartIcon size={18} filled className="shrink-0 text-ink-strong" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
