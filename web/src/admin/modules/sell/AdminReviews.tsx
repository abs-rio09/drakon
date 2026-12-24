import { Link, useSearchParams } from 'react-router'
import { AdminPageHeader } from '../../core/AdminLayout'
import { getReviews, setReviewStatus } from '../../core/adminApi'
import { AdminPanel } from '../../core/adminUi'
import type { AdminReview, ReviewStatus } from '../../core/types'
import { useAction } from '../../core/useAction'
import { useAutoRefresh } from '../../core/useAutoRefresh'
import { AlertIcon } from '../../../components/icons'
import { Stars } from '../../../components/review/Stars'
import { ChipButton } from '../../../components/ui/Chip'
import { Loaded } from '../../../components/ui/LoadState'
import { button, ghostButton, textLink } from '../../../components/ui/styles'
import { formatDateTime } from '../../../lib/dates'
import { useApi } from '../../../lib/useApi'

// /admin/reviews: comments and reviews visitors wrote on product pages
// (no account needed). Nothing is public until "Make public" here. The
// words themselves cannot be edited, only shown or hidden.

const filters: { value: ReviewStatus; label: string; empty: string }[] = [
  { value: 'PENDING', label: 'Waiting', empty: 'Nothing is waiting for you.' },
  { value: 'PUBLISHED', label: 'Public', empty: 'Nothing is public yet.' },
  { value: 'HIDDEN', label: 'Hidden', empty: 'Nothing is hidden.' },
]

export default function AdminReviews() {
  const [params, setParams] = useSearchParams()
  const filter = filters.find((f) => f.value === params.get('status')) ?? filters[0]
  const list = useApi(`admin:reviews:${filter.value}`, () => getReviews(filter.value))
  useAutoRefresh(() => list.refresh(), 120_000)

  return (
    <>
      <AdminPageHeader
        title="Reviews"
        intro="Comments and reviews from product pages. Visitors see one only after you make it public."
      />
      <Loaded state={list}>
        {(data) => (
          <AdminPanel id="reviews-h" title={filter.label} aside="Newest first">
            <ul aria-label="Show" className="flex flex-wrap gap-2">
              {filters.map((f) => (
                <li key={f.value}>
                  <ChipButton pressed={f === filter} onClick={() => setParams(f === filters[0] ? {} : { status: f.value })}>
                    {f.label} ({data.counts[f.value]})
                  </ChipButton>
                </li>
              ))}
            </ul>
            {data.reviews.length === 0 ? (
              <p className="text-body text-ink-muted">{filter.empty}</p>
            ) : (
              <ul className="flex flex-col divide-y divide-line">
                {data.reviews.map((r) => (
                  <ReviewRow key={r.id} r={r} onChanged={list.refresh} />
                ))}
              </ul>
            )}
          </AdminPanel>
        )}
      </Loaded>
    </>
  )
}

function ReviewRow({ r, onChanged }: { r: AdminReview; onChanged: () => void }) {
  const { busy, error, run } = useAction()
  async function move(status: 'PUBLISHED' | 'HIDDEN') {
    if (await run(() => setReviewStatus(r.id, status))) onChanged()
  }

  return (
    <li className="flex flex-col gap-3 py-5 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <span className="text-body font-medium text-ink-strong wrap-anywhere">{r.name}</span>
        <span className="text-caption text-ink-subtle">{formatDateTime(r.createdAt)}</span>
      </div>
      {r.rating !== null && <Stars rating={r.rating} />}
      <p className="text-body whitespace-pre-line text-ink wrap-anywhere">{r.message}</p>
      <p className="text-label font-normal text-ink-muted">
        On{' '}
        <Link to={`/product/${r.productSlug}#reviews`} target="_blank" className={textLink}>
          {r.productName}
        </Link>
      </p>
      <div className="flex flex-wrap items-center gap-3">
        {r.status !== 'PUBLISHED' && (
          <button type="button" disabled={busy} onClick={() => move('PUBLISHED')} className={button('secondary')}>
            Make public
          </button>
        )}
        {r.status !== 'HIDDEN' && (
          <button type="button" disabled={busy} onClick={() => move('HIDDEN')} className={ghostButton + ' min-h-11 min-w-11 px-2'}>
            Hide
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="flex items-start gap-2 text-label font-normal text-danger-text">
          <AlertIcon size={16} className="mt-0.5 shrink-0" />
          {error.message}
        </p>
      )}
    </li>
  )
}
