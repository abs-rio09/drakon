import type { Quote, QuoteItem } from '../../lib/types'

// Pure helpers for a server quote (POST /api/checkout/quote). No React here,
// so `npm test` can run them (quoteLines.test.ts).

// Items that can be ordered (shown as cart rows) and the ones that cannot
// (sold out runs, out of stock), from a quote.
export function splitItems(quote: Quote): { items: QuoteItem[]; unavailable: QuoteItem[] } {
  const items: QuoteItem[] = []
  const unavailable: QuoteItem[] = []
  for (const item of quote.items) {
    const code = item.problem?.code
    if (code === 'UNAVAILABLE' || code === 'OUT_OF_STOCK') unavailable.push(item)
    else items.push(item)
  }
  return { items, unavailable }
}

// What the saved cart must change after a quote: lines the server does not
// know (old or removed variants) go, and a line with more than one buyer may
// have (stock or the purchase limit went down) is lowered to that maximum.
// A maxQty of 0 means nothing can be bought now; that line stays, and the
// cart shows it under "unavailable".
export function quoteFixes(quote: Quote): { remove: number[]; lower: { variantId: number; qty: number }[] } {
  const remove = quote.problems.filter((p) => p.code === 'UNKNOWN_VARIANT').map((p) => p.variantId)
  const lower: { variantId: number; qty: number }[] = []
  for (const item of quote.items) {
    if (item.maxQty > 0 && item.qty > item.maxQty) lower.push({ variantId: item.variantId, qty: item.maxQty })
  }
  return { remove, lower }
}
