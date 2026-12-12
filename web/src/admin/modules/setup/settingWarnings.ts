// Warnings in Admin > Settings for changes that act at once on what is
// already there. The admin pages run the sweep on every load, so a lower
// value takes effect within moments, not only for new orders.
import { countOf } from '../../../lib/text.ts'

export function settingWarning(key: string, before: unknown, after: unknown): string | null {
  if (typeof before !== 'number' || typeof after !== 'number' || after >= before) return null
  switch (key) {
    case 'cod_confirm_hours':
      return `Orders waiting longer than ${countOf(after, 'hour')} for their call will be cancelled right away, and their stock put back. Call them first.`
    case 'archive_after_days':
      return `Sold-out runs older than ${countOf(after, 'day')} will move to the archive right away.`
    case 'return_days':
      return `Orders delivered more than ${countOf(after, 'day')} ago can no longer be returned.`
    default:
      return null
  }
}
