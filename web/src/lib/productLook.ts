// How a product moves on the front page, worked out from the product itself.
//
// Nobody sets this by hand: it comes from the words in "What it is", then the
// name, then the collection. A product added in admin gets its own movement
// at once; when no word fits, it simply hangs in the air.

export type Motion =
  | 'cards' // turns over like a playing card, embers rise
  | 'glow' // breathes like a night light, soft balls of light
  | 'ball' // rolls, sparks fly up from the ground
  | 'swing' // hangs from above and swings (key-rings, charms)
  | 'fly' // hovers like a drone, the air blows outward
  | 'cloth' // moves like cloth on a line
  | 'float' // everything else

// Checked in order; the first rule with a fitting word wins. A word fits at
// the start of a word in the text: "light" fits "lights", not "delight".
const rules: { motion: Motion; words: string[] }[] = [
  { motion: 'swing', words: ['key-ring', 'keyring', 'key ring', 'keychain', 'charm', 'pendant', 'lantern'] },
  { motion: 'ball', words: ['ball', 'football', 'basketball', 'goal', 'sport'] },
  { motion: 'fly', words: ['drone', 'plane', 'rocket', 'copter', 'helicopter'] },
  { motion: 'glow', words: ['light', 'night light', 'lamp', 'glow', 'led'] },
  { motion: 'cloth', words: ['cloth', 'tee', 't-shirt', 'shirt', 'hoodie', 'jacket', 'cap'] },
  { motion: 'cards', words: ['card', 'playcard', 'deck', 'sleeve'] },
]

function motionIn(text: string): Motion | undefined {
  return rules.find((r) => r.words.some((w) => new RegExp(`(^|[^a-z])${w}`, 'i').test(text)))?.motion
}

export function motionOf(product: { kind: string; name: string; categorySlug: string }): Motion {
  return motionIn(product.kind) ?? motionIn(product.name) ?? motionIn(product.categorySlug) ?? 'float'
}
