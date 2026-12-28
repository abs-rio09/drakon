// The browser side of "I'm interested" (coming-soon products).
// visitorKey: a random id kept in this browser, so the server counts one
// browser once per product. It is not personal data: it says nothing about
// who you are. Saved slugs: so the heart stays filled after a reload.

const keyName = 'drakon.visitorKey'
const savedName = 'drakon.interested'

// Storage can be missing (turned off), or refuse to save (full, private
// mode). Then the value lives here until the page closes, and every heart
// still works.
const memory = new Map<string, string>()

function read(name: string): string | null {
  const kept = memory.get(name)
  if (kept !== undefined) return kept
  try {
    return window.localStorage.getItem(name)
  } catch {
    return null
  }
}

function write(name: string, value: string) {
  try {
    window.localStorage.setItem(name, value)
    memory.delete(name)
  } catch {
    memory.set(name, value)
  }
}

export function visitorKey(): string {
  const existing = read(keyName)
  if (existing && /^[A-Za-z0-9-]{16,64}$/.test(existing)) return existing
  const fresh = crypto.randomUUID()
  write(keyName, fresh)
  return fresh
}

function parseSlugs(raw: string | null): Set<string> {
  try {
    const list: unknown = JSON.parse(raw ?? '[]')
    return new Set(Array.isArray(list) ? list.filter((s) => typeof s === 'string') : [])
  } catch {
    return new Set()
  }
}

// Every heart asks "am I filled?" each time the page draws. So the saved
// text is turned into a Set only when it changed, and each heart is one
// quick look-up instead of reading the whole list again.
let parsedText: string | null = null
let parsed: ReadonlySet<string> = new Set()

function savedSlugs(): ReadonlySet<string> {
  const text = read(savedName)
  if (text !== parsedText) {
    parsedText = text
    parsed = parseSlugs(text)
  }
  return parsed
}

export function isInterested(slug: string): boolean {
  return savedSlugs().has(slug)
}

// Every heart on the page listens, so a heart filled elsewhere (another
// tab, or the account's hearts arriving after sign-in) fills here too.
// The browser is asked only once, for all of them.
const listeners = new Set<() => void>()
const tellHearts = () => listeners.forEach((l) => l())

function onStorage(e: StorageEvent) {
  if (e.key === savedName || e.key === null) tellHearts() // null: all storage was cleared
}

export function subscribeInterests(listener: () => void): () => void {
  if (listeners.size === 0) window.addEventListener('storage', onStorage)
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) window.removeEventListener('storage', onStorage)
  }
}

const mostSaved = 200

function saveSlugs(slugs: Iterable<string>) {
  write(savedName, JSON.stringify([...new Set(slugs)].slice(-mostSaved)))
  tellHearts()
}

export function rememberInterest(slug: string) {
  if (!isInterested(slug)) saveSlugs([...savedSlugs(), slug])
}

export function forgetInterest(slug: string) {
  saveSlugs([...savedSlugs()].filter((s) => s !== slug))
}

// Signed in: the account's hearts (from the server) are the true list,
// also for hearts given or taken back on another device.
export function replaceInterests(slugs: string[]) {
  saveSlugs(slugs)
}

// Sign out: this browser forgets the account's hearts and starts as a new
// guest (a new visitorKey), so the next person on a shared computer
// neither sees nor changes them.
export function resetVisitor() {
  write(keyName, '')
  saveSlugs([])
}

// Share links. WhatsApp's own link works on phones and on the web; the
// phone's share menu (navigator.share) reaches Messenger and the rest.
export function whatsappShareUrl(text: string, url: string): string {
  return `https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`
}
