import { useEffect, type RefObject } from 'react'

// Makes buttons and cards lean toward the pointer (src/depth.css).
//
// One listener on the whole page instead of one per card: it finds the
// nearest thing that can lean and writes four CSS variables on it. A phone
// has no hover, so there a card leans while a finger drags over it.

const canLean = '.btn-3d:not(:disabled), [data-tilt]'
const buttonDegrees = 6

export function useTilt(page: RefObject<HTMLElement | null>, on: boolean) {
  useEffect(() => {
    const root = page.current
    if (!root || !on) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

    let leaning: HTMLElement | null = null
    let frame = 0
    let last: PointerEvent | null = null

    function rest() {
      if (!leaning) return
      for (const name of ['--tilt-x', '--tilt-y', '--light-x', '--light-y']) leaning.style.removeProperty(name)
      leaning.removeAttribute('data-leaning')
      leaning = null
    }

    function lean() {
      frame = 0
      if (!last || !(last.target instanceof Element)) return
      const target = last.target.closest<HTMLElement>(canLean)
      if (target !== leaning) rest()
      if (!target) return
      leaning = target
      const box = target.getBoundingClientRect()
      if (box.width === 0 || box.height === 0) return
      // 0 at the left or top edge, 1 at the right or bottom edge
      const x = Math.min(1, Math.max(0, (last.clientX - box.left) / box.width))
      const y = Math.min(1, Math.max(0, (last.clientY - box.top) / box.height))
      const most = Number(target.dataset.tilt) || buttonDegrees
      target.style.setProperty('--tilt-x', `${((0.5 - y) * 2 * most).toFixed(2)}deg`)
      target.style.setProperty('--tilt-y', `${((x - 0.5) * 2 * most).toFixed(2)}deg`)
      target.style.setProperty('--light-x', `${Math.round(x * 100)}%`)
      target.style.setProperty('--light-y', `${Math.round(y * 100)}%`)
      target.setAttribute('data-leaning', '')
    }

    // At most once per frame, however fast the pointer reports.
    function onMove(e: PointerEvent) {
      last = e
      if (frame === 0) frame = requestAnimationFrame(lean)
    }
    function onEnd(e: PointerEvent) {
      if (e.type === 'pointerup' && e.pointerType === 'mouse') return // still hovering
      last = null
      rest()
    }

    root.addEventListener('pointermove', onMove, { passive: true })
    root.addEventListener('pointerleave', onEnd)
    root.addEventListener('pointerup', onEnd)
    root.addEventListener('pointercancel', onEnd)
    return () => {
      cancelAnimationFrame(frame)
      rest()
      root.removeEventListener('pointermove', onMove)
      root.removeEventListener('pointerleave', onEnd)
      root.removeEventListener('pointerup', onEnd)
      root.removeEventListener('pointercancel', onEnd)
    }
  }, [page, on])
}
