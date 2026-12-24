import type { Product, ProductImage } from '../../lib/types'

// The numbers behind the 3D showcase (Showcase.tsx), without React.

export type Slide = { product: Product; photo: ProductImage }

const mostSlides = 9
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

// How far slide i stands from the middle, the short way round the ring:
// 0 is the middle, -1 one to the left, 1 one to the right.
export function awayFrom(i: number, position: number, count: number): number {
  const d = (((i - position) % count) + count) % count
  return d > count / 2 ? d - count : d
}

export function wrap(i: number, count: number): number {
  return ((i % count) + count) % count
}

// Where a slide stands in space. Side slides turn toward the middle, step
// back and fade out before they jump round to the other side of the ring.
export function poseOf(away: number, count: number) {
  const far = Math.abs(away)
  const near = Math.min(1, far)
  const edge = Math.min(3, count / 2)
  return {
    x: Math.sign(away) * (near * 64 + Math.max(0, far - 1) * 40), // percent of a slide's width
    z: -(near * 170 + Math.max(0, far - 1) * 120), // px
    turn: -Math.max(-1, Math.min(1, away)) * 38, // degrees
    shade: Math.min(0.7, far * 0.38), // how dark it is
    opacity: Math.max(0, Math.min(1, (edge - far) / 0.45)),
    order: 100 - Math.round(far * 10),
  }
}
