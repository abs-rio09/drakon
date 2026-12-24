import { StarIcon } from '../icons'
import { ghostButton } from '../ui/styles'

const values = [1, 2, 3, 4, 5]

// Stars somebody gave. Bone, not ember: ember is only for the main action.
export function Stars({ rating }: { rating: number }) {
  return (
    <span role="img" aria-label={`${rating} out of 5 stars`} className="inline-flex gap-0.5 text-ink-strong">
      {values.map((v) => (
        <StarIcon key={v} size={16} filled={v <= rating} className={v <= rating ? '' : 'text-ink-subtle'} />
      ))}
    </span>
  )
}

// Choosing stars: five radio buttons, so the keyboard and screen readers
// work by themselves. "No stars" takes the choice back.
export function StarPicker({ name, value, onChange }: { name: string; value: number | null; onChange: (v: number | null) => void }) {
  return (
    <fieldset className="flex flex-col gap-1">
      <legend className="text-label text-ink-muted">
        Stars <span className="font-normal text-ink-subtle">(optional)</span>
      </legend>
      <div className="flex flex-wrap items-center gap-x-3">
        <div className="-ml-2.5 flex">
          {values.map((v) => (
            <label
              key={v}
              className="flex size-11 cursor-pointer items-center justify-center rounded-lg text-ink-subtle transition-colors duration-fast ease-out-drakon hover:text-ink-strong has-checked:text-ink-strong has-focus-visible:outline-2 has-focus-visible:outline-ink-strong"
            >
              <input type="radio" name={name} value={v} checked={value === v} onChange={() => onChange(v)} className="sr-only" />
              <span className="sr-only">{v === 1 ? '1 star' : `${v} stars`}</span>
              <StarIcon size={24} filled={value !== null && v <= value} className={value !== null && v <= value ? 'text-ink-strong' : ''} />
            </label>
          ))}
        </div>
        {value !== null && (
          <button type="button" onClick={() => onChange(null)} className={ghostButton + ' min-h-11 px-2'}>
            No stars
          </button>
        )}
      </div>
    </fieldset>
  )
}
