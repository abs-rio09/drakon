import assert from 'node:assert/strict'
import { test } from 'node:test'
import { motionOf } from './productLook.ts'

const motion = (kind: string, name: string, categorySlug: string) => motionOf({ kind, name, categorySlug })

test('the pieces of the first launch', () => {
  assert.equal(motion('Playcard deck', 'Dragon Flame Playcard Deck', 'playcards'), 'cards')
  assert.equal(motion('Night light toy', 'Glow Panda', 'tech-toys'), 'glow')
  assert.equal(motion('Key-ring', 'Dragon Flame Key-ring', 'playcards'), 'swing')
  assert.equal(motion('Card sleeves', 'Ember Card Sleeves', 'playcards'), 'cards')
  assert.equal(motion('Sports toy', 'Night Striker Football', 'sports-toys'), 'ball')
  // "What it is" comes before the name: a goal that glows is still a sports toy
  assert.equal(motion('Sports toy', 'Glow Arena Mini Goal', 'sports-toys'), 'ball')
})

test('a new product: the name and the collection help when the kind says little', () => {
  assert.equal(motion('Tech toy', 'Desk Drone', 'tech-toys'), 'fly')
  assert.equal(motion('Limited piece', 'Edition 02', 'clothes'), 'cloth')
  assert.equal(motion('Soft toy', 'Ember Baby Dragon', 'tech-toys'), 'float')
})

test('only the start of a word counts', () => {
  assert.equal(motion('Toy', 'Pure Delight', 'gifts'), 'float')
  assert.equal(motion('Toy', 'Discard', 'gifts'), 'float')
  assert.equal(motion('NIGHT LIGHT', '', ''), 'glow')
})
