import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { getComingSoon } from '../../lib/api'
import { glideTo } from '../../lib/slow'
import { countOf } from '../../lib/text'
import { useApi } from '../../lib/useApi'
import { LoadError, SlowHint } from '../ui/LoadState'
import { SlowWords } from '../ui/SlowWords'
import { container, textLink } from '../ui/styles'
import { Showcase } from './Showcase'
import { slidesOf } from './showcaseMath'

// The first screen of the home page: the pieces themselves, in the 3D ring
// (he asked 2026-12-24: products first). Title, ring, name and heart fit on
// one screen, on a phone too.
//
// fallback: what to show when there are too few Coming soon photos for a ring.
export function Opening({ fallback }: { fallback: ReactNode }) {
  const state = useApi('coming-soon', getComingSoon)
  if (state.status === 'ready' && slidesOf(state.data).length < 3) return fallback

  function walk() {
    const night = document.getElementById('night')
    if (night) glideTo(night.getBoundingClientRect().top + window.scrollY)
  }

  return (
    <section
      id="coming-soon"
      aria-labelledby="hero-title"
      className="opening relative isolate flex min-h-[calc(100svh-73px)] scroll-mt-18 flex-col justify-center overflow-x-clip pt-4 pb-8 sm:pt-6"
    >
      <div className={container + ' flex flex-col items-center gap-5 sm:gap-6'}>
        <div className="flex flex-col items-center gap-2 text-center">
          <h1 id="hero-title" className="text-heading-2 text-ink-strong max-[379px]:text-heading-3 sm:text-heading-1 [@media(min-width:1024px)_and_(min-height:860px)]:text-display-md">
            <SlowWords text="Welcome to DRAKON." />
          </h1>
          <p className="text-body text-ink-muted sm:text-body-lg">Tap the heart on the pieces you want us to make.</p>
        </div>

        {state.status === 'ready' ? (
          <Showcase products={state.data} />
        ) : state.status === 'error' ? (
          <LoadError error={state.error} onRetry={state.reload} />
        ) : (
          <ShowcaseSkeleton />
        )}

        <p className="flex flex-wrap items-center justify-center gap-x-8 text-label text-ink-muted">
          <Link to="/coming-soon" className={textLink + ' inline-flex min-h-11 items-center'}>
            {state.data ? `See all ${countOf(state.data.length, 'piece')}` : 'See all pieces'}
          </Link>
          <button type="button" onClick={walk} className={textLink + ' inline-flex min-h-11 cursor-pointer items-center'}>
            Walk through the night
          </button>
        </p>
      </div>
    </section>
  )
}

// The ring's place while the pieces load, exactly as tall as the ring.
function ShowcaseSkeleton() {
  return (
    <div role="status" aria-label="Loading the pieces" className="flex w-full flex-col items-center gap-5 sm:gap-6">
      <div aria-hidden="true" className="showcase w-full">
        <span className="mx-auto block aspect-square w-(--slide) rounded-3xl bg-field" />
      </div>
      <div aria-hidden="true" className="flex h-34 flex-col items-center gap-3 pt-3">
        <span className="h-4 w-48 rounded bg-field" />
        <span className="h-3 w-32 rounded bg-field" />
      </div>
      <SlowHint />
    </div>
  )
}
