import { useState, type SubmitEvent } from 'react'
import { useSearchParams } from 'react-router'
import { AdminPageHeader } from '../../components/admin/AdminLayout'
import { AdminPanel, FormMessage, StatTile } from '../../components/admin/adminUi'
import { ChipButton } from '../../components/ui/Chip'
import { inputClass } from '../../components/ui/Field'
import { Loaded } from '../../components/ui/LoadState'
import { button } from '../../components/ui/styles'
import { getReport } from '../../features/admin/adminApi'
import { dayLabel, reportPresets } from '../../features/admin/reportRange'
import type { Report } from '../../features/admin/types'
import { formatTaka } from '../../lib/money'
import { useApi } from '../../lib/useApi'

const orders = (n: number) => (n === 1 ? '1 order' : `${n} orders`)

// /admin/reports: the simple sales numbers for any period (blueprint part 1).
// The period lives in the URL, so a report can be reloaded or bookmarked.
export default function AdminReports() {
  const [params, setParams] = useSearchParams()
  const [presets] = useState(() => reportPresets(new Date()))
  const standard = presets[2] // the last 30 days
  const from = params.get('from') ?? standard.from
  const to = params.get('to') ?? standard.to
  const report = useApi(`admin:report:${from}:${to}`, () => getReport(from, to))

  return (
    <>
      <AdminPageHeader title="Reports" intro="Sales are orders delivered and cash collected, by the day of delivery." />
      <div className="flex flex-col gap-8">
        <Period key={`${from}:${to}`} from={from} to={to} presets={presets} onChoose={(f, t) => setParams({ from: f, to: t })} />
        <Loaded state={report}>{(data) => <Numbers r={data} />}</Loaded>
      </div>
    </>
  )
}

function Period({
  from,
  to,
  presets,
  onChoose,
}: {
  from: string
  to: string
  presets: ReturnType<typeof reportPresets>
  onChoose: (from: string, to: string) => void
}) {
  const [first, setFirst] = useState(from)
  const [last, setLast] = useState(to)
  const wrongWay = first !== '' && last !== '' && first > last

  function onSubmit(e: SubmitEvent) {
    e.preventDefault()
    if (first !== '' && last !== '' && !wrongWay) onChoose(first, last)
  }

  return (
    <div className="flex flex-col gap-4">
      <ul aria-label="Quick periods" className="flex flex-wrap gap-2 py-1">
        {presets.map((p) => (
          <li key={p.label}>
            <ChipButton pressed={p.from === from && p.to === to} onClick={() => onChoose(p.from, p.to)}>
              {p.label}
            </ChipButton>
          </li>
        ))}
      </ul>
      <form onSubmit={onSubmit} aria-label="Report period" className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-2 text-label text-ink-muted">
          From
          <input type="date" required value={first} onChange={(e) => setFirst(e.target.value)} className={inputClass + ' w-44 scheme-dark tabular-nums'} />
        </label>
        <label className="flex flex-col gap-2 text-label text-ink-muted">
          To
          <input type="date" required value={last} onChange={(e) => setLast(e.target.value)} className={inputClass + ' w-44 scheme-dark tabular-nums'} />
        </label>
        <button type="submit" disabled={wrongWay} className={button('secondary', 'md')}>
          Show
        </button>
      </form>
      {wrongWay && <FormMessage error>The first date must not be after the last date.</FormMessage>}
    </div>
  )
}

function Numbers({ r }: { r: Report }) {
  return (
    <>
      <section aria-label="Totals" className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatTile label="Sales" value={formatTaka(r.delivered.totalPaisa)} hint={`${orders(r.delivered.orders)} delivered`} />
        <StatTile label="Refunds" value={formatTaka(r.refunds.totalPaisa)} hint={`${r.refunds.orders} recorded`} />
        <StatTile label="After refunds" value={formatTaka(r.netPaisa)} />
        <StatTile label="Delivery charges" value={formatTaka(r.deliveryPaisa)} hint="Included in sales" />
        <StatTile label="Placed" value={String(r.placed.orders)} hint={formatTaka(r.placed.totalPaisa)} />
        <StatTile label="Cancelled" value={String(r.cancelled.orders)} hint={formatTaka(r.cancelled.totalPaisa)} />
      </section>

      <div className="grid gap-8 lg:grid-cols-2">
        <AdminPanel id="top-h" title="Best sellers" aside="Without delivery">
          {r.topProducts.length === 0 ? (
            <p className="text-body text-ink-muted">Nothing was delivered in this period.</p>
          ) : (
            <ol className="flex flex-col divide-y divide-line">
              {r.topProducts.map((p) => (
                <li key={p.productId} className="flex items-baseline justify-between gap-4 py-3 first:pt-0 last:pb-0">
                  <span className="flex min-w-0 flex-col">
                    <span className="text-body text-ink-strong">{p.name}</span>
                    <span className="text-caption text-ink-subtle tabular-nums">{p.qty} sold</span>
                  </span>
                  <span className="text-body text-ink-strong tabular-nums">{formatTaka(p.totalPaisa)}</span>
                </li>
              ))}
            </ol>
          )}
        </AdminPanel>

        <AdminPanel id="days-h" title="Day by day">
          {r.days.length === 0 ? (
            <p className="text-body text-ink-muted">No deliveries in this period.</p>
          ) : (
            <table className="w-full text-body">
              <thead className="sr-only">
                <tr>
                  <th scope="col">Day</th>
                  <th scope="col">Orders delivered</th>
                  <th scope="col">Sales</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {r.days.map((d) => (
                  <tr key={d.date}>
                    <th scope="row" className="py-3 text-left font-normal text-ink-strong">
                      {dayLabel(d.date)}
                    </th>
                    <td className="py-3 text-right text-caption text-ink-subtle tabular-nums">{orders(d.orders)}</td>
                    <td className="py-3 pl-4 text-right text-ink-strong tabular-nums">{formatTaka(d.totalPaisa)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </AdminPanel>
      </div>
    </>
  )
}
