import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { ask, clearApiCache, prefetchApi, remembered } from './apiCache.ts'

beforeEach(clearApiCache)

// A question whose answer the test sends when it wants to.
function question<T>() {
  let answer: (data: T) => void = () => {}
  let fail: (err: Error) => void = () => {}
  const promise = new Promise<T>((resolve, reject) => {
    answer = resolve
    fail = reject
  })
  return { load: () => promise, answer, fail }
}

test('the same question asked twice at once is sent once', async () => {
  let sent = 0
  const load = async () => ++sent
  assert.deepEqual(await Promise.all([ask('a', load), ask('a', load)]), [1, 1])
  assert.equal(sent, 1)
  assert.equal(remembered('a'), 1)
})

test('a slow old answer does not replace a newer one', async () => {
  const old = question<string>()
  const oldAnswer = ask('stock', old.load)
  await ask('stock', async () => 'new', true)
  old.answer('old')
  assert.equal(await oldAnswer, 'old') // whoever asked still gets it
  assert.equal(remembered('stock'), 'new')
})

test('an answer asked for before the cache was cleared is not remembered', async () => {
  const before = question<string>()
  const waiting = ask('stock', before.load)
  clearApiCache()
  before.answer('5 left')
  await waiting
  assert.equal(remembered('stock'), undefined)
  // and the next page asks again instead of waiting for the old question
  assert.equal(await ask('stock', async () => '4 left'), '4 left')
  assert.equal(remembered('stock'), '4 left')
})

test('an error is passed on, not remembered, and the question can be asked again', async () => {
  await assert.rejects(ask('a', async () => Promise.reject(new Error('down'))), /down/)
  assert.equal(remembered('a'), undefined)
  assert.equal(await ask('a', async () => 'up'), 'up')
})

test('prefetch asks only for what is not known, and stays quiet about errors', async () => {
  let sent = 0
  const load = async () => ++sent
  await ask('a', load)
  prefetchApi('a', load)
  assert.equal(sent, 1)
  prefetchApi('b', async () => Promise.reject(new Error('down')))
  await new Promise((next) => setTimeout(next))
  assert.equal(remembered('b'), undefined)
})
