// Text for the Security page (pure logic, tested in securityText.test.ts).
import type { LoginKind } from './types'

// A short device name from a browser's User-Agent: "Chrome on Android".
// Good enough to recognise your own phone and laptop; not exact.
export function deviceName(userAgent: string): string {
  const ua = userAgent
  if (!ua) return 'Unknown device'
  const os = /Android/.test(ua)
    ? 'Android'
    : /iPhone|iPad|iPod/.test(ua)
      ? 'iPhone or iPad'
      : /Windows/.test(ua)
        ? 'Windows'
        : /Mac OS X|Macintosh/.test(ua)
          ? 'Mac'
          : /CrOS/.test(ua)
            ? 'ChromeOS'
            : /Linux/.test(ua)
              ? 'Linux'
              : ''
  // Order matters: Edge and Opera also say "Chrome", Chrome also says "Safari".
  const browser = /Edg\//.test(ua)
    ? 'Edge'
    : /OPR\/|Opera/.test(ua)
      ? 'Opera'
      : /SamsungBrowser/.test(ua)
        ? 'Samsung Internet'
        : /Firefox\//.test(ua)
          ? 'Firefox'
          : /Chrome\/|CriOS/.test(ua)
            ? 'Chrome'
            : /Safari\//.test(ua)
              ? 'Safari'
              : /curl\//.test(ua)
                ? 'curl'
                : ''
  if (browser && os) return `${browser} on ${os}`
  return browser || os || 'Unknown device'
}

export const loginKindText: Record<LoginKind, { text: string; warn: boolean }> = {
  LOGIN: { text: 'Logged in', warn: false },
  WRONG_PASSWORD: { text: 'Wrong password', warn: true },
  LOCKED: { text: 'Tried while login was paused', warn: true },
  UNKNOWN_EMAIL: { text: 'Tried an email that has no account', warn: true },
  CONFIRM_FAILED: { text: 'Wrong password when asked again', warn: true },
  LOGOUT_OTHERS: { text: 'Logged out the other devices', warn: false },
}
