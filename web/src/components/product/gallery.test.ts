import assert from 'node:assert/strict'
import { test } from 'node:test'
import { photoForKey, stepPhoto } from './gallery.ts'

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
