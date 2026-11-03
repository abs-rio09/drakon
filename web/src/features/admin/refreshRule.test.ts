import assert from 'node:assert/strict'
import { test } from 'node:test'
import { idleAfterMs, shouldRefresh } from './refreshRule.ts'

test('refresh only while the tab is on screen and the owner was active lately', () => {
  const now = 1_000_000_000
  assert.equal(shouldRefresh(true, now, now - 1000), true)
  assert.equal(shouldRefresh(true, now, now - (idleAfterMs - 1)), true)
  // Left alone: the free server and database may sleep.
  assert.equal(shouldRefresh(true, now, now - idleAfterMs), false)
  // Hidden tab: never.
  assert.equal(shouldRefresh(false, now, now), false)
})
