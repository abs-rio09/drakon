import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CylinderGeometry,
  DoubleSide,
  ExtrudeGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  Path,
  PlaneGeometry,
  Shape,
  Vector3,
} from 'three'
import { canvasTexture, ease, glow, pointedAt, scaleUV, seeded, smooth, water, type Frame, type Scenery } from './kit.ts'

// World 1, spades: an old river between terracotta walls, 10 pm. The
// pointer or finger carries a flame, and the carvings show where it shines.

// One terracotta panel, 8 x 4 units, drawn once and repeated. `relief` is
// the height of the carving (white = high); the colour is made from it.
function drawRelief(g: CanvasRenderingContext2D, W: number, H: number) {
  const rand = seeded(5)
  const u = W / 1024
  g.fillStyle = '#6a6a6a'
  g.fillRect(0, 0, W, H)
  g.save()
  g.scale(u, u)
  // brick courses behind everything
  g.strokeStyle = '#4b4b4b'
  g.lineWidth = 3
  for (let y = 0; y <= 512; y += 16) {
    g.beginPath()
    g.moveTo(0, y)
    g.lineTo(1024, y)
    g.stroke()
    for (let x = (y / 16) % 2 === 0 ? 0 : 24; x < 1024; x += 48) {
      g.beginPath()
      g.moveTo(x, y)
      g.lineTo(x, y + 16)
      g.stroke()
    }
  }
  const raised = () => {
    g.fillStyle = '#c4c4c4'
    g.strokeStyle = '#d2d2d2'
    g.shadowColor = '#000'
    g.shadowBlur = 5 * u
    g.shadowOffsetX = 2 * u
    g.shadowOffsetY = 2 * u
    g.lineWidth = 5
  }
  const petals = (n: number, r0: number, r1: number, wide: number) => {
    for (let i = 0; i < n; i++) {
      g.save()
      g.rotate((i / n) * Math.PI * 2)
      g.beginPath()
      g.moveTo(0, -r0)
      g.quadraticCurveTo(wide, -(r0 + r1) / 2, 0, -r1)
      g.quadraticCurveTo(-wide, -(r0 + r1) / 2, 0, -r0)
      g.fill()
      g.restore()
    }
  }
  const dot = (x: number, y: number, r: number) => {
    g.beginPath()
    g.arc(x, y, r, 0, Math.PI * 2)
    g.fill()
  }
  const curve = (points: number[], fill = false) => {
    g.beginPath()
    g.moveTo(points[0], points[1])
    for (let i = 2; i < points.length; i += 4) g.quadraticCurveTo(points[i], points[i + 1], points[i + 2], points[i + 3])
    if (fill) g.fill()
    else g.stroke()
  }
  const motifs = [
    // lotus
    () => {
      petals(16, 34, 78, 13)
      petals(8, 12, 44, 14)
      dot(0, 0, 12)
    },
    // river boat with a sail
    () => {
      curve([-74, 18, 0, 72, 74, 18, 0, 46, -74, 18], true)
      g.fillRect(-3, -66, 6, 90)
      curve([4, -62, 58, -30, 6, 8], true)
      for (let i = 0; i < 4; i++) curve([-72, 60 + i * 9, -48, 52 + i * 9, -24, 60 + i * 9, 0, 68 + i * 9, 24, 60 + i * 9, 48, 52 + i * 9, 72, 60 + i * 9])
    },
    // peacock
    () => {
      for (let i = 0; i < 9; i++) {
        g.save()
        g.translate(-6, 26)
        g.rotate(-1.35 + i * 0.26)
        g.fillRect(-2, -84, 4, 70)
        dot(0, -88, 9)
        g.restore()
      }
      curve([-10, 60, -44, 20, 8, 10, 40, 4, 34, -30, 30, -52, 46, -46, 60, -40, 46, -30, 58, 24, 10, 58, 0, 64, -10, 60], true)
      g.fillRect(2, 58, 4, 22)
      g.fillRect(14, 56, 4, 24)
    },
    // elephant
    () => {
      curve([-60, 66, -76, -30, -10, -36, 34, -40, 42, -20, 84, -30, 78, 20, 80, 62, 62, 60, 60, 34, 58, 20, 52, 30, 46, 34, 44, 40, 42, 66], true)
      g.fillStyle = '#6a6a6a'
      g.fillRect(-30, 34, 40, 34)
      g.fillStyle = '#e2e2e2'
      dot(56, -6, 4)
    },
    // sun with a face of rings
    () => {
      petals(24, 48, 82, 7)
      dot(0, 0, 40)
      g.strokeStyle = '#7a7a7a'
      for (const r of [28, 18, 8]) {
        g.beginPath()
        g.arc(0, 0, r, 0, Math.PI * 2)
        g.stroke()
      }
    },
    // two fish
    () => {
      for (const s of [1, -1]) {
        g.save()
        g.scale(s, s)
        curve([-62, -28, -10, -72, 44, -30, -10, 6, -62, -28], true)
        curve([38, -30, 76, -56, 66, -30, 76, -6, 38, -30], true)
        g.restore()
      }
    },
  ]
  // two rows of framed tiles
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 5; col++) {
      const x = col * 204.8 + 102.4
      const y = 160 + row * 196
      raised()
      g.lineWidth = 7
      g.strokeRect(x - 94, y - 90, 188, 180)
      g.shadowBlur = 0
      g.fillStyle = '#545454'
      g.fillRect(x - 87, y - 83, 174, 166)
      g.save()
      g.translate(x, y - 2)
      g.scale(0.92, 0.92)
      raised()
      motifs[(col + row * 2 + (row === 1 ? 1 : 0)) % motifs.length]()
      g.restore()
    }
  }
  // the bands above and below: leaves and beads
  raised()
  for (let x = 16; x < 1024; x += 32) {
    curve([x - 15, 58, x - 12, 22, x, 14, x + 12, 22, x + 15, 58], true)
    dot(x, 484, 9)
  }
  g.fillRect(0, 60, 1024, 6)
  g.fillRect(0, 462, 1024, 5)
  g.fillRect(0, 500, 1024, 6)
  g.shadowBlur = 0
  // age: chips and worn places
  for (let i = 0; i < 500; i++) {
    g.fillStyle = `rgba(${rand() > 0.5 ? 40 : 110},${50},${50},${rand() * 0.25})`
    g.fillStyle = `rgba(60,60,60,${rand() * 0.35})`
    dot(rand() * 1024, rand() * 512, rand() * 5)
  }
  g.restore()
}

