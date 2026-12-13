import { Link, useSearchParams } from 'react-router'
import { AdminPageHeader } from '../../core/AdminLayout'
import { AdminPanel, StatTile } from '../../core/adminUi'
import { ChipButton } from '../../../components/ui/Chip'
import { Loaded } from '../../../components/ui/LoadState'
import { inlineLink } from '../../../components/ui/styles'
import { getInsights } from '../../core/adminApi'
import { formatDateTime } from '../../../lib/dates'
import { countOf } from '../../../lib/text'
import { useApi } from '../../../lib/useApi'
import type { BoardRow, Insights, InsightsKey } from '../../core/types'
import { dayLabel } from './reportRange'
import { barWidth, change, deviceLabel, duration, goalText, pageLabel, sourceLabel } from './insightsText'

const periods = [7, 30, 90] as const

// /admin/insights: who visits, how long they stay, and which Coming soon
// product people want most. Visits are counted by the website itself
// (no cookies, no IP); the sweep copies them here about once an hour.
export default function AdminInsights() {
  const [params, setParams] = useSearchParams()
  const days = Number(params.get('days')) || 7
  const insights = useApi(`admin:insights:${days}`, () => getInsights(days))

  return (
    <>
      <AdminPageHeader
        title="Business"
        intro="Visitors, time on the site, and which product people want most. Counted without cookies; updated about once an hour."
      />
      <div className="flex flex-col gap-8">
        <ul aria-label="Period" className="flex flex-wrap gap-2 py-1">
          {periods.map((d) => (
            <li key={d}>
              <ChipButton pressed={d === days} onClick={() => setParams({ days: String(d) })}>
                {`Last ${d} days`}
              </ChipButton>
            </li>
          ))}
        </ul>
        <Loaded state={insights}>{(data) => <Page r={data} />}</Loaded>
      </div>
    </>
  )
}

function Page({ r }: { r: Insights }) {
  return (
    <>
      {!r.configured && (
        <p role="status" className="rounded-2xl border border-line bg-surface-raised p-5 text-body text-ink-muted">
          Visit counting is not switched on for the API yet, so only interest numbers are shown. Add
          ANALYTICS_ACCOUNT_ID and ANALYTICS_API_TOKEN on Render (docs/deploy.md, “Visitor counter”).
        </p>
      )}
      <section aria-label="Totals" className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatTile label="Visitors" value={String(r.totals.visitors)} hint={`${change(r.totals.visitors, r.previous.visitors)} vs the period before`} />
        <StatTile label="Page views" value={String(r.totals.views)} hint={`${change(r.totals.views, r.previous.views)} vs the period before`} />
        <StatTile label="Time per visitor" value={duration(r.totals.avgTimeMs)} hint="Only while the page was on screen" />
        <StatTile label="Scrolled" value={`${r.totals.avgScroll}%`} hint="How far down a page, on average" />
      </section>

      <Board rows={r.board} />

      <div className="grid gap-8 lg:grid-cols-2">
        <AdminPanel id="days-h" title="Visitors per day">
          <Bars
            rows={r.days.map((d) => ({ key: d.date, label: dayLabel(d.date), value: d.visitors, note: `${d.views} views` }))}
            empty="No visits yet."
          />
        </AdminPanel>
        <AdminPanel id="src-h" title="Where visitors come from" aside="First page of a visit">
          <Bars rows={keyed(r.sources, sourceLabel)} empty="No visits yet." />
        </AdminPanel>
        <AdminPanel id="pages-h" title="Most viewed pages" aside="Time is per view">
          <Bars
            rows={r.pages.map((p) => ({ key: p.key, label: pageLabel(p.key), value: p.views, note: duration(p.avgTimeMs) }))}
            empty="No visits yet."
          />
        </AdminPanel>
        <AdminPanel id="where-h" title="Devices and cities">
          <div className="flex flex-col gap-6">
            <Bars rows={keyed(r.devices, deviceLabel)} empty="No visits yet." />
            <Bars rows={keyed(r.cities, (k) => k || 'Unknown')} empty="" />
          </div>
        </AdminPanel>
      </div>

      <p className="text-caption text-ink-subtle">
        {r.updatedAt ? `Visits last copied ${formatDateTime(r.updatedAt)}.` : 'Visits have not been copied yet.'} A
        visitor is a browser&apos;s first page of a day, so one person on a phone and a computer counts twice.
      </p>
    </>
  )
}

function keyed(rows: InsightsKey[], label: (key: string) => string) {
  return rows.map((k) => ({ key: k.key, label: label(k.key), value: k.views, note: `${k.views} views` }))
}

type BarRow = { key: string; label: string; value: number; note: string }

// Plain HTML bars: the width is the share of the biggest row.
function Bars({ rows, empty }: { rows: BarRow[]; empty: string }) {
  if (rows.length === 0) return empty ? <p className="text-body text-ink-muted">{empty}</p> : null
  const max = Math.max(...rows.map((r) => r.value))
  return (
    <ul className="flex flex-col gap-3">
      {rows.map((r) => (
        <li key={r.key} className="grid grid-cols-[minmax(0,8rem)_minmax(0,1fr)_auto] items-center gap-3">
          <span className="truncate text-body text-ink-strong" title={r.label}>
            {r.label}
          </span>
          <span className="h-2 rounded-full bg-field" aria-hidden="true">
            <span className="block h-2 rounded-full bg-ink-muted" style={{ width: `${barWidth(r.value, max)}%` }} />
          </span>
          <span className="text-caption text-ink-subtle tabular-nums">{r.note}</span>
        </li>
      ))}
    </ul>
  )
}

// The race to each product's interest goal (the launch rule: about 100
// interested means about 10 buyers, so a first batch of about 30).
function Board({ rows }: { rows: BoardRow[] }) {
  return (
    <AdminPanel id="board-h" title="Which product people want most" aside="All time">
      {rows.length === 0 ? (
        <p className="text-body text-ink-muted">
          No Coming soon products yet.{' '}
          <Link to="/admin/products?status=COMING_SOON" className={inlineLink}>
            Show one as Coming soon
          </Link>
        </p>
      ) : (
        <ol className="flex flex-col divide-y divide-line">
          {rows.map((b) => (
            <li key={b.id} className="flex flex-col gap-2 py-4 first:pt-0 last:pb-0">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <Link to={`/admin/products/${b.id}`} className="text-body text-ink-strong hover:underline">
                  {b.name}
                </Link>
                <span className="text-body text-ink-strong tabular-nums">
                  {b.interested} / {b.goal}
                </span>
              </div>
              <span className="h-2 rounded-full bg-field" aria-hidden="true">
                <span className="block h-2 rounded-full bg-ink-muted" style={{ width: `${Math.min(100, barWidth(b.interested, b.goal))}%` }} />
              </span>
              <span className="text-caption text-ink-subtle">
                {goalText(b.daysToGoal)}
                {b.last7 > 0 && ` · ${countOf(b.last7, 'tap')} this week`}
                {b.ratePct !== null && ` · ${b.ratePct} interested per 100 page views`}
              </span>
            </li>
          ))}
        </ol>
      )}
    </AdminPanel>
  )
}
