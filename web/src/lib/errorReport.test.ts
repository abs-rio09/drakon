import assert from 'node:assert/strict'
import { test } from 'node:test'
import { errorText, isNoise } from './errorReport.ts'

test('errorText makes one short line', () => {
  assert.equal(errorText(new TypeError('x is undefined')), 'TypeError: x is undefined')
  assert.equal(errorText('  two\n  lines  '), 'two lines')
  assert.equal(errorText({ code: 1 }), '{"code":1}')
  assert.equal(errorText(undefined), 'undefined')
  assert.equal(errorText('x'.repeat(500)).length, 300)
})

test('isNoise skips extensions and empty cross-site errors', () => {
  assert.equal(isNoise('Script error.'), true)
  assert.equal(isNoise(''), true)
  assert.equal(isNoise('ResizeObserver loop limit exceeded'), true)
  assert.equal(isNoise('TypeError: boom', 'chrome-extension://abc/x.js'), true)
  assert.equal(isNoise('TypeError: boom', 'https://drakon.abubakkar.workers.dev/assets/index.js'), false)
})
