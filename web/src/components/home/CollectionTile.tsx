import { useState } from 'react'
import { Link } from 'react-router'
import { collectionLook, fallbackPhoto, type CollectionLook } from '../../lib/collectionPhoto'
import { countOf } from '../../lib/text'
import type { Category } from '../../lib/types'
import { ArrowUpRightIcon } from '../icons'

// One collection on the home page: a 4:5 photo with the name over it.
//
// Pointer over it (or Tab onto it): the photo leans in, a soft light passes
// once over it, the name lifts a little and the arrow nudges out. The
// Playcards tile also fans out three cards of the Dragon Flame deck.
// Phones have no hover, so there the tile stays still. Everything that
// moves is motion-safe: with reduced motion only colours change.
export function CollectionTile({ category, count, photo }: { category: Category; count?: number; photo?: string }) {
  // The photo can change once the products load (collectionPhoto in Home);
  // a broken link falls back to the house photo.
  const [broken, setBroken] = useState<string | undefined>(undefined)
  const src = photo !== undefined && broken === photo ? fallbackPhoto : photo
  const look = collectionLook(category)

  return (
    <Link to={`/shop/${category.slug}`} data-tilt="6" className="tilt-card group relative isolate block overflow-hidden rounded-2xl">
      <span className="block aspect-[4/5] bg-field">
        {src !== undefined && (
          <img
            src={src}
            alt=""
            width={800}
            height={1000}
            loading="lazy"
            decoding="async"
            // A broken link in admin: show a house photo instead of a hole.
            onError={() => setBroken(photo)}
            className={'size-full object-cover motion-safe:animate-fade-in ' + photoMotion[look]}
          />
        )}
      </span>

      {look === 'cards' && <CardFan />}

      {/* A soft band of light that crosses the photo once on hover */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -translate-x-full bg-linear-to-r from-transparent via-ink-strong/10 to-transparent opacity-0 motion-safe:group-hover:translate-x-full motion-safe:group-hover:opacity-100 motion-safe:group-hover:transition-[translate,opacity] motion-safe:group-hover:duration-slow motion-safe:group-hover:ease-out-drakon"
      />

      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-[45%] bg-linear-to-b from-transparent to-surface/85"
      />
      <span className="absolute inset-x-4 bottom-4 flex items-end justify-between gap-3 transition-transform duration-slow ease-out-drakon sm:inset-x-6 sm:bottom-6 motion-safe:group-hover:-translate-y-1 motion-safe:group-focus-visible:-translate-y-1">
        <span className="flex flex-col gap-1">
          <span className="text-title font-semibold text-ink-strong sm:text-heading-3">{category.name}</span>
          {/* "0 on sale" reads like a dead shop in the Coming soon stage: say nothing then */}
          {count !== undefined && count > 0 && (
            <span className="hidden text-caption text-ink-muted tabular-nums sm:block">
              {countOf(count, 'piece')} on sale
            </span>
          )}
        </span>
        <ArrowUpRightIcon className="shrink-0 text-ink-muted transition-[translate,color] duration-base ease-out-drakon group-hover:text-ink-strong group-focus-visible:text-ink-strong motion-safe:group-hover:translate-x-0.5 motion-safe:group-hover:-translate-y-0.5" />
      </span>

      {/* Hairline frame on top of the photo; it brightens on hover */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-2xl ring-1 ring-line ring-inset transition-shadow duration-base ease-out-drakon group-hover:ring-line-strong group-focus-visible:ring-line-strong"
      />
    </Link>
  )
}

// How the photo itself moves on hover, per kind of collection.
const photoBase = 'transition-[scale,rotate] duration-slow ease-out-drakon '
const photoMotion: Record<CollectionLook, string> = {
  cards: photoBase + 'motion-safe:group-hover:scale-[1.04] motion-safe:group-focus-visible:scale-[1.04]',
  // The football turns a little, as if someone touched it
  ball:
    photoBase +
    'motion-safe:group-hover:scale-[1.06] motion-safe:group-hover:rotate-6 motion-safe:group-focus-visible:scale-[1.06]',
  tech: photoBase + 'motion-safe:group-hover:scale-[1.06] motion-safe:group-focus-visible:scale-[1.06]',
  clothes: photoBase + 'motion-safe:group-hover:scale-[1.05] motion-safe:group-focus-visible:scale-[1.05]',
  plain: photoBase + 'motion-safe:group-hover:scale-[1.04] motion-safe:group-focus-visible:scale-[1.04]',
}

// Three cards of the Dragon Flame deck, hidden in a stack until hover, then
// fanned out like a hand of cards. Small files (300px wide, public/img/fan-*.webp).
// Class names are written out in full: Tailwind only finds whole words.
// Hidden (not downloaded) on touch screens, which have no hover.
const fanBase =
  'absolute hidden w-[34%] pointer-fine:block translate-y-[24%] scale-90 rounded-[6%] opacity-0 shadow-overlay transition-[translate,rotate,scale,opacity] duration-slow ease-out-drakon ' +
  'motion-safe:group-hover:scale-100 motion-safe:group-hover:opacity-100 motion-safe:group-focus-visible:scale-100 motion-safe:group-focus-visible:opacity-100 '

const fanCards = [
  {
    src: '/img/fan-ace.webp',
    className:
      'z-10 motion-safe:group-hover:-translate-x-[62%] motion-safe:group-hover:translate-y-[6%] motion-safe:group-hover:-rotate-[14deg] ' +
      'motion-safe:group-focus-visible:-translate-x-[62%] motion-safe:group-focus-visible:translate-y-[6%] motion-safe:group-focus-visible:-rotate-[14deg]',
  },
  {
    src: '/img/fan-king.webp',
    className:
      'z-20 motion-safe:group-hover:-translate-y-[4%] motion-safe:group-hover:[transition-delay:40ms] ' +
      'motion-safe:group-focus-visible:-translate-y-[4%]',
  },
  {
    src: '/img/fan-queen.webp',
    className:
      'z-10 motion-safe:group-hover:translate-x-[62%] motion-safe:group-hover:translate-y-[6%] motion-safe:group-hover:rotate-[14deg] motion-safe:group-hover:[transition-delay:80ms] ' +
      'motion-safe:group-focus-visible:translate-x-[62%] motion-safe:group-focus-visible:translate-y-[6%] motion-safe:group-focus-visible:rotate-[14deg]',
  },
]

function CardFan() {
  return (
    <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-[14%] flex justify-center">
      {fanCards.map((c) => (
        <img
          key={c.src}
          src={c.src}
          alt=""
          width={300}
          height={426}
          loading="lazy"
          decoding="async"
          className={fanBase + c.className}
        />
      ))}
    </span>
  )
}
