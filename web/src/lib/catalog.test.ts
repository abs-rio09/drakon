import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cartFullText, chosenVariantNote, interestPercent, isArchived, isComingSoon, maxQuantity, metaLine, priceLabel, purchaseLimit, stockFact, totalStock, totalStockLabel, variantName, variantStockFact } from './catalog.ts'
import type { Product, PublicSettings, Variant } from './types.ts'

const settings = { defaultPurchaseLimit: 5, lowStockThreshold: 5 } as PublicSettings
const variant = (stock: number, pricePaisa = 100000) => ({ stock, pricePaisa, label: 'M' }) as Variant
const product = (over: Partial<Product>) =>
  ({ kind: 'Clothes', isLimited: false, editionSize: null, purchaseLimit: null, status: 'ACTIVE', variantKind: 'Size', variants: [variant(10)], ...over }) as Product

test('the meta line says how the piece is sold', () => {
  assert.equal(metaLine(product({})), 'Clothes, restocks')
  assert.equal(metaLine(product({ isLimited: true })), 'Clothes, limited run')
  assert.equal(metaLine(product({ isLimited: true, editionSize: 100 })), 'Clothes, limited run of 100')
})

test('the price label shows From only when prices differ', () => {
  assert.equal(priceLabel(product({ variants: [] })), '')
  assert.equal(priceLabel(product({ variants: [variant(1), variant(2)] })), '৳1,000')
  assert.equal(priceLabel(product({ variants: [variant(1, 200000), variant(2, 150000)] })), 'From ৳1,500')
})

test('the From price comes from options still in stock', () => {
  // The ৳450 option sold out: the cheapest a buyer can get is ৳590.
  assert.equal(priceLabel(product({ variants: [variant(0, 45000), variant(3, 59000), variant(9, 69000)] })), 'From ৳590')
  // Only one option left: its price alone, no "From".
  assert.equal(priceLabel(product({ variants: [variant(0, 45000), variant(2, 69000)] })), '৳690')
  // Everything sold out (the archive shows "Was"): all options count again.
  assert.equal(priceLabel(product({ variants: [variant(0, 45000), variant(0, 69000)] })), 'From ৳450')
})

test('the stock fact follows limited and restock rules', () => {
  const none = [variant(0)]
  assert.equal(stockFact(product({ variants: none }), settings), 'Out of stock')
  assert.equal(stockFact(product({ isLimited: true, variants: none }), settings), 'Sold out')
  assert.equal(stockFact(product({ variants: [variant(5)] }), settings), 'Only 5 left')
  assert.equal(stockFact(product({ variants: [variant(6)] }), settings), 'In stock')
  assert.equal(stockFact(product({ isLimited: true, variants: [variant(6)] }), settings), '6 left')
  assert.equal(stockFact(product({ isLimited: true, editionSize: 100, variants: [variant(38)] }), settings), '38 of 100 left')
})

test('stock is added over all variants', () => {
  assert.equal(totalStock(product({ variants: [variant(2), variant(0), variant(3)] })), 5)
})

test('the fact for one variant ignores the others', () => {
  const p = product({ isLimited: true, variants: [variant(0), variant(9)] })
  assert.equal(variantStockFact(p, p.variants[0], settings), 'Sold out')
  assert.equal(variantStockFact(p, p.variants[1], settings), '9 left')
  const ordinary = product({ variants: [variant(0)] })
  assert.equal(variantStockFact(ordinary, ordinary.variants[0], settings), 'Out of stock')
})

test('the cart limit is the lower of the purchase limit and the stock', () => {
  assert.equal(purchaseLimit(product({}), settings), 5)
  assert.equal(purchaseLimit(product({ purchaseLimit: 2 }), settings), 2)
  assert.equal(maxQuantity(product({}), variant(3), settings), 3)
  assert.equal(maxQuantity(product({ purchaseLimit: 2 }), variant(3), settings), 2)
  assert.equal(maxQuantity(product({}), variant(0), settings), 0)
})

test('sold out and archived both count as archived', () => {
  assert.equal(isArchived(product({ status: 'SOLD_OUT' })), true)
  assert.equal(isArchived(product({ status: 'ARCHIVED' })), true)
  assert.equal(isArchived(product({})), false)
})

test('a size reads Size M, other options read as they are', () => {
  assert.equal(variantName(product({}), variant(1)), 'Size M')
  assert.equal(variantName(product({ variantKind: 'Finish' }), variant(1)), 'M')
})

test('the chosen option note follows the limited and restock rules', () => {
  const sized = (isLimited: boolean, stock: number) =>
    chosenVariantNote(product({ isLimited, variantKind: 'Size' }), { ...variant(stock), label: 'M' } as Variant, settings)
  // An ordinary product at 0 can come back: "Out of stock", as the picker says (rule 9).
  assert.equal(sized(false, 0), 'Out of stock in size M')
  assert.equal(sized(true, 0), 'Sold out in size M')
  assert.equal(sized(false, 3), 'Only 3 left in size M')
  assert.equal(sized(true, 9), 'In stock')
})

test('the total stock line counts all options, or the whole run', () => {
  const sizes = [variant(4), variant(8)]
  assert.equal(totalStockLabel(product({ variants: sizes }), settings), '12 left in all sizes')
  assert.equal(totalStockLabel(product({ variants: [variant(0), variant(0)] }), settings), 'Out of stock')
  assert.equal(totalStockLabel(product({ isLimited: true, variants: [variant(0), variant(0)] }), settings), 'Sold out')
  // A run of known size counts the whole run.
  assert.equal(totalStockLabel(product({ isLimited: true, editionSize: 100, variants: sizes }), settings), '12 of 100 left')
  // One option: the plain fact.
  assert.equal(totalStockLabel(product({ variants: [variant(9)] }), settings), 'In stock')
})

test('a full cart says why: the limit, or every piece left is in it', () => {
  // Limit 5, 3 in stock, all 3 in the cart: stock is the reason.
  assert.equal(cartFullText(5, 3, 3, 3), 'All 3 left are in your cart')
  assert.equal(cartFullText(5, 1, 1, 1), 'The last one is in your cart')
  // Limit 2 reached (any options of the product together).
  assert.equal(cartFullText(2, 2, 10, 1), 'Limit reached in your cart')
  // Both at once: the limit is the rule the buyer cannot change.
  assert.equal(cartFullText(2, 2, 2, 2), 'Limit reached in your cart')
})

test('a coming-soon demo shows interest, not stock, and an expected price', () => {
  const demo = product({ status: 'COMING_SOON', variants: [variant(0, 35000), variant(0, 0)], interest: { count: 37, goal: 100 } })
  assert.equal(stockFact(demo, settings), '37 of 100 interested')
  assert.equal(priceLabel(demo), 'Expected ৳350')
  assert.equal(priceLabel(product({ status: 'COMING_SOON', variants: [] })), 'Price soon')
  assert.equal(metaLine(product({ status: 'COMING_SOON', kind: 'Keyring' })), 'Keyring, coming soon')
  assert.equal(metaLine(product({ status: 'COMING_SOON', kind: 'Keyring', editionSize: 30 })), 'Keyring, first run of 30')
  assert.equal(stockFact(product({ status: 'COMING_SOON', interest: { count: 104, goal: 100 } }), settings), 'Goal reached: 104 interested')
  assert.equal(interestPercent(demo), 37)
  assert.equal(interestPercent(product({ status: 'COMING_SOON', interest: { count: 250, goal: 100 } })), 100)
  assert.equal(isComingSoon(demo), true)
})
