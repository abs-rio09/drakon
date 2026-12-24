import { useState, type CSSProperties } from 'react'
import { HeartIcon } from '../icons'
import { button } from '../ui/styles'

const sparkTurns = [0, 45, 90, 135, 180, 225, 270, 315]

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
  // A ring of sparks, once, when this tap fills the heart. Not when a heart
  // arrives from the account or another tab: then nothing is being sent.
  const [bursts, setBursts] = useState(0)
  const [wasLiked, setWasLiked] = useState(liked)
  if (liked !== wasLiked) {
    setWasLiked(liked)
    if (liked && sending) setBursts((n) => n + 1)
  }

  return (
    <button
      type={submit ? 'submit' : 'button'}
      onClick={submit ? undefined : onToggle}
      disabled={sending}
      aria-pressed={liked}
      aria-label={liked ? `Interested in ${name}. Tap to take it back` : `I'm interested in ${name}`}
      className={button('secondary', main ? 'xl' : 'sm') + ' w-full'}
    >
      <span className={'relative inline-flex ' + (main ? 'text-accent' : 'text-ink-strong')}>
        <HeartIcon
          filled={liked}
          size={main ? 22 : 18}
          className={
            'shrink-0 transition-[color,scale] duration-base ease-out-drakon ' +
            (liked ? (main ? 'text-accent' : 'text-ink-strong') + ' motion-safe:scale-110' : 'text-ink-muted')
          }
        />
        {bursts > 0 && (
          <span key={bursts} aria-hidden="true" className="heart-sparks">
            {sparkTurns.map((turn) => (
              <i key={turn} style={{ '--turn': `${turn}deg` } as CSSProperties} />
            ))}
          </span>
        )}
      </span>
      <span>{liked ? 'Interested' : "I'm interested"}</span>
    </button>
  )
}
