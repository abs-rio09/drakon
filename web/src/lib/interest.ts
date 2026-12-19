// The browser side of "I'm interested" (coming-soon products).
// visitorKey: a random id kept in this browser, so the server counts one
// browser once per product. It is not personal data: it says nothing about
// who you are. Saved slugs: so the heart stays filled after a reload.

const keyName = 'drakon.visitorKey'
const savedName = 'drakon.interested'

function storage(): Storage | null {
  try {
    return window.localStorage
  } catch {
    return null // private mode or storage turned off: still works, counts per visit
  }
}

let memoryKey = ''

export function visitorKey(): string {
  const store = storage()
  const existing = store?.getItem(keyName) ?? memoryKey
  if (existing && /^[A-Za-z0-9-]{16,64}$/.test(existing)) return existing
  const fresh = crypto.randomUUID()
  memoryKey = fresh
  store?.setItem(keyName, fresh)
  return fresh
}

// Hearts kept only in memory when storage is off (private mode).
let memorySlugs: string[] = []

export function interestedSlugs(): string[] {
  const store = storage()
  if (!store) return memorySlugs
  try {
    const raw = JSON.parse(store.getItem(savedName) ?? '[]')
    return Array.isArray(raw) ? raw.filter((s): s is string => typeof s === 'string') : []
  } catch {
    return []
  }
}

// Every heart on the page listens, so a heart filled elsewhere (another
// tab, or the account's hearts arriving after sign-in) fills here too.
const listeners = new Set<() => void>()

export function subscribeInterests(listener: () => void): () => void {
  listeners.add(listener)
  const onStorage = (e: StorageEvent) => {
    if (e.key === savedName) listener()
  }
  window.addEventListener('storage', onStorage)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', onStorage)
  }
}

function saveSlugs(slugs: string[]) {
  const list = slugs.slice(-200)
  const store = storage()
  if (store) store.setItem(savedName, JSON.stringify(list))
  else memorySlugs = list
  listeners.forEach((l) => l())
}

export function rememberInterest(slug: string) {
  const slugs = interestedSlugs()
  if (!slugs.includes(slug)) saveSlugs([...slugs, slug])
}

export function forgetInterest(slug: string) {
  saveSlugs(interestedSlugs().filter((s) => s !== slug))
}

// Signed in: the account's hearts (from the server) are the true list,
// also for hearts given or taken back on another device.
export function replaceInterests(slugs: string[]) {
  saveSlugs([...new Set(slugs)])
}

// Sign out: this browser forgets the account's hearts and starts as a new
// guest (a new visitorKey), so the next person on a shared computer
// neither sees nor changes them.
export function resetVisitor() {
  storage()?.removeItem(keyName)
  memoryKey = ''
  saveSlugs([])
}

// Share links. WhatsApp's own link works on phones and on the web; the
// phone's share menu (navigator.share) reaches Messenger and the rest.
export function whatsappShareUrl(text: string, url: string): string {
  return `https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`
}
