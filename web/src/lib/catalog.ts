// Turns product data from the API into the words the UI shows.
// Pure functions: the data and the settings come in as arguments.
import { formatTaka } from './money.ts'
import { pluralKind } from './text.ts'
import type { Product, PublicSettings, Variant } from './types'

// ---------- Facts shown in gallery labels ----------

export function totalStock(product: Product): number {
  return product.variants.reduce((sum, v) => sum + v.stock, 0)
}

export function isArchived(product: Product): boolean {
  return product.status === 'SOLD_OUT' || product.status === 'ARCHIVED'
}

export function isComingSoon(product: Product): boolean {
  return product.status === 'COMING_SOON'
}

// Whole percent of the interest goal, 0 to 100 (the bar never overflows).
export function interestPercent(product: Product): number {
  const i = product.interest
  if (!i || i.goal <= 0) return 0
  return Math.min(100, Math.floor((i.count * 100) / i.goal))
}

// "37 of 100 interested", "Goal reached: 104 interested".
export function interestFact(product: Product): string {
  const i = product.interest
  if (!i) return 'Coming soon'
  if (i.count >= i.goal) return `Goal reached: ${i.count} interested`
  return `${i.count} of ${i.goal} interested`
}

export function purchaseLimit(product: Product, settings: PublicSettings): number {
  return product.purchaseLimit ?? settings.defaultPurchaseLimit
}

// "Collectible card, limited run of 100" / "Sports toy, restocks"
export function metaLine(product: Product): string {
  if (isComingSoon(product)) {
    return product.editionSize ? `${product.kind}, first run of ${product.editionSize}` : `${product.kind}, coming soon`
  }
  if (!product.isLimited) return `${product.kind}, restocks`
  if (product.editionSize) return `${product.kind}, limited run of ${product.editionSize}`
  return `${product.kind}, limited run`
}

// "৳2,450", or "From ৳450" when variants have different prices. Only the
// variants a buyer can still get count, so a sold-out cheap option does not
// set the "From" price. With nothing in stock (the archive's "Was ৳…") all count.
export function priceLabel(product: Product): string {
  if (isComingSoon(product)) {
    // A demo has no stock: every price counts, and it is only expected.
    const prices = product.variants.map((v) => v.pricePaisa).filter((n) => n > 0)
    if (prices.length === 0) return 'Price soon'
    return `Expected ${formatTaka(Math.min(...prices))}`
  }
  const buyable = product.variants.filter((v) => v.stock > 0)
  const prices = (buyable.length > 0 ? buyable : product.variants).map((v) => v.pricePaisa)
  if (prices.length === 0) return ''
  const min = Math.min(...prices)
  const max = Math.max(...prices)
  return min === max ? formatTaka(min) : `From ${formatTaka(min)}`
}

// One stock fact, true to the data: "38 of 100 left", "Only 3 left", "Sold out".
export function stockFact(product: Product, settings: PublicSettings): string {
  if (isComingSoon(product)) return interestFact(product)
  const left = totalStock(product)
  if (left === 0) return product.isLimited ? 'Sold out' : 'Out of stock'
  if (left <= settings.lowStockThreshold) return `Only ${left} left`
  if (product.editionSize) return `${left} of ${product.editionSize} left`
  if (!product.isLimited) return 'In stock'
  return `${left} left`
}

// The same fact for one variant: "Only 3 left", "9 left", "Sold out".
export function variantStockFact(product: Product, variant: Variant, settings: PublicSettings): string {
  if (variant.stock === 0) return product.isLimited ? 'Sold out' : 'Out of stock'
  if (variant.stock <= settings.lowStockThreshold) return `Only ${variant.stock} left`
  if (!product.isLimited) return 'In stock'
  return `${variant.stock} left`
}

// The product page's line under the price: the whole run for a run of known
// size or a single option, else "12 left in all sizes".
export function totalStockLabel(product: Product, settings: PublicSettings): string {
  if (product.editionSize || product.variants.length === 1) return stockFact(product, settings)
  const left = totalStock(product)
  if (left === 0) return stockFact(product, settings)
  return `${left} left in all ${pluralKind(product.variantKind)}`
}

// The line under the option picker for the chosen option: "Only 3 left in
// size M". At 0 a limited run is sold out for good, an ordinary product is
// out of stock and can come back (rule 9), as variantStockFact says.
export function chosenVariantNote(product: Product, variant: Variant, settings: PublicSettings): string {
  const name = `${product.variantKind.toLowerCase()} ${variant.label}`
  if (variant.stock === 0) return `${product.isLimited ? 'Sold out' : 'Out of stock'} in ${name}`
  if (variant.stock <= settings.lowStockThreshold) return `Only ${variant.stock} left in ${name}`
  return 'In stock'
}

// Why no more of an option can go in the cart: the purchase limit (all
// options of the product together), or every piece left is already there.
export function cartFullText(limit: number, inCartForProduct: number, stock: number, inCart: number): string {
  if (inCartForProduct < limit && inCart >= stock) {
    return stock === 1 ? 'The last one is in your cart' : `All ${stock} left are in your cart`
  }
  return 'Limit reached in your cart'
}

// How many of one variant a buyer may have in the cart: the purchase limit
// or the stock, whichever is lower. The server checks this again at checkout.
export function maxQuantity(product: Product, variant: Variant, settings: PublicSettings): number {
  return Math.min(purchaseLimit(product, settings), variant.stock)
}

// How a variant is named in the cart and summaries: "Size M", "Metal", "Standard".
// The Go server uses the same rule (orders.VariantName) for order snapshots.
export function variantName(product: Product, variant: Variant): string {
  if (product.variantKind === 'Size') return `Size ${variant.label}`
  return variant.label
}
