import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { getProduct } from '../../lib/api'
import { metaLine } from '../../lib/catalog'
import type { Product } from '../../lib/types'
import { prefetchApi } from '../../lib/apiCache'
import { ProductName } from '../product/ProductName'
import { ArrowLeftIcon } from '../icons'
import { InterestButton } from '../interest/InterestButton'
import { button } from '../ui/styles'
import { awayFrom, poseOf, slidesOf, spreadOf, wrap } from './showcaseMath'

// The Coming soon pieces as a ring of photos in 3D. Drag or swipe it, tap a
// photo at the side, use the arrows, or the arrow keys. The words and the
// heart below always belong to the photo in the middle.
//
// The position is written straight to the slides, without a React render for
// each frame. The loop runs only while something moves.

// Asked once: its .matches always says the visitor's setting of this moment.
const calm = window.matchMedia('(prefers-reduced-motion: reduce)')

export function Showcase({ products }: { products: Product[] }) {
  const slides = useMemo(() => slidesOf(products), [products])
  const count = slides.length
  // One photo per product: then "2 of 7" counts products. With several
  // photos of one product it would not.
  const onePhotoEach = useMemo(() => new Set(slides.map((s) => s.product.slug)).size === slides.length, [slides])
  const navigate = useNavigate()
  const ring = useRef<HTMLDivElement>(null)
  const items = useRef<(HTMLElement | null)[]>([])
  const spread = useRef(spreadOf(0))
  const position = useRef(-1.6) // where the ring is; grows without end. It starts turned away and turns in
  const target = useRef(0) // where it goes
  const frame = useRef(0)
  const drag = useRef<{ x: number; from: number; width: number; lastX: number; lastTime: number; speed: number; moved: boolean } | null>(null)
  const wasDragged = useRef(false)
  const [middle, setMiddle] = useState(0)
  // The photo in the middle comes first; the others show their small version
  // until it is there, so on a slow phone they do not hold it up.
  const [firstThere, setFirstThere] = useState(false)

  const place = useCallback(() => {
    items.current.forEach((el, i) => {
      if (!el) return
      const p = poseOf(awayFrom(i, position.current, count), count, spread.current)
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
      const arrived = Math.abs(left) < 0.001 || (calm.matches && !drag.current)
      position.current = arrived ? target.current : position.current + left * (1 - Math.exp(-(drag.current ? 24 : 9) * dt))
      place()
      frame.current = arrived ? 0 : requestAnimationFrame(step)
    }
    frame.current = requestAnimationFrame(step)
  }, [place])

  useEffect(() => {
    place()
    move() // the turn in; with reduced motion it is there at once
    return () => {
      cancelAnimationFrame(frame.current)
      frame.current = 0
    }
  }, [place, move])

  // How much room the ring has: measured once, and again when the window changes
  useEffect(() => {
    const el = ring.current
    if (!el) return
    const watcher = new ResizeObserver(() => {
      spread.current = spreadOf(el.clientWidth / (items.current[0]?.offsetWidth || 300))
      place()
    })
    watcher.observe(el)
    return () => watcher.disconnect()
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
    target.current = d.from - (e.clientX - d.x) / ((d.width * spread.current.first) / 100)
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
    <div role="group" aria-roledescription="carousel" aria-label="Coming soon pieces" onKeyDown={onKey} className="flex w-full flex-col items-center gap-5 sm:gap-6">
      {/* A picture of what the words and arrows below say, so screen readers skip it */}
      <div
        ref={ring}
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
                src={i === 0 || firstThere ? s.photo.src : s.photo.thumb || s.photo.src}
                // The small version is behind it, so a slow photo is never a hole
                style={s.photo.thumb ? { backgroundImage: `url("${s.photo.thumb}")`, backgroundSize: 'cover' } : undefined}
                onLoad={i === 0 ? () => setFirstThere(true) : undefined}
                onError={i === 0 ? () => setFirstThere(true) : undefined}
                alt=""
                width={1000}
                height={1000}
                // All eager: lazy photos at the sides would pop in while the ring turns
                fetchPriority={i === 0 ? 'high' : 'low'}
                decoding="async"
                draggable={false}
              />
            </span>
          </div>
        ))}
      </div>

      <div className="flex w-full max-w-110 flex-col items-center gap-4 text-center">
        <div className="flex w-full items-center justify-between gap-4">
          <button type="button" aria-label="Previous" onClick={() => go(-1)} className={arrow}>
            <ArrowLeftIcon />
          </button>
          <div key={product.slug} aria-live="polite" className="flex min-h-19 min-w-0 flex-col justify-center gap-1 motion-safe:animate-rise">
            <h3 className="text-title font-semibold text-balance text-ink-strong">
              <Link
                to={`/product/${product.slug}`}
                onPointerEnter={warm}
                onFocus={warm}
                className="underline-offset-4 hover:underline"
              >
                <ProductName>{product.name}</ProductName>
              </Link>
            </h3>
            <p className="text-caption text-ink-muted tabular-nums">
              {metaLine(product)}
              {onePhotoEach && ` · ${middle + 1} of ${count}`}
            </p>
            <span className="sr-only">Photo: {photo.alt || photo.name}</span>
          </div>
          <button type="button" aria-label="Next" onClick={() => go(1)} className={arrow}>
            <ArrowLeftIcon className="rotate-180" />
          </button>
        </div>
        <div className="grid w-full max-w-90 grid-cols-2 items-start gap-3">
          <InterestButton key={product.slug} product={product} />
          <Link to={`/product/${product.slug}`} onPointerEnter={warm} className={button('primary') + ' w-full'}>
            See details
          </Link>
        </div>
      </div>
    </div>
  )
}

const arrow = button('secondary') + ' shrink-0'
