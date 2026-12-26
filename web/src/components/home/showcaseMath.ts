import type { Product, ProductImage } from '../../lib/types'

// The numbers behind the 3D showcase (Showcase.tsx), without React.

export type Slide = { product: Product; photo: ProductImage }

const mostSlides = 12
// The sheet with all 52 cards is a wide strip of tiny pictures: fine on the
// product page, but it looks empty in the ring.
const fitsTheRing = (photo: ProductImage) => photo.name !== 'All cards'

// One slide per product. With fewer than three products a ring would look
// empty, so then every product shows several of its photos.
export function slidesOf(products: Product[]): Slide[] {
  const withPhotos = products.filter((p) => p.images.length > 0)
  if (withPhotos.length >= 3) return withPhotos.slice(0, mostSlides).map((product) => ({ product, photo: product.images[0] }))
  const each = Math.floor(mostSlides / Math.max(1, withPhotos.length))
  return withPhotos.flatMap((product) => product.images.filter(fitsTheRing).slice(0, each).map((photo) => ({ product, photo })))
}

// The photos a piece shows one after another while it stands in the middle,
// starting with its own. Only photos like the first one (all dark, or all on
// white), so the piece stays in the same place in the same air. Products that
// already have several slides in the ring do not need it.
export function photosInTurn(slides: Slide[], i: number, isBright: (photo: ProductImage) => boolean): ProductImage[] {
  const { product, photo } = slides[i]
  if (slides.filter((s) => s.product.slug === product.slug).length > 1) return [photo]
  const others = product.images.filter((p) => p !== photo && fitsTheRing(p) && isBright(p) === isBright(photo))
  return [photo, ...others].slice(0, mostTurns)
}
const mostTurns = 5

// How far slide i stands from the middle, the short way round the ring:
// 0 is the middle, -1 one to the left, 1 one to the right.
export function awayFrom(i: number, position: number, count: number): number {
  const d = (((i - position) % count) + count) % count
  return d > count / 2 ? d - count : d
}

export function wrap(i: number, count: number): number {
  return ((i % count) + count) % count
}

// How far apart the slides stand, in percent of a slide's width: the first
// neighbour, then every one after it. room: how many slides wide the ring's
// place is. A phone shows the edges of the neighbours; a wide screen shows
// five pieces side by side.
export function spreadOf(room: number) {
  const wide = Math.max(0, Math.min(1, (room - 1.5) / 1.9))
  return { first: 64 + wide * 34, next: 40 + wide * 38 }
}
type Spread = ReturnType<typeof spreadOf>

// Where a slide stands in space. Side slides turn toward the middle, step
// back and fade out before they jump round to the other side of the ring.
export function poseOf(away: number, count: number, spread: Spread = spreadOf(0)) {
  const far = Math.abs(away)
  const near = Math.min(1, far)
  const edge = Math.min(3, count / 2)
  return {
    x: Math.sign(away) * (near * spread.first + Math.max(0, far - 1) * spread.next), // percent of a slide's width
    z: -(near * 170 + Math.max(0, far - 1) * 120), // px
    turn: -Math.max(-1, Math.min(1, away)) * 38, // degrees
    shade: Math.min(0.7, far * 0.22), // how dark it is
    opacity: Math.max(0, Math.min(1, (edge - far) / 0.45)),
    order: 100 - Math.round(far * 10),
  }
}
