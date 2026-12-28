import { Link, useSearchParams } from 'react-router'
import { AdminPageHeader } from '../../core/AdminLayout'
import { AdminPanel, StatTile } from '../../core/adminUi'
import { ChipButton } from '../../../components/ui/Chip'
import { Loaded } from '../../../components/ui/LoadState'
import { inlineLink } from '../../../components/ui/styles'
import { getFunnel, getInsights, getShares, getSpeed } from '../../core/adminApi'
import { formatDateTime } from '../../../lib/dates'
import { countOf } from '../../../lib/text'
import { useApi } from '../../../lib/useApi'
import type { BoardRow, Funnel, Insights, InsightsKey, Shares, Speed } from '../../core/types'
import { dayLabel } from './reportRange'
import { barWidth, change, deviceLabel, duration, goalText, lcpVerdict, pageLabel, seconds, shiftVerdict, sourceLabel, stepPct, verdictText } from './insightsText'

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
        <FunnelPanel days={days} />
        <SharesPanel />
        <SpeedPanel />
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

// From a visit to a heart, and to a friend's heart: where people stop.
function FunnelPanel({ days }: { days: number }) {
  const funnel = useApi(`admin:funnel:${days}`, () => getFunnel(days))
  return (
    <AdminPanel id="funnel-h" title="From visit to heart" aside={`Last ${days} days`}>
      <Loaded state={funnel}>{(data) => <FunnelView f={data} />}</Loaded>
    </AdminPanel>
  )
}

