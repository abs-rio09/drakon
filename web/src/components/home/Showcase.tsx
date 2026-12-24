import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { getProduct } from '../../lib/api'
import { metaLine } from '../../lib/catalog'
import type { Product } from '../../lib/types'
import { prefetchApi } from '../../lib/useApi'
import { ArrowLeftIcon } from '../icons'
import { InterestButton } from '../interest/InterestButton'
import { button } from '../ui/styles'
import { awayFrom, poseOf, slidesOf, wrap } from './showcaseMath'

// The Coming soon pieces as a ring of photos in 3D. Drag or swipe it, tap a
// photo at the side, use the arrows, or the arrow keys. The words and the
// heart below always belong to the photo in the middle.
//
// The position is written straight to the slides, without a React render for
// each frame. The loop runs only while something moves.

export function Showcase({ products }: { products: Product[] }) {
  const slides = slidesOf(products)
  const count = slides.length
  const navigate = useNavigate()
  const items = useRef<(HTMLElement | null)[]>([])
  const position = useRef(0) // where the ring is; grows without end
  const target = useRef(0) // where it goes
  const frame = useRef(0)
  const drag = useRef<{ x: number; from: number; width: number; lastX: number; lastTime: number; speed: number; moved: boolean } | null>(null)
  const wasDragged = useRef(false)
  const [middle, setMiddle] = useState(0)

  const place = useCallback(() => {
    items.current.forEach((el, i) => {
      if (!el) return
      const p = poseOf(awayFrom(i, position.current, count), count)
      el.style.transform = `translate3d(${p.x.toFixed(2)}%, 0, ${p.z.toFixed(1)}px) rotateY(${p.turn.toFixed(2)}deg)`
      el.style.opacity = p.opacity.toFixed(3)
      el.style.visibility = p.opacity === 0 ? 'hidden' : 'visible'
      el.style.zIndex = String(p.order)
      el.style.setProperty('--shade', p.shade.toFixed(3))
    })
    setMiddle(wrap(Math.round(position.current), count))
  }, [count])

  const move = useCallback(() => {
    if (frame.current !== 0) return
    let last = 0
    const step = (now: number) => {
      const dt = last === 0 ? 1 / 60 : Math.min(0.1, (now - last) / 1000)
      last = now
      const left = target.current - position.current
      const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      const arrived = Math.abs(left) < 0.001 || (calm && !drag.current)
      position.current = arrived ? target.current : position.current + left * (1 - Math.exp(-(drag.current ? 24 : 9) * dt))
      place()
      frame.current = arrived ? 0 : requestAnimationFrame(step)
    }
    frame.current = requestAnimationFrame(step)
  }, [place])

  useEffect(() => {
    place()
    return () => {
      cancelAnimationFrame(frame.current)
      frame.current = 0
    }
  }, [place])

  const go = (steps: number) => {
    target.current = Math.round(target.current) + steps
    move()
  }

  function onDown(e: PointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return
    wasDragged.current = false
    const width = items.current[0]?.offsetWidth ?? 300
    drag.current = { x: e.clientX, from: position.current, width, lastX: e.clientX, lastTime: e.timeStamp, speed: 0, moved: false }
  }
  function onMove(e: PointerEvent<HTMLDivElement>) {
    const d = drag.current
    if (!d) return
    if (!d.moved) {
      if (Math.abs(e.clientX - d.x) < 6) return
      d.moved = true
      e.currentTarget.setPointerCapture(e.pointerId)
    }
    const ms = e.timeStamp - d.lastTime
    if (ms > 0) d.speed = (e.clientX - d.lastX) / ms
    d.lastX = e.clientX
    d.lastTime = e.timeStamp
    target.current = d.from - (e.clientX - d.x) / (d.width * 0.64)
    move()
  }
  function onUp(e: PointerEvent<HTMLDivElement>) {
    const d = drag.current
    drag.current = null
    if (!d?.moved) return
    wasDragged.current = true // the click that follows must not open a product
    const flick = e.type === 'pointerup' && e.timeStamp - d.lastTime < 80 ? -d.speed * 0.9 : 0
    const start = Math.round(d.from)
    const next = Math.round(target.current + Math.max(-2, Math.min(2, flick)))
    // A short, quick swipe still turns the ring by one
    target.current = next === start && Math.abs(flick) > 0.25 ? start + Math.sign(flick) : next
    move()
  }
  function onSlide(i: number) {
    if (wasDragged.current) {
      wasDragged.current = false
      return
    }
    const away = Math.round(awayFrom(i, target.current, count))
    if (away === 0) void navigate(`/product/${slides[i].product.slug}`)
    else go(away)
  }
  function onKey(e: KeyboardEvent) {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    e.preventDefault()
    go(e.key === 'ArrowLeft' ? -1 : 1)
  }

  const now = slides[Math.min(middle, count - 1)]
  if (!now) return null
  const { product, photo } = now
  const warm = () => prefetchApi(`product:${product.slug}`, () => getProduct(product.slug))

  return (
    <div role="group" aria-roledescription="carousel" aria-label="Coming soon pieces" onKeyDown={onKey} className="flex flex-col items-center gap-8">
      {/* A picture of what the words and arrows below say, so screen readers skip it */}
      <div
        aria-hidden="true"
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        // pan-y: the page still scrolls when the finger moves up or down
        className="showcase relative w-full cursor-grab touch-pan-y select-none active:cursor-grabbing"
      >
        {slides.map((s, i) => (
          <div
            key={s.photo.src}
            ref={(el) => {
              items.current[i] = el
            }}
            onClick={() => onSlide(i)}
            className="showcase-slide"
          >
            <span data-tilt={i === middle ? '9' : undefined} className={'block ' + (i === middle ? 'tilt-card relative isolate' : '')}>
              <img
                src={s.photo.src}
                srcSet={s.photo.thumb && s.photo.thumb !== s.photo.src ? `${s.photo.thumb} 240w, ${s.photo.src} 1000w` : undefined}
                sizes="(min-width: 640px) 460px, 68vw"
                alt=""
                width={1000}
                height={1000}
                loading={i === 0 ? 'eager' : 'lazy'}
                fetchPriority="low"
                decoding="async"
                draggable={false}
              />
            </span>
          </div>
        ))}
      </div>

      <div className="flex w-full max-w-100 flex-col items-center gap-5 text-center">
        <div className="flex w-full items-center justify-between gap-4">
          <button type="button" aria-label="Previous" onClick={() => go(-1)} className={arrow}>
            <ArrowLeftIcon />
          </button>
          <div key={product.slug} aria-live="polite" className="flex min-w-0 flex-col gap-1 motion-safe:animate-rise">
            <h3 className="text-title font-semibold text-balance text-ink-strong">
              <Link
                to={`/product/${product.slug}`}
                onPointerEnter={warm}
                onFocus={warm}
                className="underline-offset-4 hover:underline"
              >
                {product.name}
              </Link>
            </h3>
            <p className="text-caption text-ink-muted">{metaLine(product)}</p>
            <span className="sr-only">Photo: {photo.alt || photo.name}</span>
          </div>
          <button type="button" aria-label="Next" onClick={() => go(1)} className={arrow}>
            <ArrowLeftIcon className="rotate-180" />
          </button>
        </div>
        <div className="w-full max-w-70">
          <InterestButton key={product.slug} product={product} />
        </div>
      </div>
    </div>
  )
}

const arrow = button('secondary') + ' shrink-0'
