// A product summary as a description: one line, at most about 160 letters.
export function shortDescription(text: string, max = 160): string {
  const t = text.replace(/\s+/g, ' ').trim()
  if (t.length <= max) return t
  const cut = t.slice(0, max - 1)
  return cut.slice(0, cut.lastIndexOf(' ') > 80 ? cut.lastIndexOf(' ') : cut.length) + '…'
}

// The plural of a variant kind the admin typed ("Size", "Finish", "Box",
// "Battery"), in lower case: "sizes", "finishes", "boxes", "batteries".
// Simple English rules only; the kind is a short English word.
export function pluralKind(kind: string): string {
  const w = kind.trim().toLowerCase()
  if (w === '') return 'options'
  if (/(s|x|z|ch|sh)$/.test(w)) return w + 'es'
  if (/[^aeiou]y$/.test(w)) return w.slice(0, -1) + 'ies'
  return w + 's'
}

// A number with its word, singular for exactly 1: countOf(1, 'hour') is
// "1 hour", countOf(48, 'hour') is "48 hours". The admin can set the hours
// and days in Admin > Settings down to 1.
export function countOf(n: number, singular: string, plural = singular + 's'): string {
  return `${n} ${n === 1 ? singular : plural}`
}

// "a size", "an edition": the article for a word the admin typed (the
// variant kind). Simple English rule by the first letter, enough for short
// kind names like Size, Material, Edition, Colour.
export function withArticle(word: string): string {
  const w = word.trim()
  return (/^[aeiou]/i.test(w) ? 'an ' : 'a ') + w
}
