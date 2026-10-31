import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { ApiError, apiFetch } from './api.ts'

const realFetch = globalThis.fetch
afterEach(() => {
  globalThis.fetch = realFetch
})

function answer(body: string, status = 200) {
  globalThis.fetch = async () => new Response(body, { status })
}

test('apiFetch returns the parsed JSON', async () => {
  answer('{"status":"ok"}')
  assert.deepEqual(await apiFetch('/api/health'), { status: 'ok' })
})

test('a 200 answer that is not JSON is an error, not empty data', async () => {
  // The free host can answer with its own HTML page while the server wakes up.
  answer('<!doctype html><title>Waking up</title>')
  await assert.rejects(apiFetch('/api/settings/public'), (err: ApiError) => err.code === 'UNAVAILABLE')
})

test('the API error shape keeps its code, message and fields', async () => {
  answer('{"error":{"code":"VALIDATION","message":"Fix it.","fields":{"phone":"Bad"}}}', 422)
  await assert.rejects(apiFetch('/api/orders'), (err: ApiError) => {
    assert.equal(err.status, 422)
    assert.equal(err.message, 'Fix it.')
    assert.deepEqual(err.fields, { phone: 'Bad' })
    return true
  })
})

test('an error answer that is not JSON becomes UNAVAILABLE', async () => {
  answer('<html>Bad gateway</html>', 502)
  await assert.rejects(apiFetch('/api/products'), (err: ApiError) => err.code === 'UNAVAILABLE' && err.status === 502)
})

test('no connection becomes NETWORK', async () => {
  globalThis.fetch = async () => {
    throw new TypeError('Failed to fetch')
  }
  await assert.rejects(apiFetch('/api/products'), (err: ApiError) => err.code === 'NETWORK')
})
