import assert from 'node:assert/strict'
import { test } from 'node:test'
import { describedBy } from './describedBy.ts'

test('describedBy lists the hint and the error ids, hint first', () => {
  assert.equal(describedBy('phone', 'We call this number', 'Enter a phone'), 'phone-hint phone-error')
})

test('describedBy with only a hint or only an error', () => {
  assert.equal(describedBy('phone', true, undefined), 'phone-hint')
  assert.equal(describedBy('phone', null, 'Enter a phone'), 'phone-error')
})

test('describedBy with neither gives undefined, so React leaves the attribute out', () => {
  assert.equal(describedBy('phone', undefined, undefined), undefined)
  assert.equal(describedBy('phone', '', ''), undefined)
})
