import assert from 'node:assert/strict'
import { test } from 'node:test'
import { formatDateTime } from './dates.ts'

test('times show in Bangladesh, even across midnight UTC', () => {
  assert.equal(formatDateTime('2026-10-31T20:15:00Z'), '1 Nov, 2:15 am')
})
