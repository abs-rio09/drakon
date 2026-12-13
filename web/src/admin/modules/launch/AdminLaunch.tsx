import { Link } from 'react-router'
import { AdminPageHeader } from '../../core/AdminLayout'
import { LimitedTag } from '../../core/adminUi'
import { getLaunch } from '../../core/adminApi'
import type { LaunchRow } from '../../core/types'
import { useAutoRefresh } from '../../core/useAutoRefresh'
import { Loaded } from '../../../components/ui/LoadState'
import { formatTaka } from '../../../lib/money'
import { useApi } from '../../../lib/useApi'
import { paceText, percentOf } from './race'

// /admin/launch: the coming-soon race. Every demo product against its goal,
// the closest first, so the owner sees which one to make next.
export default function AdminLaunch() {
  const race = useApi('admin:launch', getLaunch)
  useAutoRefresh(race.refresh, 60_000)
  return (
    <>
      <AdminPageHeader
        title="Coming soon race"
        intro="Every coming-soon product against its goal, the closest first. Open one to see who signed up and to start its first batch."
      />
      <Loaded state={race}>
        {(data) =>
          data.products.length === 0 ? (
            <p className="text-body text-ink-muted">
              No product is coming soon. Make one from a draft on its{' '}
              <Link to="/admin/products?status=DRAFT" className="text-ink-strong underline underline-offset-4">
                product page
              </Link>
              .
            </p>
          ) : (
            <ol className="flex flex-col gap-3">
              {data.products.map((p, n) => (
                <RaceRow key={p.id} row={p} place={n + 1} paceDays={data.paceDays} />
              ))}
            </ol>
          )
        }
      </Loaded>
    </>
  )
}

function priceText(p: LaunchRow) {
  if (p.minPricePaisa === 0) return 'No price yet'
  if (p.minPricePaisa === p.maxPricePaisa) return formatTaka(p.minPricePaisa)
  return `${formatTaka(p.minPricePaisa)}–${formatTaka(p.maxPricePaisa)}`
}

function RaceRow({ row, place, paceDays }: { row: LaunchRow; place: number; paceDays: number }) {
  const reached = row.interested >= row.goal
  return (
    <li>
      <Link
        to={`/admin/launch/${row.id}`}
        className="flex items-center gap-4 rounded-2xl border border-line bg-surface-raised p-4 transition-colors duration-fast hover:border-ink-subtle"
      >
        <span className="w-6 shrink-0 text-center text-label text-ink-subtle tabular-nums">{place}</span>
        {row.thumb ? (
          <img src={row.thumb} alt="" className="size-14 shrink-0 rounded-lg bg-field object-cover" />
        ) : (
          <span className="size-14 shrink-0 rounded-lg bg-field" />
        )}
        <span className="flex min-w-0 flex-1 flex-col gap-1.5">
          <span className="flex flex-wrap items-center gap-2">
            <span className="truncate text-label text-ink-strong">{row.name}</span>
            <LimitedTag limited={row.isLimited} />
            {reached && (
              <span className="rounded-full border border-ink-strong px-2 py-0.5 text-caption text-ink-strong">Goal reached</span>
            )}
          </span>
          <span className="flex items-baseline justify-between gap-3">
            <span className="text-body text-ink tabular-nums">
              {row.interested} <span className="text-ink-muted">of {row.goal}</span>
            </span>
            <span className="text-caption text-ink-subtle">{priceText(row)}</span>
          </span>
          <span aria-hidden="true" className="block h-1.5 w-full overflow-hidden rounded-full bg-field">
            <span className="block h-full rounded-full bg-ink-strong" style={{ width: `${percentOf(row.interested, row.goal)}%` }} />
          </span>
          <span className="text-caption text-ink-subtle">{paceText(row, paceDays)}</span>
        </span>
      </Link>
    </li>
  )
}
