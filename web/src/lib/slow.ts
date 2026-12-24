// Soft motion for the page itself (the styles are in src/slow.css).

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

let watcher: IntersectionObserver | undefined
function watch() {
  watcher ??= new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue
        e.target.setAttribute('data-reveal', 'in')
        watcher?.unobserve(e.target)
      }
    },
    { threshold: 0.08, rootMargin: '0px 0px -6% 0px' },
  )
  return watcher
}

// <li ref={reveal}>: comes up out of the depth, once, when it is scrolled
// into view. Without IntersectionObserver or with reduced motion it is
// simply there.
export function reveal(el: HTMLElement | null) {
  if (!el || calm() || !('IntersectionObserver' in window)) return
  el.setAttribute('data-reveal', 'wait')
  // Tab can reach something that still waits: show it at once
  const onFocus = () => el.setAttribute('data-reveal', 'in')
  el.addEventListener('focusin', onFocus)
  watch().observe(el)
  return () => {
    el.removeEventListener('focusin', onFocus)
    watcher?.unobserve(el)
  }
}

const glideMs = 1200
let stopGlide: (() => void) | undefined

// Travels to a place on the page in one smooth move. The visitor always wins: a
// wheel, a touch or a key ends it.
export function glideTo(top: number) {
  stopGlide?.()
  if (calm()) {
    window.scrollTo({ top, behavior: 'instant' })
    return
  }
  const from = window.scrollY
  let start = 0
  let frame = 0
  const hands = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const
  const end = () => {
    cancelAnimationFrame(frame)
    for (const name of hands) window.removeEventListener(name, end)
    stopGlide = undefined
  }
  const step = (now: number) => {
    start ||= now
    const t = Math.min(1, (now - start) / glideMs)
    const eased = t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2
    window.scrollTo({ top: from + (top - from) * eased, behavior: 'instant' })
    if (t < 1) frame = requestAnimationFrame(step)
    else end()
  }
  for (const name of hands) window.addEventListener(name, end, { passive: true })
  stopGlide = end
  frame = requestAnimationFrame(step)
}
