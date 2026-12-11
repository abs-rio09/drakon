import { interestFact, interestPercent } from '../../lib/catalog'
import type { Product } from '../../lib/types'

// "37 of 100 interested" with a thin progress bar. The bar is a <progress>
// for screen readers; its look is drawn by the two spans.
export function InterestBar({ product, size = 'md' }: { product: Product; size?: 'sm' | 'md' }) {
  const percent = interestPercent(product)
  const label = interestFact(product)
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-4">
        <span className={(size === 'sm' ? 'text-caption' : 'text-label font-normal') + ' text-ink tabular-nums'}>{label}</span>
        <span className="text-caption text-ink-subtle tabular-nums">{percent}%</span>
      </div>
      <progress className="sr-only" max={100} value={percent} aria-label={label} />
      <span aria-hidden="true" className={'block w-full overflow-hidden rounded-full bg-field ' + (size === 'sm' ? 'h-1' : 'h-1.5')}>
        <span
          className="block h-full rounded-full bg-ink-strong transition-[width] duration-slow ease-out-drakon"
          style={{ width: `${percent}%` }}
        />
      </span>
    </div>
  )
}
