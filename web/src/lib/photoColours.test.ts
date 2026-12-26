import assert from 'node:assert/strict'
import { test } from 'node:test'
import { coloursOf, nightColours, type RGB } from './photoColours.ts'

// A 10 x 10 photo: a backdrop, and spots of colour away from the edge.
function photo(backdrop: RGB, spots: { colour: RGB; pixels: number }[] = []) {
  const pixels = Array.from({ length: 100 }, () => [...backdrop, 255])
  let at = 0
  for (const { colour, pixels: n } of spots)
    for (let i = 0; i < n; i++, at++) pixels[(1 + Math.floor(at / 8)) * 10 + 1 + (at % 8)] = [...colour, 255]
  return coloursOf(pixels.flat(), 10, 10)
}

test('a small bright lamp wins over a large dull colour', () => {
  const found = photo([20, 28, 50], [{ colour: [250, 170, 20], pixels: 8 }, { colour: [150, 110, 190], pixels: 30 }])
  assert.deepEqual(found.light, [255, 173, 20])
  assert.ok(found.second[2] > found.second[1], 'the second colour is the violet')
  assert.deepEqual(found.edge, [20, 28, 50])
  assert.equal(found.bright, false)
})

test('one colour: both lights are the same', () => {
  const found = photo([10, 10, 10], [{ colour: [120, 50, 10], pixels: 10 }])
  assert.deepEqual(found.light, [255, 106, 21])
  assert.deepEqual(found.second, found.light)
})

test('no colour, or a photo on white', () => {
  const grey = photo([35, 40, 62], [{ colour: [90, 90, 92], pixels: 40 }])
  assert.deepEqual(grey.light, nightColours.light)
  assert.deepEqual(grey.edge, [35, 40, 62])
  assert.equal(photo([250, 250, 250]).bright, true)
})
