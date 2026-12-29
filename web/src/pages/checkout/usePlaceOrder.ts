import { startTransition, useState } from 'react'
import { useNavigate } from 'react-router'
import { useCart } from '../../features/cart/useCart'
import { orderErrorText } from '../../features/checkout/orderError'
import type { CheckoutForm } from '../../features/checkout/validation'
import { rememberOrder } from '../../features/orders/recentOrders'
import { ApiError, placeOrder, type OrderRequest } from '../../lib/api'
import { clearApiCache } from '../../lib/apiCache'
import type { OrderView } from '../../lib/types'

// What the confirmation page may show right after ordering. Kept only in
// memory (router state), never saved in the browser.
export type JustPlacedState = {
  justPlaced: true
  order: OrderView
  deliverTo: { name: string; phone: string; address: string }
}

type Options = {
  // The server refused a field (a blocked phone, a note that is too long).
  onFieldErrors: (fields: Record<string, string>) => void
  // Stock or limits changed a moment ago: ask for the prices again.
  onCartChanged: () => void
}

// Sends the order (POST /api/orders). The server checks everything again
// and decides every price. On success: remember the order in this browser,
// empty the cart and open the confirmation page.
export function usePlaceOrder({ onFieldErrors, onCartChanged }: Options) {
  const cart = useCart()
  const navigate = useNavigate()
  const [placing, setPlacing] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function place(form: CheckoutForm, deliveryAreaId: number, requestKey: string) {
    setPlacing(true)
    try {
      const placed = await placeOrder(orderRequest(form, cart.lines, deliveryAreaId), requestKey)
      rememberOrder({ orderNumber: placed.orderNumber, token: placed.trackToken, placedAt: placed.order.placedAt })
      clearApiCache() // stock changed; pages load fresh numbers
      const state: JustPlacedState = { justPlaced: true, order: placed.order, deliverTo: deliverTo(form) }
      // One transition for both: the router changes pages in a transition,
      // so emptying the cart on its own would first show "Your cart is
      // empty" here for a moment.
      startTransition(() => {
        cart.clear()
        navigate(`/order/${placed.orderNumber}`, { state, replace: true })
      })
    } catch (err) {
      setPlacing(false)
      setError(orderErrorText(err))
      if (!(err instanceof ApiError)) return
      if (err.code === 'VALIDATION') onFieldErrors(err.fields)
      if (err.status === 409) onCartChanged()
    }
  }

  return { placing, error, clearError: () => setError(null), place }
}

// The form without the two district answers: the server only needs the area id.
function orderRequest(form: CheckoutForm, items: OrderRequest['items'], deliveryAreaId: number): OrderRequest {
  const { district: _district, districtArea: _districtArea, ...details } = form
  return { ...details, items, deliveryAreaId }
}

function deliverTo(form: CheckoutForm): JustPlacedState['deliverTo'] {
  return {
    name: form.isGift ? form.giftName : form.name,
    phone: form.phone,
    address: [form.address, form.area, form.district].filter(Boolean).join(', '),
  }
}
