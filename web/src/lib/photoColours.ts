// Reads the colours of a product photo, so the front page can light its
// stage in them. Works for any photo uploaded in admin: nobody picks colours.

export type RGB = [number, number, number]
export type PhotoColours = {
  light: RGB // the strongest colour in the photo, as bright as a lamp
  second: RGB // another strong colour; the same as light when there is none
  edge: RGB // the backdrop of the photo
  bright: boolean // a white or light backdrop: the photo keeps its frame
}

// A cold night light: until a photo is read, or when it has no colour.
export const nightColours: PhotoColours = { light: [110, 140, 215], second: [118, 92, 168], edge: [22, 29, 48], bright: false }

const bins = 12 // the colour circle in 12 steps of 30 degrees
const greyUntil = 34 // weaker than this is a grey (or the navy leather), not a colour

// pixels: red, green, blue, alpha for each pixel, as a canvas gives them.
export function coloursOf(pixels: ArrayLike<number>, width: number, height: number): PhotoColours {
  const found = Array.from({ length: bins }, () => ({ weight: 0, r: 0, g: 0, b: 0 }))
  const edge = { n: 0, r: 0, g: 0, b: 0 }
  for (let i = 0; i < width * height; i++) {
    const [r, g, b] = [pixels[i * 4], pixels[i * 4 + 1], pixels[i * 4 + 2]]
    const x = i % width
    const y = Math.floor(i / width)
    if (x === 0 || y === 0 || x === width - 1 || y === height - 1) {
      edge.n++
      edge.r += r
      edge.g += g
      edge.b += b
    }
    const strength = Math.max(r, g, b) - Math.min(r, g, b)
    if (strength <= greyUntil) continue
    const weight = (strength - greyUntil) ** 2 // a small bright lamp counts more than a large dull wall
    const bin = found[Math.floor(hueOf(r, g, b) * bins) % bins]
    bin.weight += weight
    bin.r += r * weight
    bin.g += g * weight
    bin.b += b * weight
  }

  const back: RGB = edge.n > 0 ? [edge.r / edge.n, edge.g / edge.n, edge.b / edge.n] : nightColours.edge
  const colours = { edge: back.map(Math.round) as RGB, bright: 0.3 * back[0] + 0.59 * back[1] + 0.11 * back[2] > 110 }

  const best = strongest(found, () => true)
  // Almost nothing coloured: this photo has no colour
  if (best < 0 || found[best].weight < width * height * 8) return { ...nightColours, ...colours }
  const apart = (i: number) => Math.min(Math.abs(i - best), bins - Math.abs(i - best))
  const other = strongest(found, (i) => apart(i) >= 2 && found[i].weight > found[best].weight * 0.06)
  const light = asLamp(found[best])
  return { ...colours, light, second: other < 0 ? light : asLamp(found[other]) }
}

type Bin = { weight: number; r: number; g: number; b: number }

function strongest(found: Bin[], fits: (i: number) => boolean): number {
  let best = -1
  found.forEach((bin, i) => {
    if (bin.weight > 0 && fits(i) && (best < 0 || bin.weight > found[best].weight)) best = i
  })
  return best
}

// The average colour of a bin, made as bright as it can be.
function asLamp({ weight, r, g, b }: Bin): RGB {
  const up = 255 / (Math.max(r, g, b) / weight)
  return [r, g, b].map((v) => Math.round((v / weight) * up)) as RGB
}

// 0..1 round the colour circle: 0 red, 1/3 green, 2/3 blue
function hueOf(r: number, g: number, b: number): number {
  const most = Math.max(r, g, b)
  const range = most - Math.min(r, g, b)
  const sixth = most === r ? (g - b) / range : most === g ? 2 + (b - r) / range : 4 + (r - g) / range
  return (((sixth / 6) % 1) + 1) % 1
}

const read = new Map<string, Promise<PhotoColours>>()
const size = 64 // the photo is read as 64 x 64 pixels: fast, and thin coloured lines still count

// Never fails: a photo that cannot be read (broken, or on a host that does
// not allow it) gives the night colours.
export function readColours(src: string): Promise<PhotoColours> {
  let colours = read.get(src)
  if (!colours) {
    colours = look(src).catch(() => nightColours)
    read.set(src, colours)
  }
  return colours
}

async function look(src: string): Promise<PhotoColours> {
  const photo = new Image()
  // Without this the browser does not let us read a photo from another host
  if (new URL(src, location.href).origin !== location.origin) photo.crossOrigin = 'anonymous'
  photo.src = src
  await photo.decode()
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const g = canvas.getContext('2d', { willReadFrequently: true })
  if (!g) return nightColours
  g.drawImage(photo, 0, 0, size, size)
  return coloursOf(g.getImageData(0, 0, size, size).data, size, size)
}
