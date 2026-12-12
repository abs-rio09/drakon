import assert from 'node:assert/strict'
import { test } from 'node:test'
import { countOf, pluralKind, shortDescription, withArticle } from './text.ts'

test('shortDescription: one line, at most 160 letters, cut at a word', () => {
  assert.equal(shortDescription('  A  deck\nof cards. '), 'A deck of cards.')
  const long = 'word '.repeat(60)
  const d = shortDescription(long)
  assert.ok(d.length <= 160, String(d.length))
  assert.ok(d.endsWith('word…'), d)
  assert.equal(shortDescription('x'.repeat(200)).length, 160)
})

test('pluralKind: the plural of a variant kind in lower case', () => {
  const cases: [string, string][] = [
    ['Size', 'sizes'],
    ['Material', 'materials'],
    ['Finish', 'finishes'],
    ['Box', 'boxes'],
    ['Glass', 'glasses'],
    ['Patch', 'patches'],
    ['Battery', 'batteries'],
    ['Key', 'keys'],
    ['Colour', 'colours'],
    [' Edition ', 'editions'],
    ['', 'options'],
  ]
  for (const [kind, want] of cases) assert.equal(pluralKind(kind), want, kind)
})

test('countOf: singular only for exactly 1', () => {
  assert.equal(countOf(1, 'hour'), '1 hour')
  assert.equal(countOf(48, 'hour'), '48 hours')
  assert.equal(countOf(0, 'day'), '0 days')
  assert.equal(countOf(1, 'piece'), '1 piece')
  assert.equal(countOf(2, 'box', 'boxes'), '2 boxes')
})

test('withArticle: "an" before a vowel, "a" otherwise', () => {
  assert.equal(withArticle('edition'), 'an edition')
  assert.equal(withArticle('Edition'), 'an Edition')
  assert.equal(withArticle('size'), 'a size')
  assert.equal(withArticle('material'), 'a material')
  assert.equal(withArticle(' option '), 'an option')
})
