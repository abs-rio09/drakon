import assert from 'node:assert/strict'
import { test } from 'node:test'
import { barWidth, change, deviceLabel, duration, goalText, lcpVerdict, pageLabel, seconds, shiftVerdict, sourceLabel, stepPct } from './insightsText.ts'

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
  assert.equal(sourceLabel('tag:share-wa'), "A visitor's share (WhatsApp)")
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

test('speed verdicts follow Google lines', () => {
  assert.equal(lcpVerdict(2500), 'good')
  assert.equal(lcpVerdict(3100), 'ok')
  assert.equal(lcpVerdict(4001), 'poor')
  assert.equal(shiftVerdict(100), 'good')
  assert.equal(shiftVerdict(200), 'ok')
  assert.equal(shiftVerdict(300), 'poor')
  assert.equal(seconds(3120), '3.1 s')
  assert.equal(seconds(800), '0.8 s')
})

test('funnel steps: share of the step before, nothing when too small', () => {
  assert.equal(stepPct(25, 200), '13%')
  assert.equal(stepPct(3, 400), '0.8%')
  assert.equal(stepPct(0, 50), '0%')
  assert.equal(stepPct(2, 9), '')
  assert.equal(stepPct(null, 100), '')
})
