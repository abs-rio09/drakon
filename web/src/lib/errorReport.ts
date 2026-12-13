// Sends JavaScript errors from the visitor's browser to POST /api/errors,
// so the owner sees on the admin Problems page which pages break for people
// (AI Advisor plan B1). The server counts each (page, message) once per day.
//
// Kept small and quiet on purpose:
//   - at most maxPerPageLoad reports, and each message only once per load;
//   - never the URL's query or hash (they can hold an order token);
//   - a failure to send is ignored: reporting must never cause a new error.
// No React here, so errorReport.test.ts can test it with node --test.

const maxPerPageLoad = 5
const maxMessageChars = 300

let sent = 0
const seen = new Set<string>()

// errorText turns whatever was thrown into one short line.
export function errorText(reason: unknown): string {
  let text: string
  if (reason instanceof Error) text = `${reason.name}: ${reason.message}`
  else if (typeof reason === 'string') text = reason
  else {
    try {
      text = JSON.stringify(reason) ?? String(reason)
    } catch {
      text = String(reason)
    }
  }
  return text.replace(/\s+/g, ' ').trim().slice(0, maxMessageChars)
}

// Errors that are not our bug: browser extensions, and a visitor whose
// internet dropped while a script was loading (the ErrorBoundary already
// offers a reload for that).
export function isNoise(text: string, file = ''): boolean {
  if (/^(chrome|moz|safari|safari-web)-extension:/.test(file)) return true
  return text === '' || /^Script error\.?$/.test(text) || /ResizeObserver loop/.test(text)
}

// reportError sends one error. Safe to call anywhere, any number of times.
export function reportError(reason: unknown, file = ''): void {
  const message = errorText(reason)
  if (isNoise(message, file) || seen.has(message) || sent >= maxPerPageLoad) return
  seen.add(message)
  sent++
  try {
    void fetch('/api/errors', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message, page: window.location.pathname }),
      keepalive: true, // still sent if the visitor is leaving the page
    }).catch(() => {})
  } catch {
    // fetch itself missing or blocked: nothing to do.
  }
}

// listenForErrors catches errors nobody handled (a broken click handler,
// a promise that failed with no catch). Call once, in main.tsx.
export function listenForErrors(): void {
  window.addEventListener('error', (e) => reportError(e.error ?? e.message, e.filename))
  window.addEventListener('unhandledrejection', (e) => reportError(e.reason))
}
