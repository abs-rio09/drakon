// The memory behind useApi: answers we already have, and questions already
// on the way. No React here, so apiCache.test.ts can check it.
//
// Two rules keep old numbers off the page:
// - The newest question wins. If a slow old answer arrives after a newer
//   one, it is not remembered.
// - After clearApiCache() (an order was placed, an admin saved a change),
//   answers to questions asked before it are not remembered either.

type Answer = { data: unknown; askedAt: number }

const answers = new Map<string, Answer>()
const onTheWay = new Map<string, Promise<unknown>>()

// A counter, not a clock: every question gets the next number.
let counter = 0
let clearedAt = 0

// Forget every remembered answer (after an order, stock has changed).
export function clearApiCache(): void {
  answers.clear()
  onTheWay.clear()
  clearedAt = ++counter
}

// The remembered answer, or undefined.
export function remembered<T>(key: string): T | undefined {
  return answers.get(key)?.data as T | undefined
}

// Asks the server, and remembers the answer. Two parts of a page that open
// together and need the same answer ask only once. fresh: ask again even if
// the same question is on the way (Try again, or a refresh after a save).
export function ask<T>(key: string, load: () => Promise<T>, fresh = false): Promise<T> {
  const running = onTheWay.get(key)
  if (running && !fresh) return running as Promise<T>

  const askedAt = ++counter
  const asked = load().then((data) => {
    const known = answers.get(key)
    if (askedAt > clearedAt && (!known || askedAt > known.askedAt)) answers.set(key, { data, askedAt })
    return data
  })
  onTheWay.set(key, asked)
  const done = () => {
    if (onTheWay.get(key) === asked) onTheWay.delete(key)
  }
  asked.then(done, done)
  return asked
}

// Starts loading an answer before the page asks for it (a product card
// under the pointer), so the next page can often open with its data.
// Errors are ignored: the page loads again itself and shows them.
export function prefetchApi<T>(key: string, load: () => Promise<T>): void {
  if (answers.has(key) || onTheWay.has(key)) return
  ask(key, load).catch(() => {})
}