export function terracotta(big: boolean) {
  const W = big ? 2048 : 1024
  const H = W / 2
  const relief = canvasTexture(W, H, (g) => drawRelief(g, W, H), false)
  const colour = canvasTexture(W, H, (g) => {
    drawRelief(g, W, H)
    // grey relief -> burnt clay
    g.globalCompositeOperation = 'multiply'
    g.fillStyle = '#d99a70'
    g.fillRect(0, 0, W, H)
    const rand = seeded(9)
    g.globalCompositeOperation = 'soft-light'
    for (let i = 0; i < 90; i++) {
      const r = (40 + rand() * 160) * (W / 1024)
      const x = rand() * W
      const y = rand() * H
      const stain = g.createRadialGradient(x, y, 0, x, y, r)
      stain.addColorStop(0, rand() > 0.5 ? 'rgba(20,24,30,.5)' : 'rgba(255,190,140,.35)')
      stain.addColorStop(1, 'rgba(0,0,0,0)')
      g.fillStyle = stain
      g.fillRect(0, 0, W, H)
    }
  })
  return new MeshStandardMaterial({ map: colour, bumpMap: relief, bumpScale: 9, roughness: 0.85, metalness: 0 })
}

// A Bengal river boat: a deep crescent hull and a woven roof.
export function makeBoat() {
  const boat = new Group()
  const wood = new MeshStandardMaterial({ color: '#8a5a3c', emissive: '#1e1009', roughness: 0.8, side: DoubleSide })
  const cane = new MeshStandardMaterial({ color: '#8a6a42', roughness: 1, side: DoubleSide })
  const along = 28
  const around = 8
  const points: number[] = []
  const index: number[] = []
  for (let i = 0; i <= along; i++) {
    const t = (i / along) * 2 - 1
    const rise = Math.pow(Math.abs(t), 2.6) * 1.15
    const half = 0.62 * Math.pow(1 - Math.pow(Math.abs(t), 2.4), 0.8) + 0.015
    for (let j = 0; j <= around; j++) {
      const a = (j / around) * Math.PI
      points.push(-Math.cos(a) * half, rise + 0.34 - Math.sin(a) * (0.5 - 0.2 * Math.abs(t)), t * 2.6)
    }
  }
  for (let i = 0; i < along; i++)
    for (let j = 0; j < around; j++) {
      const a = i * (around + 1) + j
      index.push(a, a + 1, a + around + 1, a + 1, a + around + 2, a + around + 1)
    }
  const hull = new BufferGeometry()
  hull.setAttribute('position', new BufferAttribute(new Float32Array(points), 3))
  hull.setIndex(index)
  hull.computeVertexNormals()
  boat.add(new Mesh(hull, wood))
  const roof = new Mesh(new CylinderGeometry(0.6, 0.6, 1.7, 18, 6, true, -Math.PI / 2, Math.PI), cane)
  roof.rotation.x = -Math.PI / 2
  roof.position.set(0, 0.34, 0.1)
  boat.add(roof)
  const deck = new Mesh(new BoxGeometry(0.8, 0.04, 2.1), wood)
  deck.position.y = 0.26
  boat.add(deck)
  const pole = new Mesh(new CylinderGeometry(0.02, 0.025, 1.5, 6), wood)
  pole.position.set(0, 1.05, -1.55)
  boat.add(pole)
  const lamp = new Mesh(
    new CylinderGeometry(0.07, 0.09, 0.2, 8),
    new MeshStandardMaterial({ color: '#241509', emissive: '#ffb15a', emissiveIntensity: 3 }),
  )
  lamp.position.set(0, 1.55, -1.5)
  boat.add(lamp)
  const halo = glow('#ff9a3c', 1.5, 0.8)
  halo.position.copy(lamp.position)
  boat.add(halo)
  return { boat, lampAt: lamp.position }
}

