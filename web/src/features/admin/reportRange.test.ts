import assert from 'node:assert/strict'
import { test } from 'node:test'
import { addDays, dayLabel, dhakaDay, reportPresets } from './reportRange.ts'

test('a day starts at midnight in Bangladesh, not in UTC', () => {
  assert.equal(dhakaDay(new Date('2026-10-31T17:59:59Z')), '2026-10-31')
  assert.equal(dhakaDay(new Date('2026-10-31T18:00:00Z')), '2026-11-01')
})

test('addDays crosses months and leap days', () => {
  assert.equal(addDays('2026-03-01', -1), '2026-02-28')
  assert.equal(addDays('2028-03-01', -1), '2028-02-29')
  assert.equal(addDays('2026-12-31', 1), '2027-01-01')
})

test('the quick ranges include today', () => {
  const presets = reportPresets(new Date('2026-11-15T06:00:00Z'))
  assert.deepEqual(presets.map((p) => [p.label, p.from, p.to]), [
    ['Today', '2026-11-15', '2026-11-15'],
    ['7 days', '2026-11-09', '2026-11-15'],
    ['30 days', '2026-10-17', '2026-11-15'],
    ['This month', '2026-11-01', '2026-11-15'],
  ])
})

test('dayLabel reads the same in every time zone', () => {
  assert.equal(dayLabel('2026-11-01'), 'Sun 1 Nov')
})
