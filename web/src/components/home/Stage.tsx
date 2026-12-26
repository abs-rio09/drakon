import { useEffect, useRef, useState, type CSSProperties } from 'react'
import type { PhotoColours, RGB } from '../../lib/photoColours'
import type { Motion } from '../../lib/productLook'
import { startDust, type Dust } from './stageDust'

const triple = (c: RGB) => c.join(' ')

// The air of the front page's first screen, in the colours of the photo in
// the middle of the ring: its backdrop, its light, and small lights that move
// the way its kind of product does.
//
// id: which photo it belongs to. A new id fades in over the old air, so only
// opacity moves.
export function Stage({ id, colours, motion }: { id: string; colours: PhotoColours; motion: Motion }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const dust = useRef<Dust | undefined>(undefined)
  const [airs, setAirs] = useState([{ id, colours, turn: 0 }])
  const top = airs[airs.length - 1]
  if (top.id !== id) setAirs([top, { id, colours, turn: top.turn + 1 }])

  useEffect(() => {
    const el = canvas.current
    if (!el || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const mine = (dust.current = startDust(el))
    if (!mine) return
    let inView = true
    // Off screen or in a hidden tab nothing is drawn
    const rest = () => mine.run(inView && !document.hidden)
    const seen = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting
      rest()
    })
    const sized = new ResizeObserver(() => mine.resize())
    seen.observe(el)
    sized.observe(el)
    document.addEventListener('visibilitychange', rest)
    return () => {
      seen.disconnect()
      sized.disconnect()
      document.removeEventListener('visibilitychange', rest)
      mine.dispose()
      dust.current = undefined
    }
  }, [])

  // Runs after the effect above, so the first air arrives too
  useEffect(() => dust.current?.set({ motion, light: colours.light, second: colours.second }), [motion, colours])

  return (
    <div aria-hidden="true" className="stage">
      {airs.map((air) => (
        <div
          key={air.turn}
          className="stage-air animate-fade-in"
          style={
            {
              '--light': triple(air.colours.light),
              '--second': triple(air.colours.second),
              // A light backdrop would turn the whole page grey: stay in the night
              '--edge': air.colours.bright ? '22 29 48' : triple(air.colours.edge),
            } as CSSProperties
          }
        />
      ))}
      <canvas ref={canvas} className="absolute inset-0 size-full" />
    </div>
  )
}
