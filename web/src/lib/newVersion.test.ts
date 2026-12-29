import assert from 'node:assert/strict'
import { test } from 'node:test'
import { recoverMissingFile, type Browser } from './newVersion.ts'

const missing = new TypeError('Failed to fetch dynamically imported module: https://shop.test/assets/engine-1.js')

// A page that runs main-1.js; `live` is the script the website has now.
function setup(live: string, file: { type: string; status?: number } = { type: 'text/html' }) {
  const saved = new Map<string, string>()
  const seen = { reloads: 0, asked: [] as string[] }
  const browser: Browser = {
    fetch: async (url, init) => {
      seen.asked.push(`${url} ${init.cache}`)
      if (url === '/') return new Response(`<script type="module" src="/assets/${live}"></script>`)
      return new Response('x', { status: file.status ?? 200, headers: { 'Content-Type': file.type } })
    },
    storage: () => ({ getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => void saved.set(k, v) }) as Storage,
    mainScript: () => 'https://shop.test/assets/main-1.js',
    reload: () => void seen.reloads++,
    now: () => 1_800_000_000_000,
  }
  return { browser, seen }
}

test('a page from before a deploy reloads once, never in a loop', async () => {
  const { browser, seen } = setup('main-2.js')
  await recoverMissingFile(missing, browser)
  await recoverMissingFile(missing, browser)
  assert.equal(seen.reloads, 1)
})

test('same version, wrong answer remembered: the file is asked for again, then a reload', async () => {
  const { browser, seen } = setup('main-1.js', { type: 'text/javascript' })
  await recoverMissingFile(missing, browser)
  assert.deepEqual(seen.asked, ['/ no-store', 'https://shop.test/assets/engine-1.js reload'])
  assert.equal(seen.reloads, 1)
})

test('no reload when it would not help', async () => {
  const stillWrong = setup('main-1.js')
  await recoverMissingFile(missing, stillWrong.browser)
  assert.equal(stillWrong.seen.reloads, 0)

  const noName = setup('main-1.js', { type: 'text/javascript' })
  await recoverMissingFile(new TypeError('Importing a module script failed.'), noName.browser)
  assert.equal(noName.seen.reloads, 0)

  const offline = setup('main-2.js')
  await recoverMissingFile(missing, { ...offline.browser, fetch: () => Promise.reject(new TypeError('offline')) })
  assert.equal(offline.seen.reloads, 0)

  const blocked = setup('main-2.js')
  await recoverMissingFile(missing, { ...blocked.browser, storage: () => { throw new Error('blocked') } })
  assert.equal(blocked.seen.reloads, 0)
})
