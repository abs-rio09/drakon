import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { button, inlineLink, panel } from '../../components/ui/styles'
import { formatTaka } from '../../lib/money'
import type { Problem, QuoteItem } from '../../lib/types'
import { countOf } from '../../lib/text'

// Small parts of the checkout page: the delivery line, form sections,
// choice cards, the payment section, the Place order button and the order
// summary card. They only draw what they are given.

// The form's id: the Place order button can sit outside the form (in the
// summary and the phone bar), so form={FORM_ID} connects it to the form.
export const FORM_ID = 'checkout-form'

// The delivery charge, shown right under the district so the buyer sees it
// change as they choose. Screen readers hear the new charge too (aria-live).
type DeliveryStatusProps = {
  district: string
  hasChoice: boolean
  chargePaisa: number | undefined
  zoneName: string | undefined
  free: boolean
  failed: boolean // the price check failed; the page shows Try again
}

export function DeliveryStatus({ district, hasChoice, chargePaisa, zoneName, free, failed }: DeliveryStatusProps) {
  // Keep every message to one line on a 375px phone, so the form below
  // does not jump when the message changes.
  let text = 'Pick a district to see the delivery charge.'
  if (chargePaisa !== undefined) text = free ? `Free delivery, ${zoneName}.` : `Delivery charge: ${formatTaka(chargePaisa)}, ${zoneName}.`
  else if (district !== '' && hasChoice) text = `Pick where in ${district} to see the charge.`
  else if (district !== '') text = failed ? 'Delivery charge not checked yet.' : 'Checking the delivery charge…'
  return (
    <span aria-live="polite" className="tabular-nums">
      {text}
    </span>
  )
}

export function FormSection({ number, title, id, children }: { number: number; title: string; id: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-6 border-line py-8 not-first:border-t">
      <h2 id={id} className="flex items-center gap-4 text-heading-3 text-ink-strong">
        <span
          aria-hidden="true"
          className="grid size-7 place-items-center rounded-full border border-line-strong text-caption font-medium text-ink"
        >
          {number}
        </span>
        {title}
      </h2>
      {children}
    </section>
  )
}

// A bordered card around a radio button. Selected: bone edge and field fill.
export function ChoiceCard({ checked, children }: { checked: boolean; children: ReactNode }) {
  return (
    <label
      className={
        'flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition-colors duration-fast ease-out-drakon has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus ' +
        (checked ? 'border-ink-strong bg-field' : 'border-line-strong hover:border-ink-muted')
      }
    >
      {children}
    </label>
  )
}

// Part 3 of the checkout. Cash on Delivery is the only way to pay for now.
export function PaymentSection() {
  return (
    <FormSection number={3} title="Payment" id="s-payment">
      <ChoiceCard checked>
        <input
          type="radio"
          name="payment"
          value="cod"
          checked
          readOnly
          className="mt-0.5 size-4.5 shrink-0 accent-ink-strong"
        />
        <span className="flex flex-col">
          <span className="text-body font-medium text-ink-strong">Cash on Delivery</span>
          <span className="text-caption text-ink-subtle">Pay the courier in cash when your order arrives.</span>
        </span>
      </ChoiceCard>
    </FormSection>
  )
}

// The one main action of the page. It sits outside the <form> (in the
// summary and the phone bar), so form={FORM_ID} connects it to the form.
export function PlaceOrderButton({ block = false, disabled, placing }: { block?: boolean; disabled: boolean; placing: boolean }) {
  return (
    <button
      type="submit"
      form={FORM_ID}
      disabled={disabled}
      className={button('primary', 'lg') + (block ? ' w-full' : '')}
    >
      {placing ? 'Placing your order…' : 'Place order (Cash on Delivery)'}
    </button>
  )
}

type OrderSummaryProps = {
  items: QuoteItem[]
  problems: Problem[]
  subtotal: number
  total: number
  zoneLabel: string
  deliveryPaisa?: number
  // Paisa still missing for free delivery in the chosen zone (rule 6), or null.
  moreForFree: number | null
  isGift: boolean
  codConfirmHours: number
  canOrder: boolean
  placing: boolean
}

