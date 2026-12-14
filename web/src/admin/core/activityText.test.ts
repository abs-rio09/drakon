import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { actionName, actionNames, changeLines, fieldName, groupByRequest, rowTitle, valueText } from './activityText.ts'
import type { ActivityEntry } from './types'

const entry = (p: Partial<ActivityEntry>): ActivityEntry => ({
  id: 1,
  at: '2026-12-12T10:00:00Z',
  requestId: 'r1',
  action: 'PUT /api/admin/settings',
  targetTable: 'settings',
  targetId: 'cod_confirm_hours',
  targetLabel: 'cod_confirm_hours',
  op: 'UPDATE',
  before: null,
  after: null,
  ...p,
})

test('every admin change route in the Go table has a sentence', () => {
  const go = readFileSync(new URL('../../../../api/internal/httpapi/admin_routes.go', import.meta.url), 'utf8')
  const routes = [...go.matchAll(/\{"(POST|PUT|DELETE)", "([^"]+)"/g)].map((m) => `${m[1]} ${m[2]}`)
  assert.ok(routes.length > 20, 'read the route table')
  // Not in the audit log: sessions and passwords (logins have their own history).
  const skip = new Set([
    'POST /api/admin/logout', 'POST /api/admin/password', 'POST /api/admin/confirm', 'POST /api/admin/sessions/logout-others',
    // 2-step login changes go to the login history, not the audit log
    'POST /api/admin/two-step/setup',
    'POST /api/admin/two-step/enable',
    'POST /api/admin/two-step/disable',
    'POST /api/admin/two-step/backup-codes',
  ])
  for (const r of routes) if (!skip.has(r)) assert.ok(actionNames[r], `no sentence for ${r}`)
  assert.equal(actionName('GET /api/admin/new-thing'), 'GET /api/admin/new-thing')
})

test('values read like a person wrote them', () => {
  assert.equal(valueText('price_paisa', 160000), '৳1,600')
  assert.equal(valueText('is_active', false), 'no')
  assert.equal(valueText('note', ''), 'empty')
  assert.equal(valueText('free_over_paisa', null), 'empty')
  assert.equal(valueText('value', 48), '48')
  assert.equal(valueText('story', 'x'.repeat(200)).length, 80)
  assert.equal(fieldName('price_paisa'), 'price')
  assert.equal(fieldName('is_active'), 'on')
  assert.equal(fieldName('free_over_paisa'), 'free over')
})

test('a change shows from and to', () => {
  const lines = changeLines(entry({ before: { value: 48 }, after: { value: 36 } }))
  assert.deepEqual(lines, [{ field: 'value', from: '48', to: '36' }])
})

test('an added row shows its main fields, not ids or times', () => {
  const lines = changeLines(
    entry({
      op: 'INSERT',
      targetTable: 'product_variants',
      targetLabel: 'Metal',
      after: { id: 9, product_id: 3, label: 'Metal', price_paisa: 90000, sku: '', created_at: 'x' },
    }),
  )
  assert.deepEqual(lines, [
    { field: 'label', to: 'Metal' },
    { field: 'price', to: '৳900' },
  ])
  assert.equal(rowTitle(entry({ op: 'INSERT', targetTable: 'product_variants', targetLabel: 'Metal', targetId: '9' })), 'Variant · Metal · added')
  assert.equal(rowTitle(entry({})), 'Setting · cod_confirm_hours')
  assert.equal(rowTitle(entry({ targetTable: 'payments', targetLabel: '', targetId: '4' })), 'Payment · #4')
})

test('rows of one action are grouped, in order', () => {
  const g = groupByRequest([entry({ id: 3, requestId: 'b' }), entry({ id: 2, requestId: 'b' }), entry({ id: 1, requestId: 'a' })])
  assert.deepEqual(
    g.map((x) => [x.requestId, x.entries.length]),
    [
      ['b', 2],
      ['a', 1],
    ],
  )
})
