import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { AgentSuggestion } from '../../core/types'
import { hourText, noBriefText, splitSuggestions } from './briefText.ts'

test('hourText', () => {
  assert.equal(hourText(0), '12 AM')
  assert.equal(hourText(8), '8 AM')
  assert.equal(hourText(12), '12 PM')
  assert.equal(hourText(20), '8 PM')
})

test('noBriefText', () => {
  assert.match(noBriefText(8, ''), /after 8 AM/)
  assert.equal(noBriefText(8, 'It is off.'), 'It is off.')
})

test('splitSuggestions', () => {
  const s = (id: number, runId: number): AgentSuggestion => ({
    id,
    runId,
    position: 1,
    text: 't',
    status: 'NEW',
    decidedAt: null,
    createdAt: '',
    action: null,
    actionRanAt: null,
  })
  const { today, older } = splitSuggestions([s(1, 5), s(2, 4), s(3, 5)], 5)
  assert.deepEqual(
    today.map((x) => x.id),
    [1, 3],
  )
  assert.deepEqual(
    older.map((x) => x.id),
    [2],
  )
  assert.equal(splitSuggestions([s(1, 5)], undefined).older.length, 1)
})
