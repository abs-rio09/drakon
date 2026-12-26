import assert from 'node:assert/strict'
import { test } from 'node:test'
import { archFrames, carvings, columns, hallFrames, makePlan, rows } from './scene/framePlan.ts'

test('every frame in the river hall has its own carving', () => {
  const plan = makePlan()
  const cells = hallFrames()
  const used = cells.map(({ column, row }) => plan[row * columns + column])
  assert.equal(cells.length, 170)
  assert.ok(used.every((n) => n > 0))
  assert.equal(new Set(used).size, cells.length)
})

test('no two carvings are the same drawing', () => {
  assert.equal(new Set(carvings).size, carvings.length)
  assert.equal(new Set(carvings.map((c) => String(c).replace(/^\w+/, ''))).size, carvings.length)
})

test('frames do not share a place in the plan', () => {
  const all = [...hallFrames(), ...archFrames()]
  assert.ok(all.every(({ column, row }) => column >= 0 && column < columns && row >= 0 && row < rows))
  assert.equal(new Set(all.map(({ column, row }) => `${column},${row}`)).size, all.length)
})

test('the picture has room for every carving and one plain place', () => {
  assert.ok(carvings.length + 1 <= 14 * 14)
})
