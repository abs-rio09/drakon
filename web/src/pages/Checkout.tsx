import type { ReactNode, SubmitEvent } from 'react'
import { Link } from 'react-router'
import { LoadError, Loading } from '../components/ui/LoadState'
import { PageMeta } from '../components/ui/PageMeta'
import { container, panel, primaryButton } from '../components/ui/styles'
import { useCartQuote } from '../features/cart/cartItems'
import { splitItems } from '../features/cart/quoteLines'
import { findDistrict, needsAreaChoice, selectedArea } from '../features/checkout/validation'
import { useSite } from '../features/site/SiteContext'
import { getZone, moreForFreeDelivery } from '../lib/delivery'
import { browse } from '../lib/launch'
import type { Quote, QuoteItem } from '../lib/types'
import { FORM_ID, OrderSummary, PaymentSection, PlaceOrderBar, SummaryLink } from './checkout/CheckoutParts'
import { ContactSection } from './checkout/ContactSection'
import { DeliverySection } from './checkout/DeliverySection'
import { GiftSection } from './checkout/GiftSection'
import { focusField, useCheckoutForm, type CheckoutFields } from './checkout/useCheckoutForm'
import { usePlaceOrder } from './checkout/usePlaceOrder'

// /checkout — the form and the order summary, from Checkout.dc.html.
//
// Where things are (all in pages/checkout/):
//   useCheckoutForm.ts   what the buyer typed, and which messages show
//   usePlaceOrder.ts     sending the order, and what happens after
//   ContactSection, DeliverySection, GiftSection   the parts of the form
//   CheckoutParts.tsx    small parts: summary card, buttons, payment
//
// The server decides every price; this page only shows them.

export default function Checkout() {
  const { delivery } = useSite()
  const fields = useCheckoutForm()
  const area = selectedArea(delivery, fields.form)
  // The server prices the cart and the delivery for the chosen area.
  const priced = useCartQuote(area?.id)
  const quote = priced.status === 'empty' ? undefined : priced.quote

  if (!quote && priced.status === 'error') {
    return (
      <Frame>
        <LoadError error={priced.error} onRetry={priced.retry} />
      </Frame>
    )
  }
  if (!quote && priced.status === 'loading') {
    return (
      <Frame>
        <Loading label="Checking prices and stock" />
      </Frame>
    )
  }

  const { items, unavailable } = quote ? splitItems(quote) : { items: [], unavailable: [] }
  if (!quote || items.length === 0) return <NothingToOrder soldOut={unavailable.length > 0} />

  return (
    <CheckoutView
      fields={fields}
      areaId={area?.id}
      quote={quote}
      items={items}
      // The shown quote may be for the previous area while the new one loads.
      quoteIsCurrent={priced.status === 'ready' && (quote.delivery?.areaId ?? undefined) === area?.id}
      quoteFailed={priced.status === 'error' ? priced : undefined}
      refreshQuote={priced.refresh}
    />
  )
}

function Frame({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div className={container + className}>
      <PageMeta title="Checkout: Drakon" noindex />
      {children}
    </div>
  )
}

// soldOut: there are pieces in the cart, but none can be bought. The cart
// page says why for each one and lets the buyer remove it. That is not an
// empty cart.
function NothingToOrder({ soldOut }: { soldOut: boolean }) {
  return (
    <Frame className=" flex flex-col items-center gap-6 py-24 text-center">
      <h1 className="text-heading-2 text-ink-strong">{soldOut ? 'Your items are not available' : 'Your cart is empty'}</h1>
      <p className="max-w-text text-body text-ink-muted">
        {soldOut ? 'Nothing in your cart can be ordered right now.' : 'Add something to your cart first, then come back here.'}
      </p>
      <Link to={soldOut ? '/cart' : browse.href} className={primaryButton}>
        {soldOut ? 'See your cart' : 'Browse products'}
      </Link>
    </Frame>
  )
}

