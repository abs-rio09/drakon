import { HeartIcon } from '../icons'
import { button } from '../ui/styles'

// The heart toggle (aria-pressed). Empty heart + "I'm interested" before,
// filled heart + "Interested" after; tapping again takes it back.
// main: the one main action of the screen (product page), so the filled
// heart may be ember; on cards it stays bone (ember is for one action).
export function HeartButton({
  liked,
  sending,
  onToggle,
  name,
  main = false,
  submit = false,
}: {
  liked: boolean
  sending: boolean
  onToggle: () => void
  name: string
  main?: boolean
  // In a form: the form's submit sends the optional details along.
  submit?: boolean
}) {
  return (
    <button
      type={submit ? 'submit' : 'button'}
      onClick={submit ? undefined : onToggle}
      disabled={sending}
      aria-pressed={liked}
      aria-label={liked ? `Interested in ${name}. Tap to take it back` : `I'm interested in ${name}`}
      className={button('secondary', main ? 'xl' : 'sm') + ' w-full'}
    >
      <HeartIcon
        filled={liked}
        size={main ? 22 : 18}
        className={
          'shrink-0 transition-[color,scale] duration-base ease-out-drakon ' +
          (liked ? (main ? 'text-accent' : 'text-ink-strong') + ' motion-safe:scale-110' : 'text-ink-muted')
        }
      />
      <span>{liked ? 'Interested' : "I'm interested"}</span>
    </button>
  )
}
