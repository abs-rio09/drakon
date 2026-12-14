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

export function interestedSlugs(): string[] {
  try {
    const raw = JSON.parse(storage()?.getItem(savedName) ?? '[]')
    return Array.isArray(raw) ? raw.filter((s): s is string => typeof s === 'string') : []
  } catch {
    return []
  }
}

export function rememberInterest(slug: string) {
  const slugs = interestedSlugs()
  if (!slugs.includes(slug)) storage()?.setItem(savedName, JSON.stringify([...slugs, slug].slice(-200)))
}

export function forgetInterest(slug: string) {
  storage()?.setItem(savedName, JSON.stringify(interestedSlugs().filter((s) => s !== slug)))
}

// Share links. WhatsApp's own link works on phones and on the web; the
// phone's share menu (navigator.share) reaches Messenger and the rest.
export function whatsappShareUrl(text: string, url: string): string {
  return `https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`
}
