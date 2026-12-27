import {
  ACESFilmicToneMapping,
  AdditiveBlending,
  BackSide,
  BufferAttribute,
  BufferGeometry,
  Color,
  DirectionalLight,
  FogExp2,
  HemisphereLight,
  InstancedMesh,
  Material,
  Mesh,
  PerspectiveCamera,
  PointLight,
  Points,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  SRGBColorSpace,
  Texture,
  TextureLoader,
  Vector3,
  WebGLRenderer,
} from 'three'
import type { Suit } from '../worlds.ts'
import { newWatch, sharpness, watchFrame } from '../quality.ts'
import { cardShape, makeCard, type Card } from './card.ts'
import { dream } from './dream.ts'
import { historical, terracotta } from './historical.ts'
import { clamp01, ease, endGLSL, forgetGlow, glow, mix, noiseGLSL, seeded, smooth, type Air, type Frame, type Scenery } from './kit.ts'
import { circleOf, paintPieces, photoLight, type Piece } from './pieces.ts'
import { present } from './present.ts'
import { tech } from './tech.ts'

// The living 3D night. dream/Walk.tsx loads this file after the page shows,
// tells it where the visitor is, and gets back where the embers and the
// lamp are on the screen (the buttons for them are normal page buttons).
//
// All four worlds stand behind each other on one long line. A giant card
// stands at each border; only one world is drawn at a time. The change
// happens while the card fills the whole screen, then the card burns away.

// Pixels on the screen. `here`: in this world and in view. `shown` 0..1: how
// visible it is right now (an ember hides until something reveals it).
export type Spot = { x: number; y: number; here: boolean; shown: number }
export type Spots = { embers: Record<Suit, Spot>; lamp: Spot }

export type Night = {
  setPlace(place: number): void
  // -1..1. hold: keep pointing there (a keyboard user stands on an ember)
  setPointer(x: number, y: number, hold?: boolean): void
  setLamp(on: boolean): void
  setFound(found: Suit[]): void
  wake(atOnce?: boolean): void
  // The product card under this point (-1..1), only in the last world
  pieceAt(x: number, y: number): string | undefined
  resize(): void
  run(on: boolean): void // draw, or rest (off screen, hidden tab)
  still(place: number, time: number): void // one picture (used to take the world pictures)
  film(): (dt: number, swayX: number, swayY: number) => void // the next frame of a video, after still()
  dispose(): void
}

type Options = {
  canvas: HTMLCanvasElement
  night: number
  pieces: Piece[] // the live products, in the order of the ring
  // The first frame is on the canvas: the picture can fade out.
  onReady(): void
  onSpots(spots: Spots): void
  // Too slow on this phone, or the graphics card gave up: show the pictures.
  onStop(): void
}

const suits: Suit[] = ['spades', 'hearts', 'diamonds', 'clubs']
const fov = 50
const halfTan = Math.tan((fov / 2) * (Math.PI / 180))

// Where each world starts: the place of the card in front of it.
const start = { historical: 0, present: -28, tech: -39.55, dream: -73.55 }

const gateAir: Air = {
  top: '#04060d',
  bottom: '#0a0f1b',
  fog: '#0a0f1b',
  fogDensity: 0.05,
  sky: '#2a3a60',
  ground: '#0a0a10',
  soft: 0.3,
  key: '#8fa4d8',
  keyPower: 0.2,
  keyFrom: [-4, 6, 4],
  stars: 0.5,
  dust: '#ff8a3c',
}

type Shot = { place: number; at: [number, number, number]; look: [number, number, number]; aside: number }

