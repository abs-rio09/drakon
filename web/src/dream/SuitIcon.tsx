import type { Suit } from './worlds'

const shapes: Record<Suit, string> = {
  spades: 'M12 2C9 7 3 9.5 3 14a4.2 4.2 0 0 0 7.6 2.5C10.4 19 9.5 20.7 8 22h8c-1.5-1.3-2.4-3-2.6-5.5A4.2 4.2 0 0 0 21 14c0-4.5-6-7-9-12Z',
  hearts: 'M12 21C8 16.5 2.5 13 2.5 8.2A5 5 0 0 1 12 6a5 5 0 0 1 9.5 2.2C21.5 13 16 16.5 12 21Z',
  diamonds: 'M12 2c2 4 4.5 7.3 7.5 10-3 2.7-5.5 6-7.5 10-2-4-4.5-7.3-7.5-10C7.5 9.3 10 6 12 2Z',
  clubs: 'M12 2a4.5 4.5 0 0 0-3.9 6.8 4.6 4.6 0 1 0 2.6 7.9C10.5 19 9.6 20.7 8 22h8c-1.6-1.3-2.5-3-2.7-5.3a4.6 4.6 0 1 0 2.6-7.9A4.5 4.5 0 0 0 12 2Z',
}

// Empty = only the outline (an ember not found yet).
export function SuitIcon({ suit, filled = true, size = 18, className }: { suit: Suit; filled?: boolean; size?: number; className?: string }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" className={className}>
      <path
        d={shapes[suit]}
        fill={filled ? 'currentColor' : 'none'}
        stroke="currentColor"
        strokeWidth={1.5}
        strokeLinejoin="round"
      />
    </svg>
  )
}
