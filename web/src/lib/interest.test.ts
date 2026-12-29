import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { forgetInterest, isInterested, rememberInterest, replaceInterests, resetVisitor, subscribeInterests, visitorKey } from './interest.ts'

const savedName = 'drakon.interested'

// A small browser: storage that can be made to refuse, and "storage" events.
let saved: Map<string, string>
let refuses: boolean
let events: EventTarget
let added: number

beforeEach(() => {
  saved = new Map()
  refuses = false
  events = new EventTarget()
  added = 0
  Object.assign(globalThis, {
    window: {
      localStorage: {
        getItem: (name: string) => saved.get(name) ?? null,
        setItem: (name: string, value: string) => {
          if (refuses) throw new DOMException('full', 'QuotaExceededError')
          saved.set(name, value)
        },
      },
      addEventListener: (name: string, fn: EventListener) => {
        added++
        events.addEventListener(name, fn)
      },
      removeEventListener: (name: string, fn: EventListener) => {
        added--
        events.removeEventListener(name, fn)
      },
    },
  })
  resetVisitor() // forget what the test before kept in memory
})

test('a heart is filled, stays after a reload, and can be taken back', () => {
  rememberInterest('deck')
  rememberInterest('deck')
  assert.equal(isInterested('deck'), true)
  assert.equal(saved.get(savedName), '["deck"]')
  forgetInterest('deck')
  assert.equal(isInterested('deck'), false)
})

test('when the browser refuses to save, hearts and the visitor key still work', () => {
  refuses = true
  rememberInterest('deck')
  assert.equal(isInterested('deck'), true)
  const key = visitorKey()
  assert.match(key, /^[A-Za-z0-9-]{16,64}$/)
  assert.equal(visitorKey(), key)
})

test('broken saved text is an empty list, not an error', () => {
  saved.set(savedName, '{"not": "a list"')
  assert.equal(isInterested('deck'), false)
  saved.set(savedName, '["deck", 5, null]')
  assert.equal(isInterested('deck'), true)
})

test('all hearts share one listener, and hear about another tab', () => {
  let told = 0
  const stops = [1, 2, 3].map(() => subscribeInterests(() => told++))
  assert.equal(added, 1)
  saved.set(savedName, '["ball"]') // another tab saved this
  events.dispatchEvent(Object.assign(new Event('storage'), { key: savedName }))
  assert.equal(told, 3)
  assert.equal(isInterested('ball'), true)
  events.dispatchEvent(Object.assign(new Event('storage'), { key: 'something-else' }))
  assert.equal(told, 3)
  stops.forEach((stop) => stop())
  assert.equal(added, 0)
})

test('the account list replaces the hearts; only the last 200 are kept', () => {
  replaceInterests(['a', 'a', 'b'])
  assert.equal(saved.get(savedName), '["a","b"]')
  replaceInterests(Array.from({ length: 205 }, (_, i) => `p${i}`))
  assert.equal(isInterested('p4'), false)
  assert.equal(isInterested('p204'), true)
})

test('signing out makes a new visitor with no hearts', () => {
  const before = visitorKey()
  rememberInterest('deck')
  resetVisitor()
  assert.equal(isInterested('deck'), false)
  assert.notEqual(visitorKey(), before)
})
