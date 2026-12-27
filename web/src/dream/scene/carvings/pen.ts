// The chisel for the terracotta frames. A carving is a small drawing around
// (0, 0), about 156 wide and 148 high. Raised parts are light, cut parts are
// dark: the scene reads the picture as height (historical.ts).

export type Carve = (p: Pen) => void
export type Pen = ReturnType<typeof makePen>

export const ground = '#545454' // the flat back of a frame
const raised = '#c4c4c4'
const edge = '#d2d2d2'
const cut = '#626262'

// `u`: how many pixels one unit is (shadows do not follow the canvas scale).
export function makePen(g: CanvasRenderingContext2D, u: number) {
  g.lineCap = g.lineJoin = 'round'
  const up = () => {
    g.fillStyle = raised
    g.strokeStyle = edge
    g.shadowColor = '#000'
    g.shadowBlur = 5 * u
    g.shadowOffsetX = g.shadowOffsetY = 2 * u
  }
  const down = () => {
    g.fillStyle = g.strokeStyle = cut
    g.shadowColor = 'transparent'
  }
  const oval = (x: number, y: number, rx: number, ry: number, turn: number) => {
    g.beginPath()
    g.ellipse(x, y, rx, ry, (turn * Math.PI) / 180, 0, Math.PI * 2)
    g.fill()
  }
  const line = (d: string, width: number) => {
    g.lineWidth = width
    g.stroke(new Path2D(d))
  }
  const pen = {
    // raised: a filled shape, a line, a dot, an oval, a bar (from its top left)
    f(d: string) {
      up()
      g.fill(new Path2D(d))
    },
    s(d: string, width = 5) {
      up()
      line(d, width)
    },
    o(x: number, y: number, r: number) {
      up()
      oval(x, y, r, r, 0)
    },
    e(x: number, y: number, rx: number, ry: number, turn = 0) {
      up()
      oval(x, y, rx, ry, turn)
    },
    b(x: number, y: number, w: number, h: number) {
      up()
      g.fillRect(x, y, w, h)
    },
    // cut into a raised part: a line, a dot, a filled shape
    c(d: string, width = 3) {
      down()
      line(d, width)
    },
    h(x: number, y: number, r: number, ry = r, turn = 0) {
      down()
      oval(x, y, r, ry, turn)
    },
    k(d: string) {
      down()
      g.fill(new Path2D(d))
    },
    // a leaf or petal that starts at a point and grows in a direction (0 = up)
    l(x: number, y: number, long: number, wide: number, turn = 0) {
      up()
      g.save()
      g.translate(x, y)
      g.rotate((turn * Math.PI) / 180)
      g.fill(new Path2D(`M0 0Q${wide} ${-long / 2} 0 ${-long}Q${-wide} ${-long / 2} 0 0Z`))
      g.restore()
    },
    // the same thing somewhere else, smaller or turned
    at(x: number, y: number, size: number, turn: number, draw: () => void) {
      g.save()
      g.translate(x, y)
      g.rotate((turn * Math.PI) / 180)
      g.scale(size, size)
      draw()
      g.restore()
    },
    // n times around the middle
    n(times: number, draw: (i: number) => void, start = 0) {
      for (let i = 0; i < times; i++) pen.at(0, 0, 1, start + (i * 360) / times, () => draw(i))
    },
    // left and right alike
    m(draw: () => void) {
      draw()
      g.save()
      g.scale(-1, 1)
      draw()
      g.restore()
    },
    // a small flower
    w(x: number, y: number, petals: number, r: number, wide: number) {
      pen.at(x, y, 1, 0, () => {
        pen.n(petals, () => pen.l(0, -r * 0.2, r * 0.8, wide))
        pen.o(0, 0, r * 0.24)
      })
    },
    // a line of water
    v(y: number, width = 4) {
      pen.s(`M-76 ${y}q9.5 -9 19 0t19 0 19 0 19 0 19 0 19 0 19 0 19 0`, width)
    },
  }
  return pen
}
