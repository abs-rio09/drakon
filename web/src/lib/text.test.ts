import assert from 'node:assert/strict'
import { test } from 'node:test'
import { pluralKind, shortDescription } from './text.ts'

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
