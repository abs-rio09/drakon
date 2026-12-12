import assert from 'node:assert/strict'
import { test } from 'node:test'
import { photoForKey, stepPhoto, swipeDistance, swipeStep } from './gallery.ts'

test('swipeStep: finger moving left shows the next photo, right the previous', () => {
  assert.equal(swipeStep(-80, 5), 1)
  assert.equal(swipeStep(80, -5), -1)
})

test('swipeStep: a short move is a tap, not a swipe', () => {
  assert.equal(swipeStep(-(swipeDistance - 1), 0), 0)
  assert.equal(swipeStep(swipeDistance - 1, 0), 0)
  assert.equal(swipeStep(0, 0), 0)
  assert.equal(swipeStep(-swipeDistance, 0), 1)
})

test('swipeStep: scrolling the page down or up never changes the photo', () => {
  assert.equal(swipeStep(-60, 200), 0)
  assert.equal(swipeStep(60, -90), 0) // 60 < 90 * 1.5
  assert.equal(swipeStep(-60, 30), 1) // mostly sideways
})

test('stepPhoto stays inside the row', () => {
  assert.equal(stepPhoto(0, 1, 5), 1)
  assert.equal(stepPhoto(4, 1, 5), 4)
  assert.equal(stepPhoto(0, -1, 5), 0)
  assert.equal(stepPhoto(3, -1, 5), 2)
  assert.equal(stepPhoto(0, 1, 1), 0)
  assert.equal(stepPhoto(2, 1, 0), 0)
})

test('photoForKey: arrows step, Home and End jump, other keys do nothing', () => {
  assert.equal(photoForKey('ArrowRight', 1, 4), 2)
  assert.equal(photoForKey('ArrowLeft', 1, 4), 0)
  assert.equal(photoForKey('ArrowLeft', 0, 4), 0)
  assert.equal(photoForKey('ArrowRight', 3, 4), 3)
  assert.equal(photoForKey('Home', 3, 4), 0)
  assert.equal(photoForKey('End', 0, 4), 3)
  assert.equal(photoForKey('Tab', 1, 4), null)
  assert.equal(photoForKey('Enter', 1, 4), null)
})
