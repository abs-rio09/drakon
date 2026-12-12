import assert from 'node:assert/strict'
import { test } from 'node:test'
import { activeItem, bottomBarItems, navGroups, navItems } from './nav.ts'

test('every menu address is unique and under /admin', () => {
  const tos = navItems.map((i) => i.to)
  assert.equal(new Set(tos).size, tos.length)
  for (const to of tos) assert.ok(to === '/admin' || to.startsWith('/admin/'), to)
})

test('every group has at least one item', () => {
  for (const g of navGroups) assert.ok(g.items.length > 0, g.label)
})

test('the phone bottom bar has 4 items, so "More" makes 5', () => {
  assert.equal(bottomBarItems.length, 4)
})

test('the right item lights up', () => {
  const lit = (path: string, search = '') => activeItem(path, search)?.label
  assert.equal(lit('/admin'), 'Dashboard')
  assert.equal(lit('/admin/orders'), 'Orders')
  assert.equal(lit('/admin/orders/DK-1042'), 'Orders')
  assert.equal(lit('/admin/products'), 'Products')
  assert.equal(lit('/admin/products', '?status=COMING_SOON'), 'Coming soon')
  assert.equal(lit('/admin/products', '?status=COMING_SOON&q=card'), 'Coming soon')
  assert.equal(lit('/admin/products', '?status=DRAFT'), 'Products')
  assert.equal(lit('/admin/products/12'), 'Products')
  assert.equal(lit('/admin/settings'), 'Settings')
  assert.equal(lit('/admin/nothing-here'), undefined)
  // "/admin/orders-old" is not inside "/admin/orders"
  assert.equal(lit('/admin/orders-old'), undefined)
})
