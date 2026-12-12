import assert from 'node:assert/strict'
import { test } from 'node:test'
import { canonicalUrl, jsonLdText, paisaToDecimal, productJsonLd } from './structuredData.ts'
import type { Product, Variant } from './types.ts'

const variant = (over: Partial<Variant>) =>
  ({ id: 1, sku: 'DF-01-P', label: 'Hard paper', note: '', pricePaisa: 45000, currency: 'BDT', stock: 22, imageIndex: null, ...over }) as Variant

const product = (over: Partial<Product>) =>
  ({
    id: 1,
    slug: 'dragon-flame-card',
    name: 'Dragon Flame Card',
    summary: 'The first DRAKON card.',
    isLimited: true,
    status: 'ACTIVE',
    variantKind: 'Material',
    images: [{ src: '/img/c-df-paper.webp', thumb: '/img/t-c-df-paper.webp', name: 'Paper', alt: '' }],
    variants: [variant({})],
    ...over,
  }) as Product

type Offer = { name?: string; price: string; priceCurrency: string; availability: string; sku: string }

test('paisaToDecimal is exact for every amount (no float)', () => {
  assert.equal(paisaToDecimal(45000), '450.00')
  assert.equal(paisaToDecimal(125050), '1250.50')
  assert.equal(paisaToDecimal(5), '0.05')
  assert.equal(paisaToDecimal(0), '0.00')
  assert.equal(paisaToDecimal(-5000), '-50.00')
  assert.equal(paisaToDecimal(999999999999), '9999999999.99')
})

test('productJsonLd: name, full photo addresses, page address without query', () => {
  const data = productJsonLd(product({}), 'https://shop.example/product/dragon-flame-card?ref=fb#top')
  assert.equal(data['@type'], 'Product')
  assert.equal(data.name, 'Dragon Flame Card')
  assert.equal(data.url, 'https://shop.example/product/dragon-flame-card')
  assert.deepEqual(data.image, ['https://shop.example/img/c-df-paper.webp'])
})

test('productJsonLd: one offer per option, price in BDT from the server', () => {
  const p = product({ variants: [variant({ sku: 'A', pricePaisa: 45000 }), variant({ sku: 'B', label: 'Metal', pricePaisa: 149000, stock: 0 })] })
  const offers = productJsonLd(p, 'https://shop.example/product/x').offers as Offer[]
  assert.equal(offers.length, 2)
  assert.deepEqual(
    offers.map((o) => [o.sku, o.name, o.price, o.priceCurrency]),
    [
      ['A', 'Hard paper', '450.00', 'BDT'],
      ['B', 'Metal', '1490.00', 'BDT'],
    ],
  )
})

test('productJsonLd: a single option has no option name', () => {
  const offers = productJsonLd(product({}), 'https://shop.example/p').offers as Offer[]
  assert.equal(offers[0].name, undefined)
})

test('productJsonLd: stock words follow the limited-run rules', () => {
  const avail = (p: Product) => (productJsonLd(p, 'https://shop.example/p').offers as Offer[]).map((o) => o.availability.replace('https://schema.org/', ''))
  assert.deepEqual(avail(product({ variants: [variant({ stock: 3 }), variant({ stock: 0 })] })), ['InStock', 'SoldOut'])
  // An ordinary product at 0 can come back.
  assert.deepEqual(avail(product({ isLimited: false, variants: [variant({ stock: 0 })] })), ['OutOfStock'])
  // The archive: sold out for good, whatever the numbers say.
  assert.deepEqual(avail(product({ status: 'ARCHIVED', variants: [variant({ stock: 0 })] })), ['SoldOut'])
  assert.deepEqual(avail(product({ status: 'SOLD_OUT', variants: [variant({ stock: 0 })] })), ['SoldOut'])
})

test('jsonLdText cannot end the script tag early', () => {
  const text = jsonLdText({ name: 'Bad </script><script>alert(1)</script>' })
  assert.ok(!text.includes('<'))
  assert.equal((JSON.parse(text) as { name: string }).name, 'Bad </script><script>alert(1)</script>')
})

test('canonicalUrl drops Facebook click ids and #parts', () => {
  assert.equal(canonicalUrl('https://shop.example/product/dragon?fbclid=IwAR123'), 'https://shop.example/product/dragon')
  assert.equal(canonicalUrl('https://shop.example/shop/clothes#top'), 'https://shop.example/shop/clothes')
  assert.equal(canonicalUrl('https://shop.example/'), 'https://shop.example/')
})
