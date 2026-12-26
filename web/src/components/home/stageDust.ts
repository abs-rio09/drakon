import type { RGB } from '../../lib/photoColours'
import type { Motion } from '../../lib/productLook'

// The small lights in the air around the piece on the front page, drawn on a
// canvas. Each kind of product has its own air; the colours are the photo's.

type Bit = {
  x: number // 0..1 of the width
  y: number // 0..1 of the height
  vx: number // per second
  vy: number
  size: number // radius in pixels
  age: number
  life: number // seconds
  power: number // 0..1
  sprite: HTMLCanvasElement
}

export type Air = { motion: Motion; light: RGB; second: RGB }
export type Dust = { set(air: Air): void; run(on: boolean): void; resize(): void; dispose(): void }

const floor = 0.62 // where the pieces stand, 0..1 of the height
const span = (from: number, to: number) => from + Math.random() * (to - from)
const side = () => (Math.random() < 0.5 ? -1 : 1)

const howMany: Record<Motion, number> = { cards: 34, glow: 16, ball: 26, swing: 30, fly: 26, cloth: 18, float: 20 }

// Where a new light starts and how it flies
function born(motion: Motion): Omit<Bit, 'age' | 'sprite'> {
  switch (motion) {
    case 'cards': // embers rise from the ground
      return { x: 0.5 + side() * span(0.04, 0.42), y: span(floor, 0.95), vx: span(-0.012, 0.012), vy: -span(0.06, 0.15), size: span(1.5, 4), life: span(3, 6), power: span(0.5, 1) }
    case 'glow': // soft balls of light come and go
      return { x: 0.5 + side() * span(0.08, 0.46), y: span(0.12, 0.8), vx: span(-0.01, 0.01), vy: -span(0.004, 0.02), size: span(14, 46), life: span(4, 8), power: span(0.12, 0.34) }
    case 'ball': { // sparks jump up and fall back
      const way = side()
      return { x: 0.5 + way * span(0.02, 0.16), y: floor + span(0, 0.04), vx: way * span(0.05, 0.2), vy: -span(0.12, 0.34), size: span(1.2, 3), life: span(1.2, 2.4), power: span(0.5, 1) }
    }
    case 'fly': { // the air blows outward, low over the ground
      const way = side()
      return { x: 0.5 + way * span(0.02, 0.1), y: floor + span(-0.02, 0.1), vx: way * span(0.1, 0.24), vy: span(-0.03, 0.03), size: span(1.5, 4), life: span(1.6, 3), power: span(0.25, 0.7) }
    }
    case 'swing': // glints sink down like snow
      return { x: span(0.04, 0.96), y: span(0, 0.7), vx: span(-0.008, 0.008), vy: span(0.015, 0.045), size: span(1.2, 3.4), life: span(2.5, 5), power: span(0.4, 1) }
    default: // dust in a quiet room
      return { x: span(0.04, 0.96), y: span(0.05, 0.9), vx: span(-0.014, 0.014), vy: -span(0.004, 0.02), size: span(1.5, 5), life: span(4, 8), power: span(0.2, 0.6) }
  }
}

// A soft round light in one colour, painted once and stamped many times
function lamp([r, g, b]: RGB): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const g2 = canvas.getContext('2d')
  if (g2) {
    const soft = g2.createRadialGradient(32, 32, 0, 32, 32, 32)
    soft.addColorStop(0, `rgb(${r} ${g} ${b} / 1)`)
    soft.addColorStop(0.3, `rgb(${r} ${g} ${b} / 0.45)`)
    soft.addColorStop(1, `rgb(${r} ${g} ${b} / 0)`)
    g2.fillStyle = soft
    g2.fillRect(0, 0, 64, 64)
  }
  return canvas
}

export function startDust(canvas: HTMLCanvasElement): Dust | undefined {
  const g = canvas.getContext('2d')
  if (!g) return undefined
  let bits: Bit[] = []
  let motion: Motion = 'float'
  let lamps: HTMLCanvasElement[] = []
  let frame = 0
  let last = 0
  let width = 0
  let height = 0

  const fresh = (): Bit => ({ ...born(motion), age: 0, sprite: lamps[Math.random() < 0.65 ? 0 : 1] })

  function step(now: number) {
    const dt = last === 0 ? 1 / 60 : Math.min(0.05, (now - last) / 1000)
    last = now
    g!.clearRect(0, 0, width, height)
    g!.globalCompositeOperation = 'lighter'
    const wanted = howMany[motion]
    bits = bits.flatMap((bit, i) => (bit.age < bit.life ? [bit] : i < wanted ? [fresh()] : []))
    // A few new ones per frame, so they do not all come at once
    if (bits.length < wanted && Math.random() < 0.3) bits.push(fresh())
    for (const bit of bits) {
      bit.age += dt
      if (motion === 'ball') bit.vy += 0.24 * dt // it falls back down
      bit.x += bit.vx * dt
      bit.y += bit.vy * dt
      const t = Math.min(1, bit.age / bit.life)
      const flicker = bit.size < 6 ? 0.75 + 0.25 * Math.sin(bit.age * 9 + bit.size * 40) : 1
      g!.globalAlpha = Math.max(0, Math.sin(Math.PI * t) * bit.power * flicker)
      const r = bit.size * 2
      g!.drawImage(bit.sprite, bit.x * width - r, bit.y * height - r, r * 2, r * 2)
    }
    frame = requestAnimationFrame(step)
  }

  return {
    set(air) {
      motion = air.motion
      lamps = [lamp(air.light), lamp(air.second)]
      // The lights of the piece before go out within half a second
      for (const bit of bits) if (bit.life - bit.age > 0.5) bit.life = bit.age + 0.5
    },
    run(on) {
      if (on === (frame !== 0)) return
      cancelAnimationFrame(frame)
      last = 0
      frame = on ? requestAnimationFrame(step) : 0
    },
    resize() {
      // Soft lights: one pixel per CSS pixel is enough, and cheap on a phone
      width = canvas.width = canvas.clientWidth
      height = canvas.height = canvas.clientHeight
    },
    dispose() {
      cancelAnimationFrame(frame)
      frame = 0
      bits = []
    },
  }
}
