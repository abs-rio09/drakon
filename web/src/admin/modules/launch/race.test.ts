import assert from 'node:assert/strict'
import { test } from 'node:test'
import { batchLines, daysToGoal, paceText, parsePieces, percentOf } from './race.ts'

test('percentOf stays between 0 and 100', () => {
  assert.equal(percentOf(0, 100), 0)
  assert.equal(percentOf(37, 100), 37)
  assert.equal(percentOf(2, 3), 66)
  assert.equal(percentOf(150, 100), 100)
  assert.equal(percentOf(5, 0), 0)
})

test('daysToGoal rounds up and needs a pace', () => {
  assert.equal(daysToGoal(65, 100, 35, 7), 7) // 35 a week = 5 a day, 35 left
  assert.equal(daysToGoal(99, 100, 7, 7), 1)
  assert.equal(daysToGoal(10, 100, 1, 7), 630)
  assert.equal(daysToGoal(100, 100, 5, 7), null)
  assert.equal(daysToGoal(10, 100, 0, 7), null)
})

test('paceText counts words right for 1', () => {
  assert.equal(paceText({ interested: 3, goal: 3, recent: 1 }, 7), 'Goal reached. Time to make the first batch.')
  assert.equal(paceText({ interested: 3, goal: 10, recent: 0 }, 1), 'Nobody signed up in the last 1 day.')
  assert.equal(paceText({ interested: 99, goal: 100, recent: 7 }, 7), '+7 in the last 7 days · about 1 day to the goal at this pace')
})

test('parsePieces takes whole numbers only', () => {
  assert.equal(parsePieces(''), 0)
  assert.equal(parsePieces(' 30 '), 30)
  assert.equal(parsePieces('100000'), 100000)
  assert.equal(parsePieces('100001'), null)
  assert.equal(parsePieces('-1'), null)
  assert.equal(parsePieces('2.5'), null)
})

test('batchLines builds the request or says what is missing', () => {
  const row = (price: string, pieces: string) => ({ variantId: 7, label: 'Metal', sku: 'KR-M', price, pieces })
  assert.deepEqual(batchLines([row('1,700', '30')]), { lines: [{ variantId: 7, pricePaisa: 170000, pieces: 30 }], pieces: 30 })
  assert.deepEqual(batchLines([row('0', '30')]), { problem: 'Enter a price for Metal, like 1600 or 599.50.' })
  assert.deepEqual(batchLines([row('1700', 'x')]), { problem: 'Enter how many pieces of Metal were made (a whole number).' })
  assert.deepEqual(batchLines([row('1700', '')]), { problem: 'Enter how many pieces were made.' })
  assert.ok('problem' in batchLines([]))
})
