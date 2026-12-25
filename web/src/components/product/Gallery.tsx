import { useEffect, useRef, type ReactNode } from 'react'
import type { ProductImage } from '../../lib/types'
import { ArrowLeftIcon } from '../icons'
import { photoForKey, stepPhoto } from './gallery'
import { ProductPhoto } from './ProductPhoto'

type GalleryProps = {
  images: ProductImage[]
  index: number
  onIndex: (index: number) => void
  soldOut?: boolean
  shareName: string // the first photo flies in from the card (photoName.ts)
  badge?: ReactNode
}

// The photos of a product page: one long row that snaps from photo to photo.
// The browser does the swiping itself, so it follows the finger exactly.
// With a mouse: the two arrows, or the small photos below.
export function Gallery({ images, index, onIndex, soldOut = false, shareName, badge }: GalleryProps) {
  const row = useRef<HTMLDivElement>(null)
  const shown = useRef(0) // the photo the row stands on
  const aim = useRef<number | null>(null) // on the way to this photo after a tap

  // A tap on a small photo, an arrow or a variant: bring the row there.
  useEffect(() => {
    const el = row.current
    if (!el || index === shown.current) return
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    // The photos on the way are skipped when it is far: one short move is enough
    const near = index - Math.sign(index - shown.current)
    if (Math.abs(index - shown.current) > 1) el.scrollTo({ left: near * el.clientWidth, behavior: 'instant' })
    shown.current = index
    aim.current = index
    el.scrollTo({ left: index * el.clientWidth, behavior: calm ? 'instant' : 'smooth' })
  }, [index])

  // The row keeps its photo when the window changes size.
  useEffect(() => {
    const el = row.current
    if (!el) return
    const watcher = new ResizeObserver(() => el.scrollTo({ left: shown.current * el.clientWidth, behavior: 'instant' }))
    watcher.observe(el)
    return () => watcher.disconnect()
  }, [])

  function onScroll() {
    const el = row.current
    if (!el || el.clientWidth === 0) return
    const at = Math.min(images.length - 1, Math.max(0, Math.round(el.scrollLeft / el.clientWidth)))
    if (aim.current !== null) {
      if (Math.abs(el.scrollLeft - aim.current * el.clientWidth) < 2) aim.current = null
      return
    }
    if (at === shown.current) return
    shown.current = at
    onIndex(at)
  }

  if (images.length === 0) return <span className="block aspect-square rounded-2xl bg-field" />
  const many = images.length > 1

  return (
    <div className="flex flex-col gap-3">
      <div className="group/gallery relative">
        <div
          ref={row}
          tabIndex={-1}
          onScroll={onScroll}
          // A hand on the row ends a move that a tap began
          onPointerDown={() => (aim.current = null)}
          onWheel={() => (aim.current = null)}
          className="photo-row flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain rounded-2xl"
        >
          {images.map((img, i) => (
            <div key={img.src} className="photo-slide w-full shrink-0 snap-center snap-always">
              <div>
                <ProductPhoto
                  src={img.src}
                  alt={img.alt}
                  soldOut={soldOut}
                  zoomOnHover={false}
                  priority={i === 0}
                  shareName={i === 0 ? shareName : undefined}
                />
              </div>
            </div>
          ))}
        </div>
        {badge}
        {many && (
          <>
            <button type="button" aria-label="Previous photo" onClick={() => onIndex(stepPhoto(index, -1, images.length))} className={arrow + 'left-4'}>
              <ArrowLeftIcon />
            </button>
            <button type="button" aria-label="Next photo" onClick={() => onIndex(stepPhoto(index, 1, images.length))} className={arrow + 'right-4'}>
              <ArrowLeftIcon className="rotate-180" />
            </button>
          </>
        )}
      </div>
      {many && (
        <div
          // One Tab stop for the whole row; the arrow keys (and Home, End)
          // move between photos, as in any toolbar.
          role="toolbar"
          aria-label="Product photos"
          onKeyDown={(e) => {
            const next = photoForKey(e.key, index, images.length)
            if (next === null) return
            e.preventDefault()
            onIndex(next)
            e.currentTarget.querySelectorAll('button')[next]?.focus()
          }}
          className={'grid gap-2 sm:gap-3 ' + (images.length > 4 && images.length % 4 !== 0 ? 'grid-cols-5' : 'grid-cols-4')}
        >
          {images.map((img, i) => (
            <button
              key={img.src}
              type="button"
              aria-label={`Show photo: ${img.name}`}
              aria-pressed={i === index}
              tabIndex={i === index ? 0 : -1}
              onClick={() => onIndex(i)}
              className={
                'aspect-square overflow-hidden rounded-xl border bg-field transition-[border-color,opacity,translate] duration-base ease-out-drakon hover:opacity-100 ' +
                (i === index ? 'border-ink-strong opacity-100 motion-safe:-translate-y-1' : 'border-line opacity-60')
              }
            >
              <img src={img.thumb} alt="" width={240} height={240} decoding="async" className={'size-full object-cover ' + (soldOut ? 'grayscale' : '')} />
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

// Phones swipe, so there the arrows stay away from the photo.
const arrow =
  'absolute top-1/2 -mt-6 hidden size-12 place-items-center rounded-full bg-surface-glass text-ink-strong opacity-0 transition-opacity duration-base ease-out-drakon group-hover/gallery:opacity-100 focus-visible:opacity-100 pointer-fine:grid '
