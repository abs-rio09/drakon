import assert from 'node:assert/strict'
import { test } from 'node:test'
import { matchesSearch, searchSummary, wordsFromSlug } from './search.ts'

test('search summary: nothing, everything, or "Showing 48 of N"', () => {
  assert.equal(searchSummary('hoodie', 0, 0), 'Nothing found for "hoodie".')
  assert.equal(searchSummary('hoodie', 1, 1), '1 result for "hoodie"')
  assert.equal(searchSummary('hoodie', 7, 7), '7 results for "hoodie"')
  assert.equal(searchSummary('e', 48, 120), 'Showing 48 of 120 results for "e". Add a word to narrow it down.')
})

test('Coming soon pieces are found by name or kind, every word must fit', () => {
  const ring = { name: 'Dragon Flame Key-ring', kind: 'Key-ring' }
  assert.equal(matchesSearch(ring, 'dragon'), true)
  assert.equal(matchesSearch(ring, ' KEY-ring  flame'), true)
  assert.equal(matchesSearch(ring, 'dragon hoodie'), false)
  assert.equal(matchesSearch(ring, '  '), false)
  assert.equal(matchesSearch({ name: 'Night Striker Football', kind: 'Sports toy' }, 'toy'), true)
})

test('wordsFromSlug: the useful words of a broken product address', () => {
  assert.equal(wordsFromSlug('dragon-flame-card-edition-01'), 'dragon flame card')
  assert.equal(wordsFromSlug('ember-logo-tee'), 'ember logo tee')
  assert.equal(wordsFromSlug('dragon-fl'), 'dragon')
  assert.equal(wordsFromSlug('x-1-22'), '')
  assert.equal(wordsFromSlug('2026-cup-final'), 'cup final')
  assert.equal(wordsFromSlug(''), '')
})
