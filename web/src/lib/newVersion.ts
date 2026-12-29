// After a deploy, a page that was opened before it still asks for the old
// files (the 3D walk, a page that loads later), and they are gone. This
// notices that and loads the new version of the website once.
//
// The browser parts are passed in, so newVersion.test.ts can replace them.

export type Browser = {
  fetch: (url: string, init: RequestInit) => Promise<Response>
  storage: () => Storage // a function: reading sessionStorage itself can throw
  mainScript: () => string | undefined // the address of the script that runs now
  reload: () => void
  now: () => number
}

const key = 'drakon.reloaded-at'
const restMs = 5 * 60_000 // at most one reload in five minutes: never a loop

const realBrowser: Browser = {
  fetch: (url, init) => fetch(url, init),
  storage: () => window.sessionStorage,
  mainScript: () => document.querySelector<HTMLScriptElement>('script[type="module"][src]')?.src,
  reload: () => window.location.reload(),
  now: () => Date.now(),
}

// The file named in the browser's own words: "Failed to fetch dynamically
// imported module: https://.../assets/engine-abc.js". Safari names none.
const fileIn = (error: unknown) => (error instanceof Error ? /https?:\/\/\S+\.js/.exec(error.message)?.[0] : undefined)

// Reloads only when that helps. Without internet it does nothing: a reload
// would replace the page with the browser's "no internet" screen.
export async function recoverMissingFile(error: unknown, browser: Browser = realBrowser): Promise<void> {
  try {
    const last = Number(browser.storage().getItem(key) ?? 0)
    if (browser.now() - last < restMs) return
    const main = browser.mainScript()
    if (!main) return
    const page = await browser.fetch('/', { cache: 'no-store' })
    if (!page.ok) return
    const outdated = !(await page.text()).includes(new URL(main).pathname)
    if (!outdated && !(await refreshed(fileIn(error), browser))) return
    browser.storage().setItem(key, String(browser.now()))
    browser.reload()
  } catch {
    // No internet, or storage is blocked: the page stays as it is.
  }
}

// Same version, but the file did not load. During a deploy the browser can
// get the website's HTML in place of the file, and would keep that wrong
// answer for a year. Ask for it again, past the browser's memory (this also
// replaces what is remembered). true = the right file is there now.
async function refreshed(url: string | undefined, browser: Browser): Promise<boolean> {
  if (!url) return false
  const file = await browser.fetch(url, { cache: 'reload' })
  return file.ok && (file.headers.get('Content-Type') ?? '').includes('javascript')
}

// Vite sends this event when a file that loads later does not arrive.
export function listenForMissingFiles(): void {
  window.addEventListener('vite:preloadError', (event) => void recoverMissingFile((event as Event & { payload?: unknown }).payload))
}
