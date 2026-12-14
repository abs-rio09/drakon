import assert from 'node:assert/strict'
import { test } from 'node:test'
import { backupCodesFile, codeInput, codeLooksComplete, deviceName, loginKindText } from './securityText.ts'

test('deviceName names common browsers', () => {
  const chromeAndroid = 'Mozilla/5.0 (Linux; Android 14; SM-A145F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36'
  const firefoxLinux = 'Mozilla/5.0 (X11; Ubuntu; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0'
  const safariIphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1'
  const edgeWindows = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0'
  assert.equal(deviceName(chromeAndroid), 'Chrome on Android')
  assert.equal(deviceName(firefoxLinux), 'Firefox on Linux')
  assert.equal(deviceName(safariIphone), 'Safari on iPhone or iPad')
  assert.equal(deviceName(edgeWindows), 'Edge on Windows')
  assert.equal(deviceName('curl/8.5.0'), 'curl')
  assert.equal(deviceName(''), 'Unknown device')
  assert.equal(deviceName('something odd'), 'Unknown device')
})

test('the code box keeps app codes and backup codes', () => {
  assert.equal(codeInput('123 456'), '123456')
  assert.equal(codeInput(' abcde-12345 '), 'abcde-12345')
  assert.equal(codeInput('1234567890123'), '12345678901')
  assert.ok(codeLooksComplete('123456'))
  assert.ok(codeLooksComplete('abcde-12345'))
  assert.ok(codeLooksComplete('ABCDE12345'))
  assert.ok(!codeLooksComplete('12345'))
  assert.ok(!codeLooksComplete('1234567'))
  assert.ok(!codeLooksComplete(''))
})

test('backup codes file lists every code', () => {
  const text = backupCodesFile(['aaaaa-11111', 'bbbbb-22222'], new Date('2026-12-13T05:00:00Z'))
  assert.match(text, /made 2026-12-13/)
  assert.ok(text.includes('\naaaaa-11111\nbbbbb-22222\n'))
})

test('every new login kind has a sentence', () => {
  for (const k of ['CODE_WRONG', 'BACKUP_CODE_USED', 'TWO_STEP_ON', 'TWO_STEP_OFF'] as const) assert.ok(loginKindText[k].text)
})
