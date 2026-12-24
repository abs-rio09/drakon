import assert from 'node:assert/strict'
import { test } from 'node:test'
import { formatDate, formatDateTime } from './dates.ts'

test('times show in Bangladesh, even across midnight UTC', () => {
  assert.equal(formatDateTime('2026-10-31T20:15:00Z'), '1 Nov, 2:15 am')
  assert.equal(formatDate('2026-10-31T20:15:00Z'), '1 Nov 2026')
})
