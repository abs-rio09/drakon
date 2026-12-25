import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Product } from '../../lib/types'
import { awayFrom, photosInTurn, poseOf, slidesOf, spreadOf, wrap } from './showcaseMath.ts'

const product = (slug: string, photos: number) =>
  ({ slug, images: Array.from({ length: photos }, (_, i) => ({ src: `${slug}-${i}`, thumb: '', name: '', alt: '' })) }) as unknown as Product

test('one product fills the ring with its own photos', () => {
  assert.deepEqual(slidesOf([product('deck', 8)]).map((s) => s.photo.src).slice(0, 2), ['deck-0', 'deck-1'])
  assert.equal(slidesOf([product('deck', 8)]).length, 8)
  const deck = product('deck', 4)
  deck.images[1].name = 'All cards'
  assert.equal(slidesOf([deck]).length, 3)
})

test('three or more products get one slide each, products without a photo none', () => {
  const slides = slidesOf([product('a', 3), product('b', 0), product('c', 2), product('d', 1)])
  assert.deepEqual(slides.map((s) => s.photo.src), ['a-0', 'c-0', 'd-0'])
  assert.equal(slidesOf([]).length, 0)
})

test('the piece in the middle shows its other photos, but not the ones on white', () => {
  const slides = slidesOf([product('a', 4), product('b', 1), product('c', 8)])
  const onWhite = (photo: { src: string }) => photo.src === 'a-2'
  assert.deepEqual(photosInTurn(slides, 0, onWhite).map((p) => p.src), ['a-0', 'a-1', 'a-3'])
  assert.equal(photosInTurn(slides, 1, onWhite).length, 1)
  assert.equal(photosInTurn(slides, 2, onWhite).length, 5)
  // One product fills the whole ring: its photos are the slides already
  assert.equal(photosInTurn(slidesOf([product('a', 4)]), 0, () => false).length, 1)
})

test('the ring closes: the last slide is the left neighbour of the first', () => {
  assert.equal(awayFrom(7, 0, 8), -1)
  assert.equal(awayFrom(0, 7, 8), 1)
  assert.equal(awayFrom(2, 10, 8), 0)
  assert.equal(wrap(-1, 8), 7)
})

test('six pieces: five show, wider apart on a wide screen', () => {
  const shown = [-2, -1, 0, 1, 2, 3].filter((away) => poseOf(away, 6).opacity > 0)
  assert.deepEqual(shown, [-2, -1, 0, 1, 2])
  assert.deepEqual(spreadOf(1.4), { first: 64, next: 40 }) // a phone
  assert.ok(poseOf(2, 6, spreadOf(3.5)).x > poseOf(2, 6, spreadOf(1.4)).x)
})

test('a slide is invisible where it jumps to the other side', () => {
  for (const count of [3, 4, 5, 8]) assert.equal(poseOf(count / 2, count).opacity, 0)
  assert.equal(poseOf(1, 3).opacity, 1)
})
