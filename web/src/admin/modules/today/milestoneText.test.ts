import assert from 'node:assert/strict'
import { test } from 'node:test'
import { agoText, milestoneText } from './milestoneText.ts'

test('milestone text', () => {
  assert.equal(milestoneText({ percent: 25, interested: 26, goal: 100 }), 'passed 25% of its goal: 26 of 100 interested')
  assert.equal(milestoneText({ percent: 50, interested: 4, goal: 8 }), 'is halfway to its goal: 4 of 8 interested')
  assert.equal(
    milestoneText({ percent: 100, interested: 101, goal: 100 }),
    'reached its goal: 101 of 100 interested. Time to plan the first batch.',
  )
})

test('time ago', () => {
  const now = Date.parse('2026-12-13T10:00:00Z')
  assert.equal(agoText('2026-12-13T09:30:00Z', now), 'just now')
  assert.equal(agoText('2026-12-13T09:00:00Z', now), '1 hour ago')
  assert.equal(agoText('2026-12-13T05:00:00Z', now), '5 hours ago')
  assert.equal(agoText('2026-12-12T09:00:00Z', now), '1 day ago')
  assert.equal(agoText('2026-12-10T09:00:00Z', now), '3 days ago')
  assert.equal(agoText('2026-12-13T11:00:00Z', now), 'just now') // clock skew
})
