import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ApiError } from '../../lib/api.ts'
import { orderErrorText } from './orderError.ts'

test('no answer from the server: the buyer hears that the order may be placed', () => {
  for (const code of ['NETWORK', 'UNAVAILABLE', 'API_UNREACHABLE']) {
    assert.match(orderErrorText(new ApiError(0, code, 'x')), /do not know if your order reached us/, code)
  }
})

test('an answer from the server is shown as it is', () => {
  assert.equal(orderErrorText(new ApiError(409, 'OUT_OF_STOCK', 'Only 1 left.')), 'Only 1 left.')
  assert.equal(orderErrorText(new ApiError(409, 'UNAVAILABLE', 'This piece is sold out.')), 'This piece is sold out.')
  assert.equal(orderErrorText(new ApiError(422, 'VALIDATION', 'x', { phone: 'Bad' })), 'Some details need fixing.')
  assert.equal(orderErrorText(new Error('bug')), 'Something went wrong. Please try again.')
})
