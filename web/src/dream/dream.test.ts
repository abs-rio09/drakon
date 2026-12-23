import assert from 'node:assert/strict'
import { test } from 'node:test'
import { dreamPicture, nightNumber, nightWords } from './nights.ts'
import { allFound, readProgress, withEmber } from './progress.ts'
import { chooseVersion, newWatch, sharpness, watchFrame, type Device } from './quality.ts'
import { dreamItems } from './scene/dreamItems.ts'
import { nearness, placeAt, screensAt } from './walk.ts'

const at = (iso: string) => Date.parse(iso)

test('a night starts at midnight in Bangladesh, not in London', () => {
  assert.equal(nightNumber('2026-12-24', at('2026-12-24T17:59:59Z')), 1) // 23:59 in Dhaka
  assert.equal(nightNumber('2026-12-24', at('2026-12-24T18:00:00Z')), 2) // 00:00 in Dhaka
})

test('the count stays between 1 and 30', () => {
  assert.equal(nightNumber('2026-12-24', at('2026-12-01T00:00:00Z')), 1)
  assert.equal(nightNumber('2026-12-24', at('2027-01-22T12:00:00Z')), 30)
  assert.equal(nightNumber('2026-12-24', at('2030-01-01T00:00:00Z')), 30)
  assert.equal(nightNumber('not a date', at('2026-12-24T12:00:00Z')), 30)
})

test('the words and the picture of a night', () => {
  assert.equal(nightWords(7), 'Night 7 of 30')
  assert.equal(nightWords(30), 'The dream is complete')
  assert.deepEqual([1, 14, 15, 29, 30].map(dreamPicture), [1, 1, 15, 15, 30])
})

test('embers: found once each, kept in suit order', () => {
  let p = readProgress(null)
  p = withEmber(p, 'clubs')
  p = withEmber(p, 'spades')
  assert.equal(withEmber(p, 'spades'), p)
  assert.deepEqual(p.found, ['spades', 'clubs'])
  assert.equal(allFound(p), false)
  p = withEmber(withEmber(p, 'hearts'), 'diamonds')
  assert.equal(allFound(p), true)
  assert.deepEqual(readProgress(JSON.stringify(p)), p)
})

test('broken saved progress is ignored', () => {
  const empty = { found: [], finished: false }
  for (const saved of ['', '{', 'null', '3', '{"found":"spades"}']) assert.deepEqual(readProgress(saved), empty)
  assert.deepEqual(readProgress('{"found":["joker","hearts"],"finished":1}'), { found: ['hearts'], finished: false })
})

test('the version fits the device', () => {
  const good: Device = { reducedMotion: false, saveData: false, connection: '4g', memoryGB: 4, cores: 8 }
  assert.equal(chooseVersion(good), 'full')
  assert.equal(chooseVersion({ reducedMotion: false, saveData: false }), 'full') // iPhone: tells us nothing
  assert.equal(chooseVersion({ ...good, saveData: true }), 'light')
  assert.equal(chooseVersion({ ...good, connection: '2g' }), 'light')
  assert.equal(chooseVersion({ ...good, memoryGB: 2 }), 'light')
  assert.equal(chooseVersion({ ...good, saveData: true, reducedMotion: true }), 'still')
  assert.equal(chooseVersion(good, 'light'), 'light')
  assert.equal(chooseVersion(good, 'nonsense'), 'full')
})

test('slow frames lower the sharpness step by step, then stop the 3D', () => {
  const run = (ms: number, frames: number) => {
    let watch = newWatch()
    const actions: string[] = []
    for (let i = 0; i < frames; i++) {
      const next = watchFrame(watch, ms)
      watch = next.watch
      if (next.action !== 'none') actions.push(next.action)
    }
    return actions
  }
  assert.deepEqual(run(16, 1000), [])
  assert.deepEqual(run(33.4, 1000), []) // a steady 30 frames per second is fine
  assert.deepEqual(run(60, 45 * sharpness.length), ['lower', 'lower', 'lower', 'stop'])
  assert.deepEqual(run(900, 5), []) // a few pauses do not count
  assert.equal(run(900, 12)[0], 'stop') // but this device cannot do it
})

test('scroll and place agree', () => {
  assert.equal(placeAt(-1), 0)
  for (const stop of [0, 1, 2, 3, 4]) assert.ok(Math.abs(placeAt(screensAt(stop)) - stop) < 1e-9)
  assert.equal(nearness(2, 2), 1)
  assert.equal(nearness(2.5, 2), 0)
})

test('something new arrives in the dream on each of the 30 nights', () => {
  assert.equal(dreamItems.length, 30)
})