export async function startNight(options: Options): Promise<Night> {
  const { canvas, night } = options
  const loader = new TextureLoader()
  const picture = async (name: string) => {
    const t = await loader.loadAsync(`/dream/${name}.webp`)
    t.colorSpace = SRGBColorSpace
    t.anisotropy = 8
    return t
  }
  const [king, queen, ace, back, pieces, dragonPoints] = await Promise.all([
    picture('card-king'),
    picture('card-queen'),
    picture('card-ace'),
    picture('card-back'),
    paintPieces(options.pieces),
    fetch('/dream/dragon.bin').then((r) => {
      if (!r.ok) throw new Error('dragon.bin did not load')
      return r.arrayBuffer()
    }),
  ])

  // Throws when the browser has no WebGL: Walk.tsx then keeps the pictures.
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
  renderer.toneMapping = ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.15

  const scene = new Scene()
  const camera = new PerspectiveCamera(fov, 1, 0.04, 160)
  const box = () => ({ w: Math.max(1, canvas.clientWidth), h: Math.max(1, canvas.clientHeight) })
  const narrow = box().w / box().h < 0.9
  const big = !narrow && box().w > 900

  // --- light and air ------------------------------------------------------
  const soft = new HemisphereLight('#ffffff', '#000000', 1)
  const key = new DirectionalLight('#ffffff', 1)
  const lights: Frame['lights'] = [new PointLight(), new PointLight(), new PointLight()]
  for (const l of lights) l.decay = 1.7
  scene.add(soft, key, ...lights)
  const fog = new FogExp2('#000000', 0.02)
  scene.fog = fog

  const skyUniforms = { uTop: { value: new Color() }, uBottom: { value: new Color() }, uStars: { value: 0 }, uTime: { value: 0 } }
  const sky = new Mesh(
    new SphereGeometry(140, 32, 20),
    new ShaderMaterial({
      uniforms: skyUniforms,
      side: BackSide,
      depthWrite: false,
      vertexShader: `varying vec3 vWay; void main() { vWay = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uTop, uBottom; uniform float uStars, uTime; varying vec3 vWay;
        ${noiseGLSL}
        void main() {
          vec3 w = normalize(vWay);
          vec3 c = mix(uBottom, uTop, smoothstep(-0.02, 0.55, w.y));
          vec2 p = vec2(atan(w.x, -w.z) * 26.0, w.y * 34.0);
          vec2 id = floor(p); float r = hash(id);
          vec2 at = vec2(hash(id + 2.0), hash(id + 5.0)) * 0.7 + 0.15;
          float star = smoothstep(0.075, 0.0, length(fract(p) - at)) * step(0.80, r);
          star *= 0.55 + 0.45 * sin(uTime * (0.6 + r) + r * 60.0);
          c += vec3(0.85, 0.90, 1.0) * star * uStars * smoothstep(0.02, 0.3, w.y);
          gl_FragColor = vec4(c, 1.0);
          ${endGLSL}
        }`,
    }),
  )
  sky.renderOrder = -10
  scene.add(sky)

  // Tiny lights in the air around the visitor. They wrap around the camera,
  // so a few hundred are enough for the whole walk.
  const dustCount = narrow ? 240 : 420
  const rand = seeded(3)
  const dustAt = new Float32Array(dustCount * 3).map(() => rand() * 12)
  const dustShape = new BufferGeometry()
  dustShape.setAttribute('position', new BufferAttribute(dustAt, 3))
  const dustUniforms = { uTime: { value: 0 }, uAt: { value: new Vector3() }, uColour: { value: new Color() }, uPixels: { value: 1 } }
  const dust = new Points(
    dustShape,
    new ShaderMaterial({
      uniforms: dustUniforms,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      vertexShader: /* glsl */ `
        uniform float uTime, uPixels; uniform vec3 uAt; varying float vA;
        ${noiseGLSL}
        void main() {
          vec3 drift = vec3(sin(uTime * 0.21 + position.y), uTime * 0.13, cos(uTime * 0.17 + position.x));
          vec3 p = mod(position + drift - uAt, 12.0) - 6.0 + uAt;
          vec4 v = viewMatrix * vec4(p, 1.0);
          float s = hash(position.xy);
          vA = smoothstep(6.0, 3.0, length(p - uAt)) * smoothstep(0.5, 1.6, -v.z) * (0.6 + 0.9 * s) * (0.6 + 0.4 * sin(uTime * (0.8 + s * 2.0) + s * 30.0));
          gl_PointSize = clamp(uPixels * (0.014 + 0.05 * s * s) / -v.z, 1.0, 16.0);
          gl_Position = projectionMatrix * v;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColour; varying float vA;
        void main() {
          float a = smoothstep(0.5, 0.0, length(gl_PointCoord - 0.5));
          gl_FragColor = vec4(uColour, a * a * vA);
          ${endGLSL}
        }`,
    }),
  )
  dust.frustumCulled = false
  scene.add(dust)

  // --- the worlds and the cards between them --------------------------------
  // The giant cards are the first products; with fewer than three products
  // the faces of our own deck fill in.
  const face = (i: number, own: Texture) => pieces[i]?.art ?? own
  const clay = await terracotta(big)
  const room = present(start.present, back, narrow)
  const last = dream(start.dream, clay, back, dragonPoints, night, narrow)
  const worlds: Scenery[] = [historical(clay, narrow), room, tech(start.tech, narrow), last]
  for (const w of worlds) scene.add(w.group)

  const gates: { card: Card; height: number }[] = [
    { card: makeCard(3.3, king, back), height: 3.3 },
    { card: makeCard(5, face(0, queen), back), height: 5 },
    { card: makeCard(0.95, face(1, ace), back), height: 0.95 },
    { card: makeCard(5, face(2, back), back), height: 5 },
  ]
  // Product photos are taken at night: more light on them than on white paper
  for (let i = 0; i < 3; i++) if (pieces[i]) gates[i + 1].card.material.uniforms.uBright.value = photoLight
  gates[0].card.position.set(0, 1.75, start.historical)
  gates[1].card.position.set(0, 2.62, start.present)
  gates[2].card.position.set(narrow ? 0.35 : 0.62, 1.78, start.tech)
  gates[3].card.position.set(0, 2.75, start.dream)
  for (const g of gates) scene.add(g.card)
  const circle = circleOf(pieces, back, start.dream, narrow)
  scene.add(circle.group)

  // The hidden embers
  const embers = worlds.map((w, i) => {
    const size = [0.5, 0.2, 0.55, 0.6][i]
    const g = { halo: glow('#ff7a1f', size, 1.2), heart: glow('#ffe3b0', size * 0.32, 1.8), size, pop: 0 }
    g.halo.position.copy(w.ember.at)
    g.heart.position.copy(w.ember.at)
    w.group.updateMatrixWorld()
    scene.add(g.halo, g.heart)
    return g
  })
  // Light behind the first card, so it stands out of the dark
  const behind = glow('#ff6a1a', 1, 0.34)
  behind.scale.set(8, 9, 1)
  behind.position.set(0, 1.7, -1.6)
  scene.add(behind)
  let found: Suit[] = []

  // --- the camera path --------------------------------------------------------
  let shots: Shot[] = []
  function planShots(aspect: number) {
    // From this far away a card just fills the screen.
    const cover = (h: number) => Math.min(h / 2, (h * cardShape) / 2 / aspect) / halfTan * 0.93
    const cross = (i: number): Shot[] => {
      const { card, height } = gates[i]
      const c = card.position
      const near = c.z + cover(height)
      const at: [number, number, number] = [c.x, c.y, near]
      const look: [number, number, number] = [c.x, c.y, c.z - 10]
      return [
        { place: i + 0.4, at, look, aside: 0 },
        // wait close to the card while it burns, then step through
        { place: i + 0.47, at: [c.x, c.y, c.z + cover(height) * 0.62], look, aside: 0 },
        { place: i + 0.51, at: [c.x, c.y, c.z - height * 0.05], look, aside: 0 },
      ]
    }
    const z = start
    const far = narrow ? 1 : 0
    shots = [
      { place: 0, at: [0, 1.75, narrow ? 7.4 : 6.1], look: [0, 1.75, 0], aside: 1 },
      { place: 0.16, at: [0, 1.75, narrow ? 6.6 : 5.4], look: [0, 1.75, 0], aside: 0.9 },
      ...cross(0),
      { place: 0.82, at: [-0.2, 1.95, -7.6], look: [narrow ? 0.3 : 0.9, 2.3, -20], aside: 0.7 },
      { place: 1.14, at: [narrow ? 0.1 : 0.5, 2.0, -10.6], look: [narrow ? 0.5 : 1.4, 2.4, -24], aside: 0.7 },
      ...cross(1),
      { place: 1.84, at: [narrow ? 0.05 : 0.5, 1.95, z.present - 5.3 + far * 0.3], look: [narrow ? 0 : 0.05, 1.5, z.present - 11], aside: 0.75 },
      { place: 2.14, at: [narrow ? 0 : 0.2, 1.85, z.present - 6.6 + far * 0.6], look: [narrow ? 0 : 0.05, 1.5, z.present - 11], aside: 0.75 },
      ...cross(2),
      { place: 2.82, at: [0, 2.4, z.tech - 7], look: [0.2, 3.0, z.tech - 20], aside: 0.6 },
      { place: 3.14, at: [0.2, 2.6, z.tech - 11], look: [0.1, 3.0, z.tech - 26], aside: 0.6 },
      ...cross(3),
      { place: 3.86, at: [0, 2.9, z.dream - 2.6], look: [0, 3.2, z.dream - 15.5], aside: 0.75 },
      { place: 4.12, at: [0, 3.1, z.dream - 4], look: [0, 3.3, z.dream - 15.5], aside: 0.75 },
    ]
  }

  // The camera never quite stands still: a slow drift from side to side with a
  // push toward the world, like a slow-motion shot in a film. 0 = off (videos).
  let drift = 1
  let hurry = 0 // how fast the visitor travels: the view tips over a little
  const from = new Vector3()
  const lookAt = new Vector3()
  function moveCamera(place: number, w: number, h: number, swayX: number, swayY: number) {
    let i = 0
    while (i < shots.length - 2 && place > shots[i + 1].place) i++
    const a = shots[i]
    const b = shots[i + 1]
    const raw = clamp01((place - a.place) / (b.place - a.place))
    // Soft start and end between slow stops; steady while passing a card
    const passing = b.place - a.place < 0.11
    const t = passing ? raw : mix(raw, raw * raw * (3 - 2 * raw), 0.75)
    from.set(mix(a.at[0], b.at[0], t), mix(a.at[1], b.at[1], t), mix(a.at[2], b.at[2], t))
    lookAt.set(mix(a.look[0], b.look[0], t), mix(a.look[1], b.look[1], t), mix(a.look[2], b.look[2], t))
    const aside = mix(a.aside, b.aside, t)
    // The view leans a little with the pointer, never while passing a card
    from.x += swayX * 0.28 * aside
    from.y += swayY * 0.14 * aside
    from.x += Math.sin(time * 0.24) * 0.42 * aside * drift
    from.y += Math.sin(time * 0.17 + 1) * 0.13 * aside * drift
    from.z -= (0.5 - 0.5 * Math.cos(time * 0.2)) * 0.6 * aside * drift
    camera.position.copy(from)
    camera.lookAt(lookAt)
    camera.rotateZ((Math.sin(time * 0.19) * 0.012 * drift - hurry * 0.05) * aside)
    // Make room for the words: the scene moves right on wide screens, up on phones
    camera.setViewOffset(w, h, narrow ? 0 : -w * 0.17 * aside, narrow ? h * 0.13 * aside : 0, w, h)
    camera.updateMatrixWorld()
  }

  // --- drawing ---------------------------------------------------------------
  let w = 1
  let h = 1
  let watch = newWatch()
  function resize() {
    const now = box()
    w = now.w
    h = now.h
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, sharpness[watch.step]))
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    planShots(w / h)
  }
  resize()

  let target = 0
  let place = 0
  let time = 0
  let shownWorld = -2
  const pointer = { x: 0, y: 0 }
  const pointerGoal = { x: 0, y: 0 }
  let pointedAtTime = -100 // when the visitor last moved the pointer
  let holding = false

  function breathe(air: Air) {
    skyUniforms.uTop.value.set(air.top)
    skyUniforms.uBottom.value.set(air.bottom)
    skyUniforms.uStars.value = air.stars
    fog.color.set(air.fog)
    fog.density = air.fogDensity
    soft.color.set(air.sky)
    soft.groundColor.set(air.ground)
    soft.intensity = air.soft * 2
    key.color.set(air.key)
    key.intensity = air.keyPower
    dustUniforms.uColour.value.set(air.dust)
  }

  const flat = new Vector3()
  const spotOf = (at: Vector3, shown: number): Spot => {
    flat.copy(at).project(camera)
    const inView = flat.z < 1 && Math.abs(flat.x) < 1 && Math.abs(flat.y) < 1
    return { x: ((flat.x + 1) / 2) * w, y: ((1 - flat.y) / 2) * h, here: inView, shown: inView ? shown : 0 }
  }
  const nowhere: Spot = { x: 0, y: 0, here: false, shown: 0 }

  function draw(dt: number) {
    time += dt
    pointer.x = ease(pointer.x, pointerGoal.x, 6, dt)
    pointer.y = ease(pointer.y, pointerGoal.y, 6, dt)
    moveCamera(place, w, h, pointer.x, pointer.y)

    // Which world is behind the last burning card (-1 = only the gate)
    const world = Math.min(3, Math.floor(place - 0.4 + 1e-6))
    if (world !== shownWorld) {
      shownWorld = world
      worlds.forEach((s, i) => (s.group.visible = i === world))
      breathe(world < 0 ? gateAir : worlds[world].air)
      for (const l of lights) l.intensity = 0
      key.position.set(...(world < 0 ? gateAir : worlds[world].air).keyFrom)
    }
    const centre = world < 0 ? 0 : camera.position.z
    key.target.position.set(0, 0, centre)
    key.target.updateMatrixWorld()
    key.position.z = (world < 0 ? gateAir : worlds[world].air).keyFrom[2] + centre
    sky.position.copy(camera.position)
    skyUniforms.uTime.value = time
    dustUniforms.uTime.value = time
    dustUniforms.uAt.value.copy(camera.position)
    const pixels = (h * renderer.getPixelRatio()) / (2 * halfTan)
    dustUniforms.uPixels.value = pixels

    gates.forEach(({ card }, i) => {
      const u = card.material.uniforms
      const burn = clamp01((place - i - 0.4) / 0.09)
      card.visible = burn < 1 && place > i - 0.6
      u.uBurn.value = burn * 0.64 // more than this is outside the screen
      u.uTime.value = time
    })
    // The first card turns toward the pointer, then turns over: dragon -> king
    const turned = smooth(0.05, 0.3, place)
    const free = 1 - smooth(0.28, 0.38, place)
    const first = gates[0].card
    first.rotation.y = Math.PI * (1 - turned) + (pointer.x * 0.42 + Math.sin(time * 0.42) * 0.38) * free
    first.rotation.x = -pointer.y * 0.24 * free
    first.position.y = 1.75 + Math.sin(time * 0.6) * 0.09 * free
    // The other cards look back at the visitor a little, until close
    for (let i = 1; i < 4; i++) {
      const wait = 1 - smooth(i + 0.22, i + 0.36, place)
      gates[i].card.rotation.y = (pointer.x * 0.16 + Math.sin(time * 0.45 + i) * 0.2) * wait
      gates[i].card.rotation.z = Math.sin(time * 0.33 + i) * 0.035 * wait
      gates[i].card.rotation.x = i === 2 ? -0.1 * wait : 0
    }

    behind.visible = world < 0
    behind.material.opacity = (0.85 + 0.15 * Math.sin(time * 0.8)) * (1 - smooth(0.25, 0.4, place))

    const frame: Frame = { time, dt, place, pointer, camera, lights, pixels }
    if (world >= 0) worlds[world].update(frame)
    circle.group.visible = world === 3
    if (world === 3) circle.update(time, dt, pointer, camera)

    embers.forEach((e, i) => {
      const has = found.includes(suits[i])
      const show = i === world && place < i + 1.36 ? worlds[i].ember.shown : 0
      e.pop = has ? Math.min(1, e.pop + dt * 1.6) : 0
      const beat = 0.85 + 0.15 * Math.sin(time * 3 + i)
      const power = has ? (1 - e.pop) * 1.6 : show * beat
      e.halo.visible = e.heart.visible = power > 0.01
      e.halo.material.opacity = Math.min(1, power)
      e.heart.material.opacity = Math.min(1, power)
      e.halo.scale.setScalar(e.size * (1 + e.pop * 4))
    })

    renderer.render(scene, camera)
  }

  function report() {
    const spot = (i: number) => (i === shownWorld && !found.includes(suits[i]) ? spotOf(worlds[i].ember.at, worlds[i].ember.shown) : nowhere)
    options.onSpots({
      embers: { spades: spot(0), hearts: spot(1), diamonds: spot(2), clubs: spot(3) },
      lamp: shownWorld === 1 && place < 2.3 ? spotOf(room.lampAt, 1) : nowhere,
    })
  }

  let lastTick = 0
  let running = false
  let over = false
  function tick(now: number) {
    const ms = lastTick === 0 ? 16 : now - lastTick
    lastTick = now
    const dt = Math.min(0.05, ms / 1000)
    // The camera glides after the scroll; a big jump (a link) goes at once
    const before = place
    place = Math.abs(target - place) > 1.6 ? target : ease(place, target, 7, dt)
    if (dt > 0) hurry = ease(hurry, Math.max(-1, Math.min(1, (place - before) / dt)), 3, dt)
    // Nobody points (a phone in the hand): the flame and the drone wander
    if (!holding && time - pointedAtTime > 3.5) {
      pointerGoal.x = Math.sin(time * 0.31) * 0.8
      pointerGoal.y = Math.sin(time * 0.23 + 1) * 0.45
    }
    draw(dt)
    report()
    const next = watchFrame(watch, ms)
    watch = next.watch
    if (next.action === 'lower') resize()
    if (next.action === 'stop') {
      self.run(false)
      options.onStop()
    }
  }

  function onLost(e: Event) {
    e.preventDefault()
    self.run(false)
    options.onStop()
  }
  canvas.addEventListener('webglcontextlost', onLost)

  const self: Night = {
    setPlace(p) {
      target = Math.min(4.12, Math.max(0, p))
    },
    setPointer(x, y, hold = false) {
      holding = hold
      pointedAtTime = time
      pointerGoal.x = x
      pointerGoal.y = y
    },
    setLamp: (on) => room.setLamp(on),
    setFound(f) {
      found = f
    },
    wake: (atOnce) => last.wake(time, atOnce),
    pieceAt: (x, y) => (shownWorld === 3 ? circle.under(x, y, camera) : undefined),
    resize,
    run(on) {
      if (over || on === running) return
      running = on
      lastTick = 0
      renderer.setAnimationLoop(on ? tick : null)
    },
    // (used by the picture script, see dream/README.md)
    still(p, t) {
      place = target = p
      time = 0
      // let everything that glides arrive
      for (let i = 0; i < 40; i++) draw0(t / 40)
      draw(0.016)
      report()
    },
    film() {
      return (dt, x, y) => {
        drift = 0
        pointerGoal.x = pointer.x = x
        pointerGoal.y = pointer.y = y
        draw(dt)
      }
    },
    dispose() {
      self.run(false)
      over = true
      canvas.removeEventListener('webglcontextlost', onLost)
      freeAll(scene)
      for (const t of [king, queen, ace, back, ...pieces.map((p) => p.art)]) t.dispose()
      forgetGlow()
      renderer.dispose()
      renderer.forceContextLoss()
    },
  }

  // The same as draw(), without painting (for still pictures).
  function draw0(dt: number) {
    const render = renderer.render
    renderer.render = () => undefined
    draw(dt)
    renderer.render = render
  }

  // Prepare every world now, behind the picture, so nothing stutters later.
  for (const s of worlds) s.group.visible = true
  circle.group.visible = true
  await renderer.compileAsync(scene, camera)
  draw(0)
  options.onReady()
  return self
}

function freeAll(scene: Scene) {
  scene.traverse((o) => {
    const { geometry, material } = o as Partial<Mesh>
    geometry?.dispose()
    if (o instanceof InstancedMesh) o.dispose()
    for (const m of [material ?? []].flat() as Material[]) {
      for (const value of Object.values(m)) if (value instanceof Texture) value.dispose()
      m.dispose()
    }
  })
}