// The temple front at the end of the river: the curved Bengal roof line and
// a doorway shaped like a flame, where the next card stands.
function templeFront(material: MeshStandardMaterial) {
  const s = new Shape()
  s.moveTo(-9, -1)
  s.lineTo(-9, 5.6)
  s.quadraticCurveTo(0, 9.4, 9, 5.6)
  s.lineTo(9, -1)
  s.lineTo(-9, -1)
  const door = new Path()
  door.moveTo(-2.15, -0.4)
  door.lineTo(-2.15, 3.6)
  door.quadraticCurveTo(-2.1, 5.2, 0, 6.3)
  door.quadraticCurveTo(2.1, 5.2, 2.15, 3.6)
  door.lineTo(2.15, -0.4)
  door.lineTo(-2.15, -0.4)
  s.holes.push(door)
  const geometry = new ExtrudeGeometry(s, { depth: 1.1, bevelEnabled: true, bevelSize: 0.08, bevelThickness: 0.08, bevelSegments: 1, curveSegments: 16 })
  scaleUV(geometry, 1 / 8, 1 / 4)
  const front = new Mesh(geometry, material)
  const temple = new Group()
  temple.add(front)
  // cornices that follow the roof
  for (const [lift, out] of [
    [0, 0.3],
    [0.42, 0.18],
  ]) {
    const c = new Shape()
    c.moveTo(-9.2, 5.35 + lift)
    c.quadraticCurveTo(0, 9.15 + lift, 9.2, 5.35 + lift)
    c.lineTo(9.2, 5.6 + lift)
    c.quadraticCurveTo(0, 9.4 + lift, -9.2, 5.6 + lift)
    const g = new ExtrudeGeometry(c, { depth: 1.2 + out, bevelEnabled: false, curveSegments: 16 })
    scaleUV(g, 1 / 8, 1 / 4)
    temple.add(new Mesh(g, material))
  }
  return temple
}

