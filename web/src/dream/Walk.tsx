import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent, type PointerEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { SlowWords } from '../components/ui/SlowWords'
import { button, container } from '../components/ui/styles'
import { getComingSoon } from '../lib/api'
import { dreamFirstNight } from '../lib/launch'
import { glideTo } from '../lib/slow'
import { countOf } from '../lib/text'
import { useApi } from '../lib/useApi'
import { dreamPicture, nightNumber, nightWords } from './nights'
import { allFound, loadProgress, saveProgress, withEmber } from './progress'
import { chooseVersion, readDevice, videoIsFine, type Version } from './quality'
import type { Night, Spot, Spots } from './scene/engine'
import type { Piece } from './scene/pieces'
import { SuitIcon } from './SuitIcon'
import { nearness, placeAt, screensAt, walkScreens } from './walk'
import { worlds, type Suit } from './worlds'

// The home page's walk through the night: four worlds, below the products.
//
// The words, buttons and pictures here are a complete page on their own. The
// 3D scene (scene/engine.ts) is downloaded when the visitor starts to scroll
// and fades in over the picture. If it cannot run, the pictures simply stay.
//
// Layout: a "stage" as tall as the screen sticks to the top while the page
// scrolls behind it; the words of the nearest world stand on it.

export function Walk() {
  const section = useRef<HTMLElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const pictures = useRef<(HTMLElement | null)[]>([])
  const words = useRef<(HTMLElement | null)[]>([])
  const emberButtons = useRef<Partial<Record<Suit, HTMLButtonElement | null>>>({})
  const lampButton = useRef<HTMLButtonElement>(null)
  const ground = useRef<HTMLDivElement>(null)
  const sky = useRef<HTMLDivElement>(null)
  const scene = useRef<Night | null>(null)
  const place = useRef(placeAt(-1))

  const [version, setVersion] = useState<Version>(() =>
    chooseVersion(readDevice(), new URLSearchParams(window.location.search).get('dream')),
  )
  const [withVideo] = useState(() => videoIsFine(readDevice()))
  const [live, setLive] = useState(false) // the 3D scene is on the screen
  const [stop, setStop] = useState(1) // the nearest world, 1 to 4
  const [near, setNear] = useState(false) // the walk has come into view
  const [progress, setProgress] = useState(loadProgress)
  const [lampOn, setLampOn] = useState(true)
  const [night] = useState(() => nightNumber(dreamFirstNight, Date.now()))
  const complete = allFound(progress)
  const wasComplete = useRef(complete)
  const navigate = useNavigate()

  // The live products: the giant cards and the last world are made of them.
  // As text, so the same list again does not build the scene again.
  const soon = useApi('coming-soon', getComingSoon)
  const listed = JSON.stringify(
    (soon.data ?? []).filter((p) => p.images.length > 0).map((p) => ({ slug: p.slug, name: p.name, photo: p.images[0].src, thumb: p.images[0].thumb || p.images[0].src }) satisfies Piece),
  )
  const pieces = useMemo(() => JSON.parse(listed) as Piece[], [listed])
  const asked = soon.status !== 'loading' // an API that does not answer never stops the walk

  // Everything that follows the scroll is written straight to the elements,
  // without a React render for every pixel.
  const follow = useCallback(() => {
    const box = section.current
    const screen = stage.current?.clientHeight
    if (!box || !screen) return
    const p = placeAt(-box.getBoundingClientRect().top / screen)
    place.current = p
    scene.current?.setPlace(p)
    words.current.forEach((el, i) => {
      if (el) el.style.opacity = nearness(p, i + 1).toFixed(3)
    })
    pictures.current.forEach((el, i) => {
      if (!el) return
      const far = p - (i + 1)
      el.style.opacity = Math.min(1, Math.max(0, (0.6 - Math.abs(far)) / 0.2)).toFixed(3)
      if (version === 'light') el.style.scale = (1.06 + far * 0.1).toFixed(4)
    })
    if (ground.current) ground.current.style.opacity = Math.min(1, Math.max(0, (p - 3.75) / 0.3)).toFixed(3)
    if (sky.current) sky.current.style.opacity = (1 - Math.min(1, Math.max(0, (p - 0.65) / 0.25))).toFixed(3)
    setStop(Math.min(4, Math.max(1, Math.round(p))))
    if (p > placeAt(-1)) setNear(true)
  }, [version])

  useEffect(() => {
    let frame = 0
    const onScroll = () => {
      if (frame === 0)
        frame = requestAnimationFrame(() => {
          frame = 0
          follow()
        })
    }
    follow()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
    }
    // stop: a picture that was just added needs its first opacity
  }, [follow, stop, live])

  useEffect(() => saveProgress(progress), [progress])

  // --- the 3D scene ---------------------------------------------------------
  useEffect(() => {
    if (version !== 'full' || !asked) return
    let closed = false
    let mine: Night | null = null
    let observer: IntersectionObserver | undefined
    let inView = true
    const rest = () => mine?.run(inView && !document.hidden)

    async function open() {
      try {
        const { startNight } = await import('./scene/engine')
        if (closed || !canvas.current || !stage.current) return
        const started = await startNight({
          canvas: canvas.current,
          night,
          pieces,
          onReady: () => undefined,
          onSpots: (spots) => placeButtons(spots, emberButtons.current, lampButton.current),
          onStop: () => {
            setLive(false)
            setVersion('light')
          },
        })
        if (closed) {
          started.dispose()
          return
        }
        mine = scene.current = started
        mine.setPlace(place.current)
        observer = new IntersectionObserver(([entry]) => {
          inView = entry.isIntersecting
          rest()
        })
        observer.observe(stage.current)
        rest()
        setLive(true)
      } catch {
        // No WebGL, or a file did not arrive: the pictures stay
        if (!closed) setVersion('light')
      }
    }

    // Once the visitor scrolls (someone who only looks at the products never
    // downloads it), and when the browser has a quiet moment
    let quiet = 0
    const onScroll = () => {
      if ('requestIdleCallback' in window) quiet = window.requestIdleCallback(() => void open(), { timeout: 1000 })
      else quiet = globalThis.setTimeout(() => void open(), 200) as unknown as number
    }
    if (window.scrollY > 0) onScroll()
    else window.addEventListener('scroll', onScroll, { once: true, passive: true })

    const onResize = () => mine?.resize()
    window.addEventListener('resize', onResize)
    document.addEventListener('visibilitychange', rest)
    return () => {
      closed = true
      window.removeEventListener('scroll', onScroll)
      if ('cancelIdleCallback' in window) window.cancelIdleCallback(quiet)
      else globalThis.clearTimeout(quiet)
      window.removeEventListener('resize', onResize)
      document.removeEventListener('visibilitychange', rest)
      observer?.disconnect()
      mine?.dispose()
      scene.current = null
    }
  }, [version, night, pieces, asked])

  useEffect(() => scene.current?.setLamp(lampOn), [lampOn, live])
  useEffect(() => scene.current?.setFound(progress.found), [progress.found, live])
  // All four embers: the dragon wakes when the visitor stands in the dream.
  // Someone who woke it on an earlier visit sees it already on its card.
  useEffect(() => {
    if (live && complete && stop === 4) scene.current?.wake(wasComplete.current)
  }, [live, complete, stop])

  // --- what the visitor does --------------------------------------------------
  function onPointer(e: PointerEvent) {
    const box = stage.current?.getBoundingClientRect()
    if (!box) return
    const [x, y] = onStage(e, box)
    scene.current?.setPointer(x, y)
    if (section.current) section.current.style.cursor = pieceUnder(e) ? 'pointer' : ''
  }
  // A product card in the last world opens its page. (With a keyboard: the
  // same products are links in the ring at the top and behind "See the pieces".)
  function pieceUnder(e: MouseEvent): string | undefined {
    const box = stage.current?.getBoundingClientRect()
    if (!box || (e.target instanceof Element && e.target.closest('a, button'))) return undefined
    return scene.current?.pieceAt(...onStage(e, box))
  }
  function onClick(e: MouseEvent) {
    const slug = pieceUnder(e)
    if (slug) void navigate(`/product/${slug}`)
  }
  // Keyboard: standing on a hidden ember brings the flame (or the drone) there
  function onEmberFocus(e: { currentTarget: HTMLButtonElement }) {
    const box = stage.current?.getBoundingClientRect()
    const own = e.currentTarget.getBoundingClientRect()
    if (!box || !e.currentTarget.matches(':focus-visible')) return
    const x = (own.left + own.width / 2 - box.left) / box.width
    const y = (own.top + own.height / 2 - box.top) / box.height
    scene.current?.setPointer(x * 2 - 1, 1 - y * 2, true)
  }
  const find = (suit: Suit) => setProgress((old) => withEmber(old, suit))

  function goTo(screens: number) {
    const top = (section.current?.getBoundingClientRect().top ?? 0) + window.scrollY
    glideTo(top + screens * (stage.current?.clientHeight ?? 0))
  }

  const showPicture = (world: number) => (version === 'full' ? !live && world === stop : Math.abs(world - stop) <= 1)

  return (
    <section
      ref={section}
      id="night"
      aria-labelledby="night-title"
      onPointerMove={onPointer}
      onPointerDown={onPointer}
      onClick={onClick}
      className="relative"
      style={{ height: `${walkScreens * 100}svh` }}
    >
      <div ref={stage} className="sticky top-0 h-svh overflow-hidden bg-surface">
        <h2 id="night-title" className="sr-only">
          One night, four worlds
        </h2>
        {worlds.map(
          ({ suit: name }, i) =>
            showPicture(i + 1) && (
              <div
                key={name}
                ref={(el) => {
                  pictures.current[i] = el
                }}
                className="absolute inset-0"
                style={{ opacity: i === 0 && stop === 1 ? 1 : 0 }}
              >
                <picture className={'absolute inset-0' + (version === 'light' ? ' slow-push' : '')}>
                  <source media="(max-aspect-ratio: 9/10)" srcSet={pictureSrc(name, 'tall', night)} />
                  <img
                    src={pictureSrc(name, 'wide', night)}
                    alt=""
                    loading="lazy"
                    fetchPriority="low"
                    decoding="async"
                    className="size-full object-cover"
                  />
                </picture>
                {version === 'light' && withVideo && near && i + 1 === stop && <WorldVideo src={videoSrc(name, night)} />}
              </div>
            ),
        )}
        {version === 'full' && (
          <canvas
            ref={canvas}
            aria-hidden="true"
            className={
              'absolute inset-0 size-full transition-opacity duration-[700ms] ease-in-out ' + (live ? 'opacity-100' : 'opacity-0')
            }
          />
        )}

        {/* A shade under the words, so they read on every world */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-3/5 bg-linear-to-t from-surface/90 via-surface/50 to-transparent landscape:inset-y-0 landscape:right-auto landscape:h-full landscape:w-3/5 landscape:bg-linear-to-r landscape:from-surface/80 landscape:via-surface/35"
        />
        {/* The night begins and ends softly: it melts into the page above and below */}
        <div
          ref={sky}
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-2/5 bg-linear-to-b from-surface to-transparent"
        />
        <div
          ref={ground}
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-40 bg-linear-to-t from-surface to-transparent opacity-0"
        />

        {worlds.map((w, i) => (
          <button
            // A new element when the scene stops: the old one carries its last position
            key={w.suit + (live ? '-live' : '')}
            ref={(el) => {
              emberButtons.current[w.suit] = el
            }}
            type="button"
            aria-label="A small ember"
            onClick={() => find(w.suit)}
            onFocus={onEmberFocus}
            hidden={progress.found.includes(w.suit) || stop !== i + 1}
            style={live ? undefined : pictureEmber[w.suit]}
            className={
              'absolute top-0 left-0 -mt-6 -ml-6 size-12 cursor-pointer rounded-full ' +
              (live
                ? 'invisible'
                : version === 'full'
                  ? 'hidden'
                  : 'grid place-items-center after:size-2 after:rounded-full after:bg-accent after:opacity-70 after:shadow-[0_0_14px_4px_var(--color-accent)]')
            }
          />
        ))}
        {live && (
          <button
            ref={lampButton}
            type="button"
            aria-pressed={lampOn}
            aria-label="Desk lamp"
            onClick={() => setLampOn((on) => !on)}
            className="invisible absolute top-0 left-0 -mt-12 -ml-9 h-24 w-18 cursor-pointer rounded-full"
          />
        )}

        {/* Always there: the suits (they fill as embers are found) and the way out */}
        <div className={container + ' pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-between gap-4 pb-6'}>
          <p className="flex items-center gap-2 text-ink-muted">
            <span className="sr-only" role="status">
              {progress.found.length > 0 && `${countOf(progress.found.length, 'ember')} of 4 found`}
            </span>
            {worlds.map((w) => (
              <SuitIcon
                key={w.suit}
                suit={w.suit}
                size={16}
                filled={progress.found.includes(w.suit)}
                className={progress.found.includes(w.suit) ? 'text-ink-strong' : 'opacity-60'}
              />
            ))}
          </p>
          {stop !== 4 && (
            <button type="button" onClick={() => goTo(walkScreens)} className={button('secondary') + ' pointer-events-auto'}>
              Skip the walk
            </button>
          )}
        </div>

        {/* The words. They all stand in the same place; the nearest world's show. */}
        {worlds.map((w, i) => (
          <div
            key={w.suit}
            className={container + ' pointer-events-none absolute inset-0 flex items-end pb-28 landscape:items-center landscape:pt-18 landscape:pb-0'}
          >
            <div
              ref={(el) => {
                words.current[i] = el
              }}
              className="flex max-w-105 flex-col items-start gap-3 md:gap-4"
              style={{ opacity: 0 }}
            >
              <p className="flex items-center gap-2 text-label text-ink-muted">
                <SuitIcon suit={w.suit} size={14} />
                {w.time}
                <span className="sr-only">, {w.name}</span>
              </p>
              <h3 className="text-heading-3 text-balance text-ink-strong sm:text-heading-2 lg:text-heading-1">
                <SlowWords text={i === 3 && complete ? 'You stayed awake. This was made for you.' : w.line} on={near && stop === i + 1} />
              </h3>
              {i === 3 && (
                <>
                  <p className="text-body text-ink-muted tabular-nums">{nightWords(night)}</p>
                  <Link
                    to="/coming-soon"
                    // Tab reaches it from anywhere in the walk: go to where it can be seen
                    onFocus={() => stop !== 4 && goTo(screensAt(4))}
                    className={button('primary', 'hero') + (stop === 4 ? ' pointer-events-auto' : '') + ' mt-2'}
                  >
                    See the pieces
                  </Link>
                  {/* Without the 3D the products stand here as small photos */}
                  {!live && pieces.length > 0 && (
                    <ul className={'mt-2 flex gap-3' + (stop === 4 ? ' pointer-events-auto' : '')}>
                      {pieces.slice(0, 5).map((p) => (
                        <li key={p.slug}>
                          <Link to={`/product/${p.slug}`} aria-label={p.name} onFocus={() => stop !== 4 && goTo(screensAt(4))} className="block size-14 overflow-hidden rounded-xl ring-1 ring-line">
                            <img src={p.thumb} alt="" width={56} height={56} loading="lazy" decoding="async" className="size-full object-cover" />
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              )}
            </div>
          </div>
        ))}
      </div>
      {/* The page darkens a little before the walk, and goes on melting under it */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-full -z-1 h-72 bg-linear-to-t from-surface to-transparent" />
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-full -z-1 h-72 bg-linear-to-b from-surface to-transparent" />
    </section>
  )
}

// A point of the page as a point of the scene: -1..1, 0 in the middle.
function onStage(e: MouseEvent, box: DOMRect): [number, number] {
  return [((e.clientX - box.left) / box.width) * 2 - 1, 1 - ((e.clientY - box.top) / box.height) * 2]
}

function pictureSrc(name: string, shape: 'tall' | 'wide', night: number) {
  const which = name === 'clubs' ? `clubs-${dreamPicture(night)}` : name
  return `/dream/world-${which}-${shape}.webp`
}

function videoSrc(name: string, night: number) {
  const shape = window.matchMedia('(max-aspect-ratio: 9/10)').matches ? 'tall' : 'wide'
  return pictureSrc(name, shape, night).replace('.webp', '.webm')
}

// The world in slow motion, for devices that cannot draw it live. It covers
// the picture once it really plays; a browser that cannot play it shows the
// picture.
function WorldVideo({ src }: { src: string }) {
  const [playing, setPlaying] = useState(false)
  const [file, setFile] = useState<string>()
  // Downloaded whole, not streamed: Safari refuses to stream from a host that
  // does not send files in parts, and the loop never has to load again.
  useEffect(() => {
    const leave = new AbortController()
    let made: string | undefined
    fetch(src, { signal: leave.signal })
      .then((r) => (r.ok ? r.blob() : Promise.reject(new Error('no video'))))
      .then((blob) => {
        if (leave.signal.aborted) return
        made = URL.createObjectURL(blob)
        setFile(made)
      })
      .catch(() => undefined) // the picture stays
    return () => {
      leave.abort()
      if (made) URL.revokeObjectURL(made)
    }
  }, [src])
  if (!file) return null
  return (
    <video
      src={file}
      autoPlay
      muted
      loop
      playsInline
      disablePictureInPicture
      aria-hidden="true"
      tabIndex={-1}
      onPlaying={() => setPlaying(true)}
      className={'absolute inset-0 size-full object-cover transition-opacity duration-[700ms] ease-in-out ' + (playing ? 'opacity-100' : 'opacity-0')}
    />
  )
}

// Where the embers glow on the pictures (visitors without the 3D scene).
const pictureEmber: Record<Suit, CSSProperties> = {
  spades: { left: '86%', top: '38%' },
  hearts: { left: '88%', top: '46%' },
  diamonds: { left: '82%', top: '41%' },
  clubs: { left: '90%', top: '72%' },
}

// Puts the invisible buttons exactly over the things in the scene.
function placeButtons(spots: Spots, embers: Partial<Record<Suit, HTMLButtonElement | null>>, lamp: HTMLButtonElement | null) {
  const put = (el: HTMLElement | null | undefined, spot: Spot) => {
    if (!el) return
    el.style.visibility = spot.here ? 'visible' : 'hidden'
    el.style.pointerEvents = spot.shown > 0.4 ? 'auto' : 'none'
    if (spot.here) el.style.transform = `translate(${spot.x.toFixed(1)}px, ${spot.y.toFixed(1)}px)`
  }
  for (const w of worlds) put(embers[w.suit], spots.embers[w.suit])
  put(lamp, spots.lamp)
}
