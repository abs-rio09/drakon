import assert from 'node:assert/strict'
import { test } from 'node:test'
import { collectionLook, collectionPhoto, fallbackPhoto } from './collectionPhoto.ts'

test('collectionPhoto: keeps the photo set in admin', () => {
  assert.equal(collectionPhoto({ slug: 'playcards', name: 'Playcards', image: '/img/x.webp' }), '/img/x.webp')
})

test('collectionPhoto: an empty photo gets a house photo that fits', () => {
  const cases: [string, string, string][] = [
    ['playcards', 'Playcards', '/img/cat-playcard.webp'],
    ['sports-toys', 'Sports toys', '/img/cat-sports.webp'],
    ['tech-toys', 'Tech toys', '/img/cat-tech.webp'],
    ['clothes', 'Clothes', '/img/cat-clothes.webp'],
    ['keyrings', 'Keyrings', fallbackPhoto],
  ]
  for (const [slug, name, want] of cases) {
    assert.equal(collectionPhoto({ slug, name, image: '  ' }), want, slug)
  }
})

test('collectionLook: playcards fan out, unknown ones stay plain', () => {
  assert.equal(collectionLook({ slug: 'playcards', name: 'Playcards' }), 'cards')
  assert.equal(collectionLook({ slug: 'x', name: 'Football gear' }), 'ball')
  assert.equal(collectionLook({ slug: 'keyrings', name: 'Keyrings' }), 'plain')
})
