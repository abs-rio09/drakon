import type { BufferAttribute, BufferGeometry } from 'three'
import { subjects } from './carvings/index.ts'
import type { Carve } from './carvings/pen.ts'

// Which carving hangs in which frame. The clay texture is a panel with 5 x 2
// empty frames that repeats over every wall. Each piece of wall starts at its
// own panel number, so every frame has its own column and row, and this plan
// says what is carved there. No design is used twice in the river hall.

export const columns = 26 * 5 // 26 panels of 5 frames
export const rows = 6

// The first panel of each piece of wall. The temple and the arch reach to
// both sides of their middle, so theirs is the panel in the middle.
export const startOf = { left: 0, right: 5, temple: 12, plain: 16, pillars: 18, arch: 25 }

// Moves a geometry (already scaled to panels) to its place in the plan. The
// thin sides of an extruded shape show only slices of frames: they stay plain.
export function hang<G extends BufferGeometry>(geometry: G, panel: number): G {
  const uv = geometry.getAttribute('uv') as BufferAttribute
  const normal = geometry.getAttribute('normal') as BufferAttribute
  const extruded = geometry.type === 'ExtrudeGeometry'
  for (let i = 0; i < uv.count; i++) {
    const edge = extruded && Math.abs(normal.getZ(i)) < 0.9
    uv.setX(i, uv.getX(i) + (edge ? startOf.plain : panel))
  }
  return geometry
}

// All carvings in one row, the subjects mixed evenly, so neighbours differ.
export const carvings: Carve[] = subjects
  .flatMap((subject) => Object.values(subject).map((carve, i, all) => ({ carve, at: (i + 0.5) / all.length })))
  .sort((a, b) => a.at - b.at)
  .map((c) => c.carve)

export type Cell = { column: number; row: number }

// Every frame of the river hall that a visitor can see, the best places first.
export function hallFrames(): Cell[] {
  const cells: Cell[] = []
  const middle = startOf.temple * 5
  for (let row = 0; row < 4; row++)
    for (let x = -3; x < 3; x++) {
      const inDoor = row < 2 && (x === -1 || x === 0)
      if (!inDoor) cells.push({ column: middle + x, row })
    }
  // The long walls: 19 of the 25 columns lie between the first card and the
  // temple. Left counts away from the visitor, right counts toward them.
  for (let i = 21; i >= 3; i--)
    for (let row = 0; row < 3; row++) {
      cells.push({ column: startOf.left * 5 + i, row })
      cells.push({ column: startOf.right * 5 + 24 - i, row })
    }
  // Six pillars on each side share a panel: the left one shows its first
  // frame to the river, the right one its second.
  for (let i = 0; i < 6; i++)
    for (let row = 0; row < 3; row++) for (const side of [0, 1]) cells.push({ column: (startOf.pillars + i) * 5 + side, row })
  return cells
}

// The arch in the last world gets what is left, then starts again.
export function archFrames(): Cell[] {
  const cells: Cell[] = []
  for (let row = 0; row < 4; row++) for (let x = -3; x < 3; x++) cells.push({ column: startOf.arch * 5 + x, row })
  return cells
}

// One number for each frame: 0 = plain, 1 = the first carving.
export function makePlan(): Uint8Array<ArrayBuffer> {
  const plan = new Uint8Array(columns * rows)
  ;[...hallFrames(), ...archFrames()].forEach(({ column, row }, i) => {
    plan[row * columns + column] = (i % carvings.length) + 1
  })
  return plan
}
