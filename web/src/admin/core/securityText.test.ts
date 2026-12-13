import assert from 'node:assert/strict'
import { test } from 'node:test'
import { deviceName } from './securityText.ts'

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