export function OrderSummary(props: OrderSummaryProps) {
  const { items, problems, subtotal, total, zoneLabel, deliveryPaisa, moreForFree, isGift, codConfirmHours, canOrder, placing } = props
  return (
    <aside
      id="summary"
      aria-label="Order summary"
      className={panel + ' flex scroll-mt-24 flex-col gap-5 p-6 sm:p-8 lg:sticky lg:top-8'}
    >
      <h2 className="text-heading-3 text-ink-strong">Your order</h2>
      <ul className="flex flex-col gap-4">
        {items.map((item) => (
          <li key={item.variantId} className="flex items-center gap-4">
            <img src={item.thumb} alt="" width={240} height={240} loading="lazy" decoding="async" className="size-16 shrink-0 rounded-lg bg-field object-cover" />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-body text-ink-strong">{item.productName}</span>
              <span className="text-caption text-ink-muted tabular-nums">
                {item.variantName}, qty {item.qty}
              </span>
              {item.problem && <span className="text-caption text-danger-text">{item.problem.message}</span>}
            </span>
            <span className="text-body font-medium text-ink-strong tabular-nums">{formatTaka(item.lineTotalPaisa)}</span>
          </li>
        ))}
      </ul>
      {problems.length > 0 && (
        <p role="alert" className="text-label font-normal text-danger-text">
          Some items need a change before you can order.{' '}
          <Link to="/cart" className={inlineLink}>
            Fix them in your cart
          </Link>
          .
        </p>
      )}

      <dl className="flex flex-col gap-3 border-t border-line pt-5">
        <div className="flex justify-between gap-4">
          <dt className="text-body text-ink-muted">Subtotal</dt>
          <dd className="text-body font-medium text-ink-strong tabular-nums">{formatTaka(subtotal)}</dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="flex flex-col">
            <span className="text-body text-ink-muted">Delivery</span>
            <span className="text-caption text-ink-subtle">{zoneLabel}</span>
          </dt>
          <dd className="text-body text-ink-strong tabular-nums">
            {deliveryPaisa === undefined ? <span aria-label="not set yet">—</span> : deliveryPaisa === 0 ? 'Free' : formatTaka(deliveryPaisa)}
          </dd>
        </div>
      </dl>
      {moreForFree !== null && deliveryPaisa !== undefined && deliveryPaisa > 0 && (
        <p className="-mt-2 text-caption text-ink-subtle tabular-nums">Add {formatTaka(moreForFree)} more for free delivery.</p>
      )}

      <div className="flex items-baseline justify-between gap-4 border-t border-line pt-6">
        <span className="flex flex-col">
          <span className="text-body font-medium text-ink-strong">Pay on delivery</span>
          {deliveryPaisa === undefined && <span className="text-caption text-ink-subtle">Delivery not added yet</span>}
        </span>
        <span className="text-price-lg text-ink-strong tabular-nums">{formatTaka(total)}</span>
      </div>

      {isGift && (
        <p className="text-caption text-ink-muted">
          This is a gift. The receiver pays the courier in cash when it arrives.
        </p>
      )}

      <div className="hidden flex-col gap-3 lg:flex">
        <PlaceOrderButton block disabled={!canOrder} placing={placing} />
      </div>

      <div className="flex flex-col gap-3 border-t border-line pt-6 text-caption text-ink-subtle">
        <p>
          We call you within {countOf(codConfirmHours, 'hour')} to confirm. Orders we cannot confirm are cancelled
          automatically.
        </p>
        <p>
          The final total is checked by our server when you order. By ordering you agree to our{' '}
          <Link to="/policies/terms" className={inlineLink}>
            Terms
          </Link>{' '}
          and{' '}
          <Link to="/policies/returns" className={inlineLink}>
            Return policy
          </Link>
          .
        </p>
      </div>
    </aside>
  )
}

// Phones and tablets: the total first, details at the end of the page.
export function SummaryLink({ items, totalPaisa }: { items: QuoteItem[]; totalPaisa: number }) {
  const count = items.reduce((sum, i) => sum + i.qty, 0)
  return (
    <a
      href="#summary"
      className="flex items-center justify-between gap-4 rounded-2xl border border-line bg-surface-raised px-5 py-4 lg:hidden"
    >
      <span className="flex items-center gap-3">
        <span className="flex" aria-hidden="true">
          {items.slice(0, 2).map((item, i) => (
            <img
              key={item.variantId}
              src={item.thumb}
              alt=""
              width={240}
              height={240}
              decoding="async"
              className={
                'size-10 rounded-lg border-2 border-surface-raised bg-field object-cover' + (i > 0 ? ' -ml-3' : '')
              }
            />
          ))}
        </span>
        <span className="flex flex-col">
          <span className="text-body font-medium text-ink-strong">Your order</span>
          <span className="text-caption text-ink-muted tabular-nums">{countOf(count, 'item')}, see details</span>
        </span>
      </span>
      <span className="text-price text-ink-strong tabular-nums">{formatTaka(totalPaisa)}</span>
    </a>
  )
}

// Phones and tablets: the total and the one action stay in reach.
export function PlaceOrderBar({ totalPaisa, deliveryKnown, disabled, placing }: { totalPaisa: number; deliveryKnown: boolean; disabled: boolean; placing: boolean }) {
  return (
    <div className="sticky bottom-0 z-20 -mx-4 border-t border-line bg-surface-raised px-4 py-3 sm:-mx-6 sm:px-6 lg:hidden">
      <div className="flex items-center justify-between gap-4">
        <span className="flex flex-col">
          <span className="text-caption text-ink-muted">{deliveryKnown ? 'Pay on delivery' : 'Delivery not added yet'}</span>
          <span className="text-price text-ink-strong tabular-nums">{formatTaka(totalPaisa)}</span>
        </span>
        <PlaceOrderButton disabled={disabled} placing={placing} />
      </div>
    </div>
  )
}