type CheckoutViewProps = {
  fields: CheckoutFields
  areaId?: number // the chosen delivery area; undefined until it is chosen
  quote: Quote
  items: QuoteItem[]
  quoteIsCurrent: boolean
  // The last price check failed (bad connection), so the shown quote is old
  // and "Place order" stays off until a retry works.
  quoteFailed?: { error: Error; retry: () => void }
  refreshQuote: () => void
}

function CheckoutView({ fields, areaId, quote, items, quoteIsCurrent, quoteFailed, refreshQuote }: CheckoutViewProps) {
  const { settings, delivery } = useSite()
  const { form, firstProblem } = fields
  const order = usePlaceOrder({ onFieldErrors: fields.showServerErrors, onCartChanged: refreshQuote })

  // Every amount comes from the server's quote.
  const subtotal = quote.subtotalPaisa
  const priced = quoteIsCurrent ? quote.delivery : null
  const charge = priced
    ? { paisa: priced.chargePaisa, zoneName: getZone(delivery, priced.zoneCode)?.name ?? priced.zoneCode, free: priced.freeDelivery }
    : undefined
  const total = priced && quote.totalPaisa !== null ? quote.totalPaisa : subtotal
  const problems = quote.problems.filter((p) => p.code !== 'UNKNOWN_VARIANT')
  const canOrder = problems.length === 0 && quoteIsCurrent && !order.placing
  const chooseArea = needsAreaChoice(findDistrict(delivery, form.district)) ? `Choose where in ${form.district}` : 'Choose your district'

  function onSubmit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault()
    if (order.placing) return // a second tap while the first order is being sent
    fields.showAllErrors()
    order.clearError()
    if (firstProblem) focusField(firstProblem)
    else if (areaId !== undefined && canOrder) void order.place(form, areaId, fields.requestKey)
  }

  return (
    <Frame className=" flex flex-col gap-10 pt-14 pb-0 lg:pb-32">
      <div className="flex flex-col gap-2">
        <h1 className="text-heading-2 text-ink-strong sm:text-heading-1">Checkout</h1>
        <p className="text-body-lg text-ink-muted">No account needed. Pay in cash when your order arrives.</p>
      </div>

      <SummaryLink items={items} totalPaisa={total} />

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-10 lg:grid-cols-[minmax(0,1fr)_420px] lg:gap-20">
        <form
          id={FORM_ID}
          noValidate
          onSubmit={onSubmit}
          aria-label="Checkout details"
          aria-busy={order.placing}
          className={panel + ' px-6 py-2 sm:px-10'}
        >
          <ContactSection fields={fields} />
          <DeliverySection fields={fields} charge={charge} quoteFailed={quoteFailed}>
            <GiftSection fields={fields} totalPaisa={total} />
          </DeliverySection>
          <PaymentSection />

          {/* Messages after "Place order" */}
          <div role="status" aria-live="polite" className="empty:hidden border-t border-line py-6">
            {order.error ? (
              <p className="text-label font-normal text-danger-text">{order.error}</p>
            ) : (
              fields.submitted &&
              firstProblem && (
                <p className="text-label font-normal text-danger-text">
                  Some details need fixing. The first one is selected for you.
                </p>
              )
            )}
          </div>
        </form>

        <OrderSummary
          items={items}
          problems={problems}
          subtotal={subtotal}
          total={total}
          zoneLabel={charge?.zoneName ?? chooseArea}
          deliveryPaisa={charge?.paisa}
          moreForFree={priced ? moreForFreeDelivery(delivery, priced.zoneCode, subtotal) : null}
          isGift={form.isGift}
          codConfirmHours={settings.codConfirmHours}
          canOrder={canOrder}
          placing={order.placing}
        />
      </div>

      <PlaceOrderBar totalPaisa={total} deliveryKnown={charge !== undefined} disabled={!canOrder} placing={order.placing} />
    </Frame>
  )
}
