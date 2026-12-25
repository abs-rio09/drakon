import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  cleanNet,
  cleanPath,
  cleanSrc,
  isShareTag,
  nextArrival,
  readArrival,
  shareUrl,
  dayFlags,
  dhakaDay,
  isTracked,
  LayoutShifts,
  referrerHost,
  scrollPercent,
  sessionId,
  sessionIdleMs,
  trackingAllowed,
  VisibleTimer,
  type KeyStore,
} from './analytics.ts'

function store(): KeyStore & { data: Map<string, string> } {
  const data = new Map<string, string>()
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) }
}

test('admin pages are never counted', () => {
  assert.equal(isTracked('/admin'), false)
  assert.equal(isTracked('/admin/orders'), false)
  assert.equal(isTracked('/'), true)
  assert.equal(isTracked('/administrator-guide'), true)
})

test('paths lose query, hash and trailing slash; order numbers are hidden', () => {
  assert.equal(cleanPath('/shop/'), '/shop')
  assert.equal(cleanPath('/search?q=my+name'), '/search')
  assert.equal(cleanPath('/product/flame#photos'), '/product/flame')
  assert.equal(cleanPath('/order/DK-1042'), '/order/:number')
  assert.equal(cleanPath(''), '/')
  assert.equal(cleanPath('/' + 'a'.repeat(300)).length, 120)
})

test('the src tag is lowercase and safe, utm_source is the fallback', () => {
  assert.equal(cleanSrc('?src=WhatsApp-Family'), 'whatsapp-family')
  assert.equal(cleanSrc('?utm_source=google'), 'google')
  assert.equal(cleanSrc('?src=<script>alert(1)</script>'), 'scriptalert1script')
  assert.equal(cleanSrc(''), '')
  assert.equal(cleanSrc('?src=' + 'x'.repeat(99)).length, 40)
})

test('referrer keeps only the site name, and not our own site', () => {
  assert.equal(referrerHost('https://www.google.com/search?q=drakon', 'drakon.example'), 'google.com')
  assert.equal(referrerHost('https://drakon.example/shop', 'drakon.example'), '')
  assert.equal(referrerHost('', 'drakon.example'), '')
  assert.equal(referrerHost('not a url', 'drakon.example'), '')
})

test('Global Privacy Control or Do Not Track turns counting off', () => {
  assert.equal(trackingAllowed({}), true)
  assert.equal(trackingAllowed({ doNotTrack: '1' }), false)
  assert.equal(trackingAllowed({ globalPrivacyControl: true }), false)
})

test('the day follows Dhaka time, not UTC', () => {
  // 19:00 UTC on 11 Dec is already 01:00 on 12 Dec in Dhaka.
  assert.equal(dhakaDay(new Date('2026-12-11T19:00:00Z')), '2026-12-12')
  assert.equal(dhakaDay(new Date('2026-12-11T17:00:00Z')), '2026-12-11')
})

test('a session continues while active and restarts after 30 quiet minutes', () => {
  const s = store()
  let n = 0
  const rand = () => `id-number-${++n}`
  const a = sessionId(s, 1_000, rand)
  const b = sessionId(s, 1_000 + sessionIdleMs - 1, rand)
  assert.equal(a, b)
  const c = sessionId(s, 1_000 + 2 * sessionIdleMs, rand)
  assert.notEqual(c, b)
  s.data.set('drakon_session', '{broken')
  assert.ok(sessionId(s, 5, rand).startsWith('id-number-'))
})

test('day flags: first visit, same day, and a returning visitor', () => {
  const s = store()
  assert.deepEqual(dayFlags(s, '2026-12-12'), { nd: 1, rv: 0 })
  assert.deepEqual(dayFlags(s, '2026-12-12'), { nd: 0, rv: 0 })
  assert.deepEqual(dayFlags(s, '2026-12-13'), { nd: 1, rv: 1 })
  assert.equal(s.data.get('drakon_day'), '2026-12-13') // only a date is kept
})

test('visible time stops while the tab is hidden', () => {
  const t = new VisibleTimer(0)
  t.pause(70_000) // 1:10 reading
  t.resume(130_000) // 1:00 in another app
  assert.equal(t.take(180_000), 120_000) // 0:50 more = 2:00
  assert.equal(t.take(185_000), 5_000) // counting goes on after take()
  const hidden = new VisibleTimer(0, false)
  assert.equal(hidden.take(60_000), 0)
})

test('one time report is capped at 30 minutes', () => {
  const t = new VisibleTimer(0)
  assert.equal(t.take(5 * 60 * 60 * 1000), 30 * 60 * 1000)
})

test('scroll percent', () => {
  assert.equal(scrollPercent(0, 800, 600), 100) // page shorter than the screen
  assert.equal(scrollPercent(0, 800, 3200), 25)
  assert.equal(scrollPercent(2400, 800, 3200), 100)
})

test('connection names: only what browsers send', () => {
  assert.equal(cleanNet('4g'), '4g')
  assert.equal(cleanNet('slow-2g'), 'slow-2g')
  assert.equal(cleanNet('wifi'), '')
  assert.equal(cleanNet(undefined), '')
})

test('layout shift: the biggest window, shifts after a tap left out', () => {
  const s = new LayoutShifts()
  s.add(0.05, 100, false)
  s.add(0.05, 600, false) // same window: 0.1
  s.add(0.5, 900, true) // right after a tap: not counted
  s.add(0.02, 3000, false) // more than 1 s later: a new window
  assert.equal(Math.round(s.max * 1000), 100)
  const long = new LayoutShifts()
  for (let at = 0; at < 8000; at += 500) long.add(0.01, at, false) // a window ends after 5 s
  assert.ok(long.max <= 0.11)
})

test('a shared link carries only the share tag, and the tag survives cleanSrc', () => {
  const url = shareUrl('https://shop.example/product/glow-panda?q=x#top', 'wa')
  assert.equal(url, 'https://shop.example/product/glow-panda?src=share-wa')
  const tag = cleanSrc(new URL(url).search)
  assert.equal(tag, 'share-wa')
  assert.ok(isShareTag(tag))
  assert.ok(!isShareTag('whatsapp'))
  assert.ok(!isShareTag('share-x'))
})

test('the last site or tag that brought the visitor gets the credit for a heart', () => {
  const wa = { ref: '', src: 'share-wa' }
  assert.deepEqual(nextArrival(null, { ref: '', src: '' }), { ref: '', src: '' })
  assert.deepEqual(nextArrival({ ref: 'google.com', src: '' }, wa), wa)
  assert.deepEqual(nextArrival(wa, { ref: '', src: '' }), wa) // a click inside the shop keeps it
  assert.deepEqual(readArrival(JSON.stringify(wa)), wa)
  assert.equal(readArrival('not json'), null)
  assert.equal(readArrival('{"ref":1}'), null)
})
