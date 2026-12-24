import { useRef, useState, type CSSProperties, type PointerEvent } from 'react'

// One card of the Dragon Flame deck that can be turned over by hand.
//
// Drag it sideways, tap it, or press Enter on it. Two flat pictures back to
// back in CSS 3D: no 3D package here. While a finger or the mouse drags, the
// angle is written straight to the element, without a React render each time.

const restLean = -14 // degrees: at rest it stands a little open, so it reads as a real card
const degreesPerPixel = 0.6
const flick = 0.35 // pixels per ms: faster than this turns it over even after a short drag

export function TurningCard({ front, back, name }: { front: string; back: string; name: string }) {
  const card = useRef<HTMLSpanElement>(null)
  const [halfTurns, setHalfTurns] = useState(0) // even: the front shows
  const drag = useRef<{ x: number; y: number; from: number; speed: number; lastX: number; lastTime: number; moved: boolean } | null>(null)
  const wasDragged = useRef(false)
  const angle = halfTurns * 180 + restLean
  const frontShows = halfTurns % 2 === 0

  function show(turn: number, lean: number) {
    card.current?.style.setProperty('--turn', `${turn.toFixed(1)}deg`)
    card.current?.style.setProperty('--lean', `${lean.toFixed(1)}deg`)
  }

  function onDown(e: PointerEvent<HTMLButtonElement>) {
    if (e.button !== 0) return
    wasDragged.current = false
    drag.current = { x: e.clientX, y: e.clientY, from: angle, speed: 0, lastX: e.clientX, lastTime: e.timeStamp, moved: false }
  }

  function onMove(e: PointerEvent<HTMLButtonElement>) {
    const d = drag.current
    if (!d) return
    const dx = e.clientX - d.x
    if (!d.moved) {
      if (Math.abs(dx) < 6) return
      d.moved = true
      e.currentTarget.setPointerCapture(e.pointerId)
      card.current?.setAttribute('data-held', '')
    }
    const ms = e.timeStamp - d.lastTime
    if (ms > 0) d.speed = (e.clientX - d.lastX) / ms
    d.lastX = e.clientX
    d.lastTime = e.timeStamp
    show(d.from + dx * degreesPerPixel, Math.max(-16, Math.min(16, (d.y - e.clientY) * 0.12)))
  }

  function onUp(e: PointerEvent<HTMLButtonElement>) {
    const d = drag.current
    drag.current = null
    if (!d?.moved) return
    wasDragged.current = true // the click that follows a drag must not turn it again
    card.current?.removeAttribute('data-held')
    let next = Math.round((d.from + (e.clientX - d.x) * degreesPerPixel - restLean) / 180)
    const flicked = e.type === 'pointerup' && e.timeStamp - d.lastTime < 80 && Math.abs(d.speed) > flick
    if (next === halfTurns && flicked) next += Math.sign(d.speed)
    show(next * 180 + restLean, 0)
    setHalfTurns(next)
  }

  function onClick() {
    if (wasDragged.current) {
      wasDragged.current = false
      return
    }
    show(angle + 180, 0)
    setHalfTurns(halfTurns + 1)
  }

  const face = 'absolute inset-0 size-full rounded-[5.5%/3.9%] object-cover backface-hidden select-none'

  return (
    <div className="turning-stage flex flex-col items-center gap-6 rounded-2xl border border-line bg-surface-raised px-6 pt-10 pb-6">
      <button
        type="button"
        aria-label={`Turn the card over. Now showing the ${frontShows ? 'front' : 'back'} of ${name}`}
        onClick={onClick}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        // pan-y: the page still scrolls when the finger moves up or down
        className="block w-[min(56%,280px)] cursor-grab touch-pan-y rounded-xl active:cursor-grabbing"
      >
        <span ref={card} className="turning-card" style={{ '--turn': `${angle}deg` } as CSSProperties}>
          <img src={front} alt="" width={512} height={720} draggable={false} className={face} />
          <img src={back} alt="" width={512} height={720} draggable={false} className={face + ' rotate-y-180'} />
        </span>
      </button>
      <p className="text-caption text-ink-subtle">Drag or tap to turn the card</p>
    </div>
  )
}
