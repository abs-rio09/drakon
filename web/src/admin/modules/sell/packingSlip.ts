import type { AdminOrder } from '../../core/types'

export type PackingSlip = {
  orderNumber: string
  shipTo: { name: string; phone: string }
  address: string[]
  lines: { name: string; option: string; qty: number; totalPaisa: number | null }[]
  // null = leave money off the paper (a gift with "hide prices").
  totalPaisa: number | null
  giftNote: string
}

// What goes on the paper in the parcel. A gift goes to its receiver, and with
// "hide prices" no amount at all may reach the paper.
export function packingSlip(o: AdminOrder): PackingSlip {
  const gift = o.gift.isGift
  const hide = gift && o.gift.hidePrices
  const place = [o.delivery.area, o.delivery.districtArea ?? '', o.delivery.district].filter((part) => part !== '')
  return {
    orderNumber: o.orderNumber,
    shipTo: {
      name: (gift && o.gift.receiverName) || o.customer.name,
      phone: (gift && o.gift.receiverPhone) || o.customer.phone,
    },
    address: [o.delivery.address, place.join(', ')],
    lines: o.items.map((item) => ({
      name: item.productName,
      option: item.variantLabel,
      qty: item.qty,
      totalPaisa: hide ? null : item.lineTotalPaisa,
    })),
    totalPaisa: hide ? null : o.totalPaisa,
    giftNote: gift ? o.gift.note : '',
  }
}
