import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isActionPath } from './actionPath.ts'

test('only the action routes pass', () => {
  assert.ok(isActionPath('/products/12/interest-goal'))
  assert.ok(isActionPath('/reports/3'))
  assert.ok(isActionPath('/settings'))
  assert.equal(isActionPath('/products/12/archive'), false)
  assert.equal(isActionPath('/reports/3/../../password'), false)
  assert.equal(isActionPath('/sessions/logout-others'), false)
  assert.equal(isActionPath(''), false)
})
