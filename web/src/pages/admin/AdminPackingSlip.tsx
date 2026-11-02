import { Link, useParams } from 'react-router'
import { LogoContent } from '../../components/Logo'
import { Loaded } from '../../components/ui/LoadState'
import { button } from '../../components/ui/styles'
import { getAdminOrder } from '../../features/admin/adminApi'
import { formatPhone } from '../../features/admin/format'
import { packingSlip, type PackingSlip } from '../../features/admin/packingSlip'
import { formatTaka } from '../../lib/money'
import { useApi } from '../../lib/useApi'

// /admin/orders/:number/slip: the paper that goes in the parcel (blueprint
// part 8 step 4). Outside the admin frame, so only the slip prints. The
// white paper colours are in index.css (@media print).
export default function AdminPackingSlip() {
  const { number = '' } = useParams()
  const upper = number.toUpperCase()
  const loaded = useApi(`admin:order:${upper}`, () => getAdminOrder(upper))
  return (
    <main id="main" className="mx-auto flex max-w-form flex-col gap-6 px-4 py-8">
      <title>{`Packing slip ${upper} · DRAKON Admin`}</title>
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link to={`/admin/orders/${upper}`} className={button('secondary', 'sm')}>
          Back to the order
        </Link>
        <button type="button" onClick={() => window.print()} className={button('primary', 'sm')}>
          Print
        </button>
      </div>
      <Loaded state={loaded}>{({ order }) => <Slip slip={packingSlip(order)} />}</Loaded>
    </main>
  )
}

function Slip({ slip }: { slip: PackingSlip }) {
  return (
    <article className="packing-slip flex flex-col gap-6 rounded-2xl border border-line bg-surface-raised p-6">
      <header className="flex items-center justify-between gap-4">
        <span className="inline-flex items-center gap-2"><LogoContent /></span>
        <h1 className="text-body font-medium text-ink-strong tabular-nums">
          <span className="sr-only">Packing slip </span>
          {slip.orderNumber}
        </h1>
      </header>

      <section aria-label="Deliver to" className="flex flex-col gap-1 wrap-anywhere">
        <h2 className="text-label text-ink-muted">Deliver to</h2>
        <p className="text-body-lg text-ink-strong">{slip.shipTo.name}</p>
        <p className="text-body text-ink-strong tabular-nums">{formatPhone(slip.shipTo.phone)}</p>
        {slip.address.map((line) => (
          <p key={line} className="text-body text-ink">
            {line}
          </p>
        ))}
      </section>

      <table className="w-full text-body">
        <caption className="sr-only">Items in this parcel</caption>
        <thead>
          <tr className="border-b border-line text-left text-label text-ink-muted">
            <th scope="col" className="pb-2 font-medium">Item</th>
            <th scope="col" className="pb-2 text-right font-medium">Qty</th>
            {slip.totalPaisa !== null && <th scope="col" className="pb-2 pl-4 text-right font-medium">Amount</th>}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {slip.lines.map((line) => (
            <tr key={`${line.name}:${line.option}`}>
              <td className="py-2 text-ink-strong">
                {line.name}
                <span className="block text-caption text-ink-muted">{line.option}</span>
              </td>
              <td className="py-2 text-right align-top text-ink-strong tabular-nums">{line.qty}</td>
              {line.totalPaisa !== null && <td className="py-2 pl-4 text-right align-top text-ink-strong tabular-nums">{formatTaka(line.totalPaisa)}</td>}
            </tr>
          ))}
        </tbody>
      </table>

      {slip.totalPaisa !== null && (
        <p className="flex items-baseline justify-between gap-4 border-t border-line pt-4 text-body font-medium text-ink-strong">
          <span>Cash on Delivery, with delivery</span>
          <span className="tabular-nums">{formatTaka(slip.totalPaisa)}</span>
        </p>
      )}

      {slip.giftNote !== '' && (
        <section aria-label="Gift note" className="flex flex-col gap-1 border-t border-line pt-4">
          <h2 className="text-label text-ink-muted">A note for you</h2>
          <p className="text-body whitespace-pre-line text-ink-strong wrap-anywhere">{slip.giftNote}</p>
        </section>
      )}
    </article>
  )
}
