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
  CODE_WRONG: { text: 'Right password, wrong 2-step code', warn: true },
  BACKUP_CODE_USED: { text: 'Logged in with a backup code', warn: true },
  TWO_STEP_ON: { text: '2-step login turned on', warn: false },
  TWO_STEP_OFF: { text: '2-step login turned off', warn: true },
}

// What the code box keeps while typing: an app code is 6 digits, a backup
// code is "abcde-12345". Spaces are dropped (apps show "123 456").
export function codeInput(typed: string): string {
  return typed.replace(/\s+/g, '').slice(0, 11)
}

// True when the box holds something worth sending: 6 digits or a backup code.
export function codeLooksComplete(code: string): boolean {
  return /^\d{6}$/.test(code) || /^[a-z0-9]{5}-?[a-z0-9]{5}$/i.test(code)
}

// The text file of backup codes the owner saves (one per line, with a note).
export function backupCodesFile(codes: string[], madeAt: Date): string {
  const day = madeAt.toISOString().slice(0, 10)
  return [
    `DRAKON admin backup codes (made ${day})`,
    'Each code logs in once, in place of the app code. Keep this file off this computer.',
    '',
    ...codes,
    '',
  ].join('\n')
}
