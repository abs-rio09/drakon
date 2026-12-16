import assert from 'node:assert/strict'
import { test } from 'node:test'
import { googleSigninHref, signinErrorText } from './account.ts'

test('googleSigninHref keeps a page of this site and sends the rest to /account', () => {
  assert.equal(googleSigninHref('/product/dragon-flame'), '/api/auth/google/start?next=%2Fproduct%2Fdragon-flame')
  assert.equal(googleSigninHref('/coming-soon?x=1'), '/api/auth/google/start?next=%2Fcoming-soon%3Fx%3D1')
  for (const bad of ['', 'https://evil.example', '//evil.example', '/signin', '/signin?error=off']) {
    assert.equal(googleSigninHref(bad), '/api/auth/google/start?next=%2Faccount', bad)
  }
})

test('signinErrorText has a sentence for every code the API sends', () => {
  assert.equal(signinErrorText(null), null)
  assert.equal(signinErrorText(''), null)
  for (const code of ['off', 'cancelled', 'expired', 'email', 'closed', 'taken', 'google', 'something-new']) {
    const text = signinErrorText(code)
    assert.ok(text && text.endsWith('.'), code)
  }
  assert.notEqual(signinErrorText('cancelled'), signinErrorText('google'))
})