export function historical(clay: MeshStandardMaterial, narrow: boolean): Scenery {
  const group = new Group()
  const side = narrow ? 3.1 : 4.7

  for (const s of [-1, 1]) {
    // the long wall, its foot and the steps down to the river
    const wall = new Mesh(scaleUV(new PlaneGeometry(40, 6), 5, 1.5), clay)
    wall.rotation.y = (-s * Math.PI) / 2
    wall.position.set(s * side, 3, -14)
    group.add(wall)
    for (let i = 0; i < 3; i++) {
      const step = new Mesh(scaleUV(new BoxGeometry(0.5, 0.26, 40), 0.06, 0.06), clay)
      step.position.set(s * (side - 0.25 - i * 0.42), 0.34 - i * 0.22, -14)
      group.add(step)
    }
    const top = new Mesh(new BoxGeometry(0.7, 0.3, 40), clay)
    top.position.set(s * (side + 0.1), 6.1, -14)
    group.add(top)
    // half-round pillars give the wall a rhythm
    const pillar = new CylinderGeometry(0.34, 0.4, 6, 12, 1)
    scaleUV(pillar, 0.4, 1.5)
    for (let i = 0; i < 6; i++) {
      const p = new Mesh(pillar, clay)
      p.position.set(s * side, 3, -3 - i * 4.6)
      group.add(p)
    }
  }

  const river = water(14, 44, '#04070d')
  river.mesh.position.set(0, 0.05, -14)
  group.add(river.mesh)

  const temple = templeFront(clay)
  temple.position.set(0, 0, -29.8)
  group.add(temple)

  const { boat, lampAt } = makeBoat()
  boat.position.set(narrow ? 0.85 : 1.75, 0, -18.2)
  boat.rotation.y = 0.42 + Math.PI
  group.add(boat)

  const moon = glow('#c9d8ff', 9, 0.8)
  moon.position.set(narrow ? -3 : -9, 15, -60)
  const disc = glow('#ffffff', 3, 1.6)
  disc.position.copy(moon.position)
  group.add(moon, disc)

  const flame = glow('#ff8a2b', 1.1, 1.3)
  const flameHeart = glow('#ffe2b0', 0.32, 1.6)
  group.add(flame, flameHeart)

  // The hidden ember sits behind one carving: in the wall on the right, or on
  // a phone (which cannot see that far to the side) next to the temple door.
  const ember = { at: narrow ? new Vector3(2.6, 3, -28.5) : new Vector3(side - 0.12, 2.35, -17), shown: 0 }
  const flameAt = new Vector3(0, 2, -8)
  const aim = new Vector3()
  const lampWorld = new Vector3()

  return {
    group,
    ember,
    air: {
      top: '#050a18',
      bottom: '#15233f',
      fog: '#0a1222',
      fogDensity: 0.022,
      sky: '#4a63a0',
      ground: '#20180f',
      soft: 0.42,
      key: '#9db6ee',
      keyPower: 0.55,
      keyFrom: [-6, 10, -4],
      stars: 1,
      dust: '#ff9d4d',
    },
    update({ time, dt, pointer, camera, lights }: Frame) {
      // The flame hangs a few steps in front of the visitor, under the pointer
      aim.set(pointer.x, pointer.y, 0.5).unproject(camera).sub(camera.position).normalize()
      // as far as the wall, the temple or the water lets it go
      const reach = Math.min(
        (side - 0.55 - Math.sign(aim.x) * camera.position.x) / Math.max(0.01, Math.abs(aim.x)),
        (camera.position.z + 27.6) / Math.max(0.01, -aim.z),
        16,
      )
      aim.multiplyScalar(reach).add(camera.position)
      aim.y = Math.min(5.4, Math.max(0.5, aim.y))
      flameAt.x = ease(flameAt.x, aim.x, 7, dt)
      flameAt.y = ease(flameAt.y, aim.y, 7, dt)
      flameAt.z = ease(flameAt.z, aim.z, 9, dt)
      const flicker = 0.88 + 0.08 * Math.sin(time * 11) + 0.06 * Math.sin(time * 23 + 1)
      flame.position.copy(flameAt)
      const away = flameAt.distanceTo(camera.position)
      flame.scale.setScalar(flicker * Math.min(2, 0.35 + away * 0.13))
      flameHeart.position.copy(flameAt)
      flameHeart.scale.setScalar(Math.min(0.6, 0.1 + away * 0.04))
      // it stays out of the visitor's eyes while it catches up
      flame.material.opacity = flameHeart.material.opacity = smooth(1.4, 3.2, away)
      lights[0].color.set('#ffa863')
      lights[0].position.copy(flameAt)
      lights[0].intensity = 34 * flicker
      lights[0].distance = 13

      boat.position.y = 0.02 + Math.sin(time * 0.7) * 0.07
      boat.rotation.z = Math.sin(time * 0.6) * 0.05
      boat.rotation.x = Math.sin(time * 0.43) * 0.03
      lampWorld.copy(lampAt).applyMatrix4(boat.matrixWorld)
      lights[1].color.set('#ffb36e')
      lights[1].position.copy(lampWorld)
      lights[1].intensity = 13 * (0.94 + 0.06 * Math.sin(time * 9))
      lights[1].distance = 12
      // a lamp inside the doorway, behind the card, so the temple calls you
      lights[2].color.set('#ffbf85')
      lights[2].position.set(0, 3.2, -27)
      lights[2].intensity = 34
      lights[2].distance = 16

      river.uniforms.uTime.value = time
      river.uniforms.uLamp.value[0].copy(flameAt)
      river.uniforms.uLamp.value[1].copy(lampWorld)
      river.uniforms.uLampColour.value[0].set('#ff8b3a').multiplyScalar(1.1 * flicker)
      river.uniforms.uLampColour.value[1].set('#ff9a45').multiplyScalar(1.2)
      river.uniforms.uFog.value.set('#0a1222')
      river.uniforms.uFogDensity.value = 0.022

      ember.shown = pointedAt(camera, flameAt, ember.at)
    },
  }
}