function FunnelView({ f }: { f: Funnel }) {
  const st = f.steps
  const pctOf = (pct: string, of: string) => (pct ? `${pct} of ${of}` : '')
  const steps: { label: string; n: number | null; hint: string; pct: string }[] = [
    { label: 'Visitors', n: st.visitors, hint: 'opened the shop', pct: '' },
    { label: 'Product views', n: st.productViews, hint: 'product pages opened', pct: '' },
    { label: 'Hearts', n: st.hearts, hint: 'new hearts', pct: pctOf(stepPct(st.hearts, st.productViews), 'views') },
    { label: 'Shares', n: st.shares, hint: 'share buttons tapped', pct: '' },
    { label: 'Friends opened', n: st.friendVisits, hint: 'a shared link', pct: '' },
    {
      label: 'Hearts from friends',
      n: st.friendHearts,
      hint: 'friends who filled it',
      pct: pctOf(stepPct(st.friendHearts, st.friendVisits), 'friends who opened'),
    },
  ]
  return (
    <div className="flex flex-col gap-6">
      {!f.configured && <p className="text-body text-ink-muted">Visits need visit counting (ANALYTICS_* on Render).</p>}
      {f.error && <p className="text-body text-ink-muted">{f.error}</p>}
      <ol className="grid gap-4 sm:grid-cols-3 lg:grid-cols-6">
        {steps.map((x) => (
          <li key={x.label} className="flex flex-col gap-1 rounded-2xl border border-line p-4">
            <span className="text-label text-ink-muted">{x.label}</span>
            <span className="text-heading-3 text-ink-strong tabular-nums">{x.n === null ? '–' : x.n}</span>
            <span className="text-caption text-ink-subtle">{x.hint}</span>
            {x.pct && <span className="text-caption text-ink-muted">{x.pct}</span>}
          </li>
        ))}
      </ol>

      {f.products.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full min-w-120 text-left text-body">
            <caption className="pb-2 text-left text-label text-ink-muted">Per product</caption>
            <thead className="text-label text-ink-muted">
              <tr>
                <th className="py-2 pr-4 font-normal">Product</th>
                <th className="py-2 pr-4 font-normal">Views</th>
                <th className="py-2 pr-4 font-normal">Hearts</th>
                <th className="py-2 pr-4 font-normal">Shares</th>
                <th className="py-2 font-normal">Hearts from friends</th>
              </tr>
            </thead>
            <tbody>
              {f.products.map((p) => (
                <tr key={p.slug} className="border-t border-line">
                  <td className="py-3 pr-4 text-ink-strong">{p.name}</td>
                  <td className="py-3 pr-4 tabular-nums">{p.views}</td>
                  <td className="py-3 pr-4 tabular-nums">
                    {p.hearts}
                    {p.ratePct !== null && <span className="block text-caption text-ink-subtle">{p.ratePct}% of views</span>}
                  </td>
                  <td className="py-3 pr-4 tabular-nums">{p.shares}</td>
                  <td className="py-3 tabular-nums">{p.friendHearts}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {f.sources.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full min-w-120 text-left text-body">
            <caption className="pb-2 text-left text-label text-ink-muted">Which sources bring hearts</caption>
            <thead className="text-label text-ink-muted">
              <tr>
                <th className="py-2 pr-4 font-normal">Came from</th>
                <th className="py-2 pr-4 font-normal">Visitors</th>
                <th className="py-2 font-normal">Hearts</th>
              </tr>
            </thead>
            <tbody>
              {f.sources.map((x) => (
                <tr key={x.key} className="border-t border-line">
                  <td className="py-3 pr-4 text-ink-strong">{sourceLabel(x.key)}</td>
                  <td className="py-3 pr-4 tabular-nums">{x.visitors}</td>
                  <td className="py-3 tabular-nums">
                    {f.error ? '–' : x.hearts}
                    {x.ratePct !== null && !f.error && (
                      <span className="block text-caption text-ink-subtle">{x.ratePct} per 100 visitors</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-caption text-ink-subtle">
        Hearts in the first row and per product are the real list. Hearts per source are taps counted by the website, so a
        heart taken back and given again counts twice there. A heart belongs to the last site or link that brought the
        visitor.
      </p>
    </div>
  )
}

function SharesPanel() {
  const shares = useApi('admin:shares', getShares)
  return (
    <AdminPanel id="shares-h" title="Shared by visitors" aside="Last 30 days">
      <Loaded state={shares}>{(data) => <ShareRows s={data} />}</Loaded>
    </AdminPanel>
  )
}

function ShareRows({ s }: { s: Shares }) {
  if (!s.configured) return <p className="text-body text-ink-muted">Needs visit counting (ANALYTICS_* on Render).</p>
  if (s.error) return <p className="text-body text-ink-muted">{s.error}</p>
  if (s.products.length === 0)
    return (
      <p className="text-body text-ink-muted">
        No shares yet. After a heart, the product page now asks the visitor to send it to a friend.
      </p>
    )
  const t = s.totals
  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-3">
        <StatTile label="Shares" value={String(t.shares)} />
        <StatTile label="Friends who opened" value={String(t.visits)} />
        <StatTile label="Hearts from friends" value={String(t.hearts)} />
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-120 text-left text-body">
          <thead className="text-label text-ink-muted">
            <tr>
              <th className="py-2 pr-4 font-normal">Product</th>
              <th className="py-2 pr-4 font-normal">Shares</th>
              <th className="py-2 pr-4 font-normal">Friends opened</th>
              <th className="py-2 font-normal">Hearts from friends</th>
            </tr>
          </thead>
          <tbody>
            {s.products.map((p) => (
              <tr key={p.slug} className="border-t border-line">
                <td className="py-3 pr-4 text-ink-strong">{p.name}</td>
                <td className="py-3 pr-4 tabular-nums">
                  {p.shares}
                  {p.shares > 0 && (
                    <span className="block text-caption text-ink-subtle">
                      WhatsApp {p.by.whatsapp} · apps {p.by.apps} · link {p.by.copy}
                    </span>
                  )}
                </td>
                <td className="py-3 pr-4 tabular-nums">{p.visits}</td>
                <td className="py-3 tabular-nums">
                  {p.hearts}
                  <span className="block text-caption text-ink-subtle">of {countOf(p.heartsAll, 'heart')} in all</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-caption text-ink-subtle">
        Counted from the share buttons on product pages. A shared link only says how it was shared, never who shared it.
      </p>
    </div>
  )
}

// How fast the shop opened on visitors' own phones and computers: the
// website measures the first page of each visit (Largest Contentful Paint =
// the main picture or heading showing; layout shift = the page jumping).
function SpeedPanel() {
  const speed = useApi('admin:speed', getSpeed)
  return (
    <AdminPanel id="speed-h" title="Speed on visitors’ own devices" aside="Last 7 days">
      <Loaded state={speed}>{(data) => <SpeedRows s={data} />}</Loaded>
    </AdminPanel>
  )
}

function SpeedRows({ s }: { s: Speed }) {
  if (!s.configured) return <p className="text-body text-ink-muted">Needs visit counting (ANALYTICS_* on Render).</p>
  if (s.error) return <p className="text-body text-ink-muted">{s.error}</p>
  if (s.devices.length === 0)
    return <p className="text-body text-ink-muted">Nothing measured yet. It starts with the next visits after this update.</p>
  return (
    <div className="flex flex-col gap-4">
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {s.devices.map((d) => (
          <li key={d.device} className="flex flex-col gap-1 rounded-2xl border border-line p-4">
            <span className="text-label text-ink-muted">
              {deviceLabel(d.device)} · {countOf(d.visits, 'visit')}
            </span>
            <span className="text-heading-3 text-ink-strong tabular-nums">{seconds(d.lcpMs)}</span>
            <span className="text-caption text-ink-subtle">
              {verdictText[lcpVerdict(d.lcpMs)]}: 3 of 4 visits saw the page within this. {d.goodPct}% within 2.5 s.
            </span>
            <span className="text-caption text-ink-subtle">
              Page jumping while loading: {verdictText[shiftVerdict(d.shift)].toLowerCase()} ({(d.shift / 1000).toFixed(2)})
            </span>
          </li>
        ))}
      </ul>
      <p className="text-caption text-ink-subtle">
        Measured on the visitor&apos;s own device and connection, for the first page of a visit. Under 2.5 s is fast
        (Google&apos;s line); over 4 s, many people leave before they see a product.
      </p>
    </div>
  )
}
