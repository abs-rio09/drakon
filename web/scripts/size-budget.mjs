// Speed budget for the first download (run after `npm run build`).
// Visitors are mostly on phones and mobile data in Bangladesh: every KB of
// the first download is time before they see a product. This fails the
// GitHub check when a change makes the first download bigger than the
// budget, so the site cannot quietly get slower. Sizes are gzip, as sent.
//
// Raise a number only on purpose, with a reason in the commit message.
import { readdirSync, readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'

const budgetKB = {
  // index-*.js: React, the router and every page that is not lazy.
  mainJs: 130,
  // index-*.css: all the styles (Tailwind).
  css: 18,
  // engine-*.js: the 3D world, downloaded only when the visitor scrolls to it.
  // 175 -> 200 (2026-12-26): about 180 different carvings for the wall frames.
  engineJs: 200,
}

const dir = new URL('../dist/assets/', import.meta.url)
const files = readdirSync(dir)
const gz = (name) => gzipSync(readFileSync(new URL(name, dir))).length / 1024

function one(pattern) {
  const found = files.filter((f) => pattern.test(f))
  if (found.length !== 1) throw new Error(`expected one file like ${pattern}, found ${found.length}: run npm run build first`)
  return found[0]
}

const checks = [
  ['mainJs', one(/^index-[\w-]+\.js$/)],
  ['css', one(/^index-[\w-]+\.css$/)],
  ['engineJs', one(/^engine-[\w-]+\.js$/)],
]

let failed = false
for (const [key, file] of checks) {
  const kb = gz(file)
  const ok = kb <= budgetKB[key]
  if (!ok) failed = true
  console.log(`${ok ? 'OK  ' : 'OVER'} ${file}: ${kb.toFixed(1)} KB gzip (budget ${budgetKB[key]} KB)`)
}
if (failed) {
  console.error('\nThe first download got bigger than the speed budget. Make the new code lazy, or raise the budget on purpose.')
  process.exit(1)
}
