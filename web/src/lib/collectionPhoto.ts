// The photo and hover motion for a collection tile on the home page.
//
// A collection made in admin can have an empty "Tile photo", which left a
// blank box on the live site. Then the tile picks one of the house photos
// in public/img by words in its slug or name, so it is never empty.

export type CollectionLook = 'cards' | 'ball' | 'tech' | 'clothes' | 'plain'

type Rule = { look: CollectionLook; photo: string; words: string[] }

// Checked in order; the first rule with a word in the slug or name wins.
const rules: Rule[] = [
  { look: 'cards', photo: '/img/cat-playcard.webp', words: ['card', 'deck'] },
  {
    look: 'ball',
    photo: '/img/cat-sports.webp',
    words: ['sport', 'ball', 'foot'],
  },
  {
    look: 'tech',
    photo: '/img/cat-tech.webp',
    words: ['tech', 'drone', 'gadget'],
  },
  {
    look: 'clothes',
    photo: '/img/cat-clothes.webp',
    words: ['cloth', 'wear', 'tee', 'hoodie', 'shirt'],
  },
]

// Used when no rule fits a collection that has no photo of its own.
export const fallbackPhoto = '/img/hero-tall.webp'

function ruleFor(slug: string, name: string): Rule | undefined {
  const text = `${slug} ${name}`.toLowerCase()
  return rules.find((r) => r.words.some((w) => text.includes(w)))
}

// The photo to show, first that exists:
// 1. the tile photo set in admin,
// 2. the title photo (first photo) of the collection's first product,
//    so Playcards shows the Dragon Flame deck (he asked 2026-12-14),
// 3. a house photo that fits the name.
export function collectionPhoto(
  c: { slug: string; name: string; image: string },
  products: { categorySlug: string; images: { src: string }[] }[] = [],
): string {
  const own = c.image.trim()
  if (own !== '') return own
  const first = products.find((p) => p.categorySlug === c.slug && p.images.length > 0)
  if (first) return first.images[0].src
  return ruleFor(c.slug, c.name)?.photo ?? fallbackPhoto
}

// Which hover motion the tile gets (playcards fan out their cards).
export function collectionLook(c: { slug: string; name: string }): CollectionLook {
  return ruleFor(c.slug, c.name)?.look ?? 'plain'
}
