import assert from 'node:assert/strict'
import { test } from 'node:test'
import { productPhotoName } from './photoName.ts'

// A view-transition-name must be a CSS identifier: it may not start with a
// digit, and only letters, digits, "-" and "_" are safe. The API allows slugs
// matching ^[a-z0-9]+(-[a-z0-9]+)*$ (products/edit.go), so a slug like
// "2026-cup" must still give a valid name.
const cssIdent = /^-?[A-Za-z_][A-Za-z0-9_-]*$/

test('productPhotoName gives a valid CSS name for every slug the API allows', () => {
  for (const slug of ['dragon-card', '2026-cup', 'a', '9', 'x-1-2-3']) {
    const name = productPhotoName(slug)
    assert.match(name, cssIdent, slug)
  }
})

test('productPhotoName gives different names for different products', () => {
  assert.notEqual(productPhotoName('dragon-card'), productPhotoName('dragon-cards'))
})
