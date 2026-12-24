import assert from 'node:assert/strict'
import { test } from 'node:test'
import { averageText, reviewWords } from './reviewText.ts'

test('the average is one short line', () => {
  assert.equal(averageText(0, 0), '')
  assert.equal(averageText(5, 1), '5 out of 5 from 1 rating')
  assert.equal(averageText(4.333333, 3), '4.3 out of 5 from 3 ratings')
})

test('coming soon asks for comments, not reviews', () => {
  assert.equal(reviewWords(true).title, 'Comments')
  assert.equal(reviewWords(false).title, 'Reviews')
})
