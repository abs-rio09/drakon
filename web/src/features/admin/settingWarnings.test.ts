import assert from 'node:assert/strict'
import { test } from 'node:test'
import { settingWarning } from './settingWarnings.ts'

test('lowering the call hours warns that waiting orders cancel at once', () => {
  assert.equal(
    settingWarning('cod_confirm_hours', 48, 24),
    'Orders waiting longer than 24 hours for their call will be cancelled right away, and their stock put back. Call them first.',
  )
  assert.match(settingWarning('cod_confirm_hours', 48, 1) ?? '', /longer than 1 hour for/)
})

test('lowering archive or return days warns too', () => {
  assert.equal(settingWarning('archive_after_days', 7, 1), 'Sold-out runs older than 1 day will move to the archive right away.')
  assert.equal(settingWarning('return_days', 3, 2), 'Orders delivered more than 2 days ago can no longer be returned.')
})

test('no warning when a value goes up, stays, is not a number, or has no effect on what exists', () => {
  assert.equal(settingWarning('cod_confirm_hours', 48, 72), null)
  assert.equal(settingWarning('cod_confirm_hours', 48, 48), null)
  assert.equal(settingWarning('cod_confirm_hours', 48, ''), null)
  assert.equal(settingWarning('default_purchase_limit', 5, 2), null)
})
