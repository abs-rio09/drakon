import assert from 'node:assert/strict'
import { test } from 'node:test'
import { databaseWord, errorPlace } from './problemsText.ts'

test('errorPlace names the side and the place', () => {
  assert.equal(errorPlace({ source: 'web', place: '/cart' }), 'Browser · /cart')
  assert.equal(errorPlace({ source: 'api', place: 'POST /api/orders' }), 'API · POST /api/orders')
  assert.equal(errorPlace({ source: 'web', place: '?' }), 'Browser · unknown page')
})

test('databaseWord', () => {
  assert.equal(databaseWord(20), 'Fast')
  assert.equal(databaseWord(800), 'Slow')
  assert.equal(databaseWord(4000), 'Very slow (maybe just woke up)')
})
