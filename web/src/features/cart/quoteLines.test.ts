import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Problem, ProblemCode, Quote, QuoteItem } from '../../lib/types'
import { quoteFixes, splitItems } from './quoteLines.ts'

function item(variantId: number, qty: number, maxQty: number, code?: ProblemCode): QuoteItem {
  return {
    variantId,
    productId: variantId * 10,
    productSlug: `p-${variantId}`,
    productName: `Product ${variantId}`,
    variantName: 'Size M',
    thumb: '',
    unitPricePaisa: 50000,
    qty,
    lineTotalPaisa: 50000 * qty,
    stock: maxQty,
    maxQty,
    problem: code ? { variantId, code, message: code } : null,
    currency: 'BDT',
  }
}

function quote(items: QuoteItem[], problems: Problem[] = []): Quote {
  return { items, problems, subtotalPaisa: 0, delivery: null, totalPaisa: null, currency: 'BDT' }
}

test('splitItems: sold out and out of stock lines are unavailable, the rest stay in order', () => {
  const q = quote([
    item(1, 1, 5),
    item(2, 1, 0, 'UNAVAILABLE'),
    item(3, 3, 2, 'NOT_ENOUGH_STOCK'),
    item(4, 1, 0, 'OUT_OF_STOCK'),
    item(5, 6, 5, 'OVER_LIMIT'),
  ])
  const { items, unavailable } = splitItems(q)
  assert.deepEqual(items.map((i) => i.variantId), [1, 3, 5])
  assert.deepEqual(unavailable.map((i) => i.variantId), [2, 4])
})

test('splitItems: an empty quote gives two empty lists', () => {
  assert.deepEqual(splitItems(quote([])), { items: [], unavailable: [] })
})

test('quoteFixes: unknown variants are removed', () => {
  const q = quote([item(1, 1, 5)], [{ variantId: 9, code: 'UNKNOWN_VARIANT', message: 'gone' }])
  assert.deepEqual(quoteFixes(q), { remove: [9], lower: [] })
})

test('quoteFixes: a line over the maximum is lowered to it (stock or purchase limit went down)', () => {
  const q = quote([item(1, 4, 2, 'NOT_ENOUGH_STOCK'), item(2, 7, 5, 'OVER_LIMIT'), item(3, 2, 2)])
  assert.deepEqual(quoteFixes(q).lower, [
    { variantId: 1, qty: 2 },
    { variantId: 2, qty: 5 },
  ])
})

test('quoteFixes: a line with nothing left (maxQty 0) is not lowered to 0; it stays as unavailable', () => {
  const q = quote([item(1, 2, 0, 'OUT_OF_STOCK')])
  assert.deepEqual(quoteFixes(q), { remove: [], lower: [] })
})

test('quoteFixes: other problems do not remove a line', () => {
  const q = quote([item(1, 1, 0, 'UNAVAILABLE')], [{ variantId: 1, code: 'UNAVAILABLE', message: 'sold out' }])
  assert.deepEqual(quoteFixes(q).remove, [])
})
