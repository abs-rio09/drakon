import assert from 'node:assert/strict'
import { test } from 'node:test'
import { barWidth, change, deviceLabel, duration, goalText, pageLabel, sourceLabel } from './insightsText.ts'

test('durations', () => {
  assert.equal(duration(0), '0 s')
  assert.equal(duration(45_000), '45 s')
  assert.equal(duration(83_000), '1 min 23 s')
  assert.equal(duration(120_000), '2 min')
  assert.equal(duration(3_900_000), '1 h 5 min')
})

test('change against the period before', () => {
  assert.equal(change(118, 100), '+18%')
  assert.equal(change(95, 100), '-5%')
  assert.equal(change(100, 100), 'same')
  assert.equal(change(5, 0), 'new')
  assert.equal(change(0, 0), 'same')
})

test('labels', () => {
  assert.equal(sourceLabel('tag:family'), 'Your link "family"')
  assert.equal(sourceLabel('whatsapp'), 'WhatsApp')
  assert.equal(sourceLabel('example.org'), 'example.org')
  assert.equal(pageLabel('/'), 'Home')
  assert.equal(pageLabel('/product/flame-set'), 'flame-set')
  assert.equal(pageLabel('/shop'), '/shop')
})

test('bars and goal text', () => {
  assert.equal(barWidth(50, 100), 50)
  assert.equal(barWidth(1, 1000), 2)
  assert.equal(barWidth(0, 10), 0)
  assert.equal(goalText(null), 'No taps this week')
  assert.equal(goalText(0), 'Goal reached')
  assert.equal(goalText(1), 'About 1 day to the goal')
  assert.equal(goalText(7), 'About 7 days to the goal')
})

test('device labels', () => {
  assert.equal(deviceLabel('phone'), 'Phone')
  assert.equal(deviceLabel(''), 'Unknown')
})
