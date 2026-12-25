import { CanvasTexture, Group, SRGBColorSpace, Vector3, type PerspectiveCamera, type Texture } from 'three'
import { makeCard, type Card } from './card.ts'
import { ease, mix } from './kit.ts'

// The live products in the 3D night. Every product becomes a playing card,
// painted here from its own photo and name, so a product added in admin is in
// the night at once. The first ones are the giant cards between the worlds;
// all of them circle under the dragon in the last world.

export type Piece = { slug: string; name: string; photo: string; thumb: string }
export type PieceCard = Piece & { art: Texture }

export const mostPieces = 8 // more would hide each other in the circle

export const photoLight = 1.8 // how much brighter than white paper a product card is lit

const width = 512
const height = 720
const pips = ['♠', '♥', '♦', '♣']
const ink = '#e8762a' // the foil of the card shines where it is orange (card.ts)

// Pieces whose photo does not arrive are left out.
export async function paintPieces(pieces: Piece[]): Promise<PieceCard[]> {
  await document.fonts?.load('600 40px Outfit').catch(() => undefined)
  const painted = await Promise.all(
    pieces.slice(0, mostPieces).map(async (piece, i) => {
      try {
        return { ...piece, art: await paint(piece, pips[i % 4]) }
      } catch {
        return undefined
      }
    }),
  )
  return painted.filter((p) => p !== undefined)
}

async function paint({ name, photo }: Piece, pip: string): Promise<Texture> {
  const picture = new Image()
  if (new URL(photo, location.href).origin !== location.origin) picture.crossOrigin = 'anonymous'
  picture.src = photo
  await picture.decode()

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const g = canvas.getContext('2d')
  if (!g) throw new Error('no canvas')
  g.fillStyle = '#10172a'
  g.fillRect(0, 0, width, height)

  // The photo, square, melting into the card below it
  const side = Math.min(picture.naturalWidth, picture.naturalHeight)
  const top = 74
  g.drawImage(picture, (picture.naturalWidth - side) / 2, (picture.naturalHeight - side) / 2, side, side, 0, top, width, width)
  for (const [from, to] of [
    [top, top + 70],
    [top + width, top + width - 110],
  ]) {
    const melt = g.createLinearGradient(0, from, 0, to)
    melt.addColorStop(0, 'rgb(16 23 42 / 1)')
    melt.addColorStop(1, 'rgb(16 23 42 / 0)')
    g.fillStyle = melt
    g.fillRect(0, Math.min(from, to), width, Math.abs(to - from))
  }

  // Two lines of foil round the edge
  g.strokeStyle = ink
  g.lineWidth = 5
  g.beginPath()
  g.roundRect(20, 20, width - 40, height - 40, 22)
  g.stroke()
  g.lineWidth = 2
  g.beginPath()
  g.roundRect(31, 31, width - 62, height - 62, 15)
  g.stroke()

  // A suit in two corners, like on a playing card
  g.fillStyle = ink
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.font = '40px serif'
  g.fillText(pip, 62, 66)
  g.save()
  g.translate(width - 62, height - 66)
  g.rotate(Math.PI)
  g.fillText(pip, 0, 0)
  g.restore()

  // The name, on one or two lines
  g.fillStyle = '#f6f3ee'
  g.font = '600 38px Outfit, sans-serif'
  const lines = twoLines(name, (text) => g.measureText(text).width <= width - 130)
  lines.forEach((line, i) => g.fillText(line, width / 2, 618 + (i - (lines.length - 1) / 2) * 44, width - 90))

  const art = new CanvasTexture(canvas)
  art.colorSpace = SRGBColorSpace
  art.anisotropy = 8
  return art
}

function twoLines(name: string, fits: (text: string) => boolean): string[] {
  if (fits(name)) return [name]
  const words = name.split(' ')
  let first = words[0]
  let used = 1
  while (used < words.length && fits(first + ' ' + words[used])) first += ' ' + words[used++]
  const rest = words.slice(used).join(' ')
  return rest === '' ? [first] : [first, rest]
}

// The cards circle slowly under the dragon. The one the visitor points at
// comes a little closer.
export function circleOf(pieces: PieceCard[], back: Texture, z0: number, narrow: boolean) {
  const group = new Group()
  // In front of the islands, so no card passes through one
  group.position.set(0, narrow ? 2.35 : 2.0, z0 - 10)
  const tall = narrow ? 0.85 : 1.15
  const wide = narrow ? 1.2 : 2.7
  const deep = narrow ? 1.2 : 1.45
  const cards = pieces.map(({ slug, art }) => {
    const card: Card = makeCard(tall, art, back)
    card.material.uniforms.uBright.value = photoLight
    group.add(card)
    return { slug, card, near: 0 }
  })

  const at = new Vector3()
  let pointed: string | undefined
  // Which card is under this point of the screen (-1..1)?
  function under(x: number, y: number, camera: PerspectiveCamera): string | undefined {
    let best: { slug: string; z: number } | undefined
    for (const { slug, card } of cards) {
      card.getWorldPosition(at)
      const away = at.distanceTo(camera.position)
      at.project(camera)
      const half = tall / 2 / (away * Math.tan((camera.fov / 2) * (Math.PI / 180)))
      if (Math.abs(y - at.y) > half || Math.abs(x - at.x) > (half * 0.71) / camera.aspect) continue
      if (!best || at.z < best.z) best = { slug, z: at.z }
    }
    return best?.slug
  }

  return {
    group,
    under,
    update(time: number, dt: number, pointer: { x: number; y: number }, camera: PerspectiveCamera) {
      pointed = under(pointer.x, pointer.y, camera)
      cards.forEach((c, i) => {
        c.near = ease(c.near, c.slug === pointed ? 1 : 0, 7, dt)
        const angle = (i / cards.length) * Math.PI * 2 + time * 0.13
        const s = Math.sin(angle)
        c.card.position.set(s * wide, Math.sin(time * 0.7 + i * 2) * 0.07 + c.near * 0.12, Math.cos(angle) * deep + c.near * 0.5)
        // They look at the visitor, turned a little along the circle
        c.card.rotation.y = mix(s * 0.5 + Math.sin(time * 0.5 + i) * 0.12, 0, c.near)
        c.card.rotation.z = Math.sin(time * 0.4 + i * 1.3) * 0.04 * (1 - c.near)
      })
    },
  }
}
