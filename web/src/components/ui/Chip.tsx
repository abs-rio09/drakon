import type { ReactNode } from 'react'
import { Link } from 'react-router'

// 36px tall pills in caption size (SoldOut.dc.html). Selected: bone edge, field fill.
// The tap area is 44px: an invisible box 4px above and below (the chip rows
// have py-1, so it is not cut off).
const base =
  "relative after:absolute after:inset-x-0 after:top-1/2 after:h-11 after:-translate-y-1/2 after:content-[''] " +
  'inline-flex min-h-9 items-center border px-4 text-caption font-medium transition-colors duration-fast ease-out-drakon hover:text-ink-strong'
// One word or two: a pill that never breaks. A whole sentence: it may take
// more lines, so it is never wider than a phone.
const short = ' shrink-0 rounded-full whitespace-nowrap'
const long = ' max-w-full rounded-2xl py-2 text-left'
const on = ' border-ink-strong bg-field text-ink-strong'
const off = ' border-line text-ink-muted hover:border-ink-subtle'

// A filter chip that is a link (for example a collection in the shop).
export function ChipLink({ to, current, children }: { to: string; current: boolean; children: ReactNode }) {
  return (
    <Link to={to} aria-current={current ? 'page' : undefined} className={base + short + (current ? on : off)}>
      {children}
    </Link>
  )
}

// A filter chip that is a toggle button (for example a filter in the archive).
export function ChipButton({
  pressed,
  onClick,
  sentence = false,
  children,
}: {
  pressed: boolean
  sentence?: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button type="button" aria-pressed={pressed} onClick={onClick} className={base + (sentence ? long : short) + (pressed ? on : off)}>
      {children}
    </button>
  )
}
