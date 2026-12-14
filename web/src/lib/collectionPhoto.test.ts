import assert from 'node:assert/strict'
import { test } from 'node:test'
import { collectionLook, collectionPhoto, fallbackPhoto } from './collectionPhoto.ts'

test('collectionPhoto: keeps the photo set in admin', () => {
  assert.equal(
    collectionPhoto({
      slug: 'playcards',
      name: 'Playcards',
      image: '/img/x.webp',
    }),
    '/img/x.webp',
  )
})

test('collectionPhoto: an empty photo gets a house photo that fits', () => {
  const cases: [string, string, string][] = [
    ['playcards', 'Playcards', '/img/p-dragon-flame-deck-2-box.webp'],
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

test('collectionPhoto: a collection with no house photo uses its first product photo', () => {
  const products = [
    { categorySlug: 'clothes', images: [{ src: '/img/tee.webp' }] },
    { categorySlug: 'keyrings', images: [] },
    { categorySlug: 'keyrings', images: [{ src: '/img/ring-1.webp' }, { src: '/img/ring-2.webp' }] },
    { categorySlug: 'playcards', images: [{ src: '/img/faces.webp' }] },
  ]
  assert.equal(collectionPhoto({ slug: 'keyrings', name: 'Keyrings', image: '' }, products), '/img/ring-1.webp')
  // Playcards keeps the deck box, not the product's first photo (the face sheet).
  assert.equal(
    collectionPhoto({ slug: 'playcards', name: 'Playcards', image: '' }, products),
    '/img/p-dragon-flame-deck-2-box.webp',
  )
  // A photo set in admin still wins.
  assert.equal(
    collectionPhoto({ slug: 'keyrings', name: 'Keyrings', image: '/img/own.webp' }, products),
    '/img/own.webp',
  )
})
