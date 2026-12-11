import { formatTaka } from './money.ts'
import type { DeliveryInfo, DeliveryZone } from './types'

// Delivery zone helpers. The server decides the real charge at checkout
// (POST /api/checkout/quote); these only help the UI show the published charges.
export function getZone(delivery: DeliveryInfo, code: string): DeliveryZone | undefined {
  return delivery.zones.find((z) => z.code === code)
}

// "৳60 inside Dhaka, ৳100 outside" needs both zones; pages hide the line if one is missing.
export function zoneCharge(delivery: DeliveryInfo, code: string): number | undefined {
  return getZone(delivery, code)?.chargePaisa
}

// The published charges in words, true for every district. With only the two
// standard zones: "৳60 inside Dhaka, ৳100 outside". Once the admin adds a
// zone (rule 5, e.g. Chattogram city ৳80) "outside" would be wrong for some
// districts, so it becomes a range: "৳60 to ৳100, by district".
// undefined when there is nothing to say (no zones).
export type DeliveryWords =
  | { kind: 'standard'; insidePaisa: number; outsidePaisa: number }
  | { kind: 'range'; minPaisa: number; maxPaisa: number }

export function deliveryWords(delivery: DeliveryInfo): DeliveryWords | undefined {
  const zones = delivery.zones
  if (zones.length === 0) return undefined
  const inside = zoneCharge(delivery, 'INSIDE_DHAKA')
  const outside = zoneCharge(delivery, 'OUTSIDE_DHAKA')
  if (zones.length === 2 && inside !== undefined && outside !== undefined) {
    return { kind: 'standard', insidePaisa: inside, outsidePaisa: outside }
  }
  const charges = zones.map((z) => z.chargePaisa)
  return { kind: 'range', minPaisa: Math.min(...charges), maxPaisa: Math.max(...charges) }
}

// deliveryWords as one line: "৳60 inside Dhaka, ৳100 outside",
// "৳60 to ৳100, by district", or "৳100 everywhere".
export function deliveryText(words: DeliveryWords): string {
  if (words.kind === 'standard') return `${formatTaka(words.insidePaisa)} inside Dhaka, ${formatTaka(words.outsidePaisa)} outside`
  if (words.minPaisa === words.maxPaisa) return `${formatTaka(words.minPaisa)} everywhere`
  return `${formatTaka(words.minPaisa)} to ${formatTaka(words.maxPaisa)}, by district`
}

// Free delivery in words (rule 6), or null when it is off or no zone has an
// amount. The server makes delivery free when the subtotal is at least the
// zone's amount, so "from ৳3,000" (not "over"). With different amounts per
// zone, or only some zones, the words say so instead of promising too much.
export function freeDeliveryText(delivery: DeliveryInfo): string | null {
  if (!delivery.freeDeliveryEnabled) return null
  const amounts = delivery.zones.map((z) => z.freeOverPaisa)
  const set = amounts.filter((a): a is number => a !== null)
  if (set.length === 0) return null
  const min = Math.min(...set)
  const max = Math.max(...set)
  const range = min === max ? formatTaka(min) : `${formatTaka(min)} to ${formatTaka(max)}`
  if (set.length === amounts.length) {
    return min === max ? `Free delivery from ${range}` : `Free delivery from ${range}, by district`
  }
  return `Free delivery in some districts, from ${range}`
}

// How much more the buyer needs for free delivery in their zone (rule 6),
// or null: free delivery off, no amount for this zone, or already free.
// Only a hint: the server decides the charge.
export function moreForFreeDelivery(delivery: DeliveryInfo, zoneCode: string, subtotalPaisa: number): number | null {
  if (!delivery.freeDeliveryEnabled) return null
  const freeOver = getZone(delivery, zoneCode)?.freeOverPaisa
  if (freeOver === null || freeOver === undefined || subtotalPaisa >= freeOver) return null
  return freeOver - subtotalPaisa
}
