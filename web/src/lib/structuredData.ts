// Structured data (schema.org JSON-LD) for a product page, so a search
// engine can show the price in BDT and whether it is in stock. Built only
// from what the API sent; the page never invents a value. Pure, so Node can
// test it.
import { isArchived, variantName } from './catalog.ts'
import type { Product, Variant } from './types'

// schema.org wants the amount as a plain decimal number ("1250.00"), not
// shop text ("৳1,250"), so this is not formatTaka. Whole paisa in, integer
// maths only (never a float): 125050 -> "1250.50".
export function paisaToDecimal(paisa: number): string {
  const abs = Math.abs(paisa)
  const text = `${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`
  return paisa < 0 ? '-' + text : text
}

const schema = 'https://schema.org/'

// A sold-out limited run never comes back (SoldOut); an ordinary product
// at 0 can be restocked (OutOfStock).
function availability(product: Product, variant: Variant): string {
  if (isArchived(product)) return schema + 'SoldOut'
  if (variant.stock > 0) return schema + 'InStock'
  return schema + (product.isLimited ? 'SoldOut' : 'OutOfStock')
}

// pageUrl: the product page's full address (window.location), so the data
// is right on any domain the shop moves to.
export function productJsonLd(product: Product, pageUrl: string): Record<string, unknown> {
  const url = new URL(pageUrl)
  url.search = ''
  url.hash = ''
  const one = product.variants.length === 1
  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.name,
    description: product.summary,
    url: url.href,
    image: product.images.map((img) => new URL(img.src, url).href),
    brand: { '@type': 'Brand', name: 'DRAKON' },
    offers: product.variants.map((v) => ({
      '@type': 'Offer',
      ...(one ? {} : { name: variantName(product, v) }),
      sku: v.sku,
      price: paisaToDecimal(v.pricePaisa),
      priceCurrency: v.currency,
      availability: availability(product, v),
      url: url.href,
    })),
  }
}

// The text that goes inside <script type="application/ld+json">. JSON
// itself may hold "</script>" (a product name typed in the admin), which
// would end the tag early; "<" means the same "<" to a JSON reader.
export function jsonLdText(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c')
}

// The one address a search engine should keep for a page: no query (Facebook
// adds ?fbclid=… to every shared link) and no #part.
export function canonicalUrl(href: string): string {
  const url = new URL(href)
  url.search = ''
  url.hash = ''
  return url.href
}
