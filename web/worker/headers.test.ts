import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const read = (name: string) => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8')
const policy = /Content-Security-Policy: (.+)/.exec(read('public/_headers'))?.[1] ?? ''

// The browser runs an inline script only when its hash is in the policy.
// Without this test, a small edit in index.html would switch it off quietly.
test('every inline script of index.html is allowed by its hash', () => {
  const scripts = [...read('index.html').matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\b[^>]*>/gi)]
  const inline = scripts.filter(([, attributes]) => !/\bsrc=/i.test(attributes)).map(([, , code]) => code)
  assert.ok(inline.length > 0)
  for (const script of inline) {
    const hash = createHash('sha256').update(script).digest('base64')
    assert.ok(policy.includes(`'sha256-${hash}'`), `put 'sha256-${hash}' in script-src in public/_headers`)
  }
})

test('scripts from anywhere else stay forbidden', () => {
  const scripts = /script-src ([^;]+)/.exec(policy)?.[1] ?? ''
  assert.doesNotMatch(scripts, /unsafe|https?:|\*/)
  assert.match(policy, /default-src 'self'/)
  assert.match(policy, /frame-ancestors 'none'/)
})

// Cloudflare ignores a line longer than 2,000 characters.
test('no header line is too long for Cloudflare', () => {
  for (const line of read('public/_headers').split('\n')) assert.ok(line.length < 2000)
})
