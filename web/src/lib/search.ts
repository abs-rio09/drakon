// Coming soon pieces are not in the shop's search answer (that lists what is
// on sale), so the search page looks through them itself. The same rule as
// the server: every word must be in the name. Here the kind counts too
// ("sports toy", "key-ring").
export function matchesSearch(product: { name: string; kind: string }, query: string): boolean {
  const text = `${product.name} ${product.kind}`.toLowerCase()
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  return words.length > 0 && words.every((w) => text.includes(w))
}

// The search page asks for this many results at once (no paging yet).
export const searchPageSize = 48

// The line above the search results. When there are more matches than one
// page shows, it says so ("Showing 48 of 120 …"), so nothing goes missing
// silently (open question 24).
export function searchSummary(query: string, shown: number, total: number): string {
  if (total === 0) return `Nothing found for "${query}".`
  const noun = total === 1 ? 'result' : 'results'
  if (shown < total) return `Showing ${shown} of ${total} ${noun} for "${query}". Add a word to narrow it down.`
  return `${total} ${noun} for "${query}"`
}

// Words to search for from a product address that does not exist (a link
// cut short or mistyped): "dragon-flame-card-ed0" -> "dragon flame card".
// Only real words (3 letters or more, not just digits), at most 3, because
// every search word must match. "" when nothing useful is left.
export function wordsFromSlug(slug: string): string {
  return slug
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3 && !/^\d+$/.test(w))
    .slice(0, 3)
    .join(' ')
}
