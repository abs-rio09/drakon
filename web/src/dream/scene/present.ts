import {
  BoxGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  RingGeometry,
  ShaderMaterial,
  SphereGeometry,
  TorusGeometry,
  Vector3,
  type Texture,
} from 'three'
import { canvasTexture, ease, endGLSL, glow, noiseGLSL, seeded, type Frame, type Scenery } from './kit.ts'

// World 2, hearts: a quiet room at midnight. Someone is still working. Rain
// runs down the window; the lamp can be turned on and off.

// The window: city lights out of focus, and drops running down the glass.
function rainyGlass(width: number, height: number) {
  const uniforms = { uTime: { value: 0 }, uShape: { value: width / height } }
  const material = new ShaderMaterial({
    uniforms,
    vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uTime, uShape; varying vec2 vUv;
      ${noiseGLSL}
      // soft round city lights
      vec3 city(vec2 p) {
        vec3 c = mix(vec3(0.030, 0.045, 0.085), vec3(0.010, 0.016, 0.036), p.y);
        for (int layer = 0; layer < 2; layer++) {
          float s = layer == 0 ? 5.0 : 9.0;
          vec2 q = p * vec2(uShape, 1.0) * s;
          vec2 id = floor(q);
          for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
            vec2 cell = id + vec2(i, j);
            float r = hash(cell + float(layer) * 7.0);
            float low = 1.0 - smoothstep(0.15, 0.75, cell.y / s);
            if (r > 0.34) continue;
            vec2 at = cell + vec2(hash(cell + 1.3), hash(cell + 4.7));
            float d = length(q - at);
            float size = 0.28 + 0.4 * hash(cell + 9.1);
            float disc = smoothstep(size, size * 0.82, d) * (0.65 + 0.35 * smoothstep(0.0, size, d));
            vec3 tone = r < 0.20 ? vec3(1.0, 0.50, 0.17) : r < 0.33 ? vec3(1.0, 0.80, 0.52) : vec3(0.35, 0.60, 0.95);
            c += tone * disc * low * (layer == 0 ? 0.30 : 0.20);
          }
        }
        return c;
      }
      // running drops: xy = how the drop bends the view, z = how clear it is
      vec3 drops(vec2 p, float t, float s) {
        vec2 q = p * vec2(uShape, 1.0) * vec2(s, s * 0.33);
        float col = floor(q.x);
        q.y += t * (0.10 + 0.22 * hash(vec2(col, 3.0))) + hash(vec2(col, 8.0)) * 10.0;
        vec2 id = floor(q); vec2 f = fract(q) - 0.5;
        float r = hash(id + 0.5);
        if (r < 0.45) return vec3(0.0);
        float x = (hash(id + 2.2) - 0.5) * 0.5 + 0.07 * sin(q.y * 9.0 + r * 20.0);
        float y = 0.28 * sin(t * (0.5 + r) + r * 40.0);
        vec2 d = (f - vec2(x, -y)) * vec2(1.0, 3.0);
        float drop = smoothstep(0.20, 0.06, length(d));
        float trail = smoothstep(0.07, 0.0, abs(f.x - x)) * smoothstep(-0.02, 0.1, f.y + y) * smoothstep(0.5, 0.1, f.y);
        return vec3(d * drop, max(drop, trail * 0.45));
      }
      void main() {
        vec3 a = drops(vUv, uTime, 9.0) + drops(vUv + 0.37, uTime * 1.2, 16.0) * 0.7;
        vec2 beads = vUv * vec2(uShape, 1.0) * 46.0;
        vec2 bid = floor(beads);
        float bead = step(0.72, hash(bid)) * smoothstep(0.30, 0.10, length(fract(beads) - 0.5 + (hash(bid + 3.0) - 0.5) * 0.4));
        vec2 bend = a.xy * -0.55 + (fract(beads) - 0.5) * bead * -0.35;
        vec3 c = city(vUv + bend);
        c *= 0.80 + 0.5 * a.z + 0.35 * bead;
        c += vec3(0.10, 0.13, 0.19) * (a.z * 0.25 + bead * 0.12);
        gl_FragColor = vec4(c, 1.0);
        ${endGLSL}
      }`,
  })
  return { mesh: new Mesh(new PlaneGeometry(width, height), material), uniforms }
}

// Steam over the tea: a thin veil that rises and turns.
function steam() {
  const uniforms = { uTime: { value: 0 }, uLit: { value: 1 } }
  const mesh = new Mesh(
    new PlaneGeometry(0.34, 0.75),
    new ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform float uTime, uLit; varying vec2 vUv;
        ${noiseGLSL}
        void main() {
          float sway = (noise(vec2(vUv.y * 2.0 - uTime * 0.35, 1.0)) - 0.5) * 0.7 * vUv.y;
          float x = (vUv.x - 0.5 + sway) * 2.0;
          float wisp = fbm(vec2(x * 2.4 + 3.0, vUv.y * 3.0 - uTime * 0.55));
          float a = smoothstep(0.42, 0.75, wisp) * smoothstep(0.75, 0.0, abs(x)) * smoothstep(0.0, 0.12, vUv.y) * smoothstep(1.0, 0.35, vUv.y);
          gl_FragColor = vec4(mix(vec3(0.25, 0.33, 0.5), vec3(1.0, 0.82, 0.62), uLit), a * 0.42);
          ${endGLSL}
        }`,
    }),
  )
  return { mesh, uniforms }
}

export type Room = Scenery & { setLamp(on: boolean): void; lampAt: Vector3 }

export function present(z0: number, cardBack: Texture, narrow: boolean): Room {
  const group = new Group()
  group.position.z = z0
  const wide = narrow ? 5.4 : 7.6
  const wallZ = -12

  const plaster = new MeshStandardMaterial({ color: '#4a4f63', roughness: 0.95 })
  const wood = new MeshStandardMaterial({
    map: canvasTexture(512, 512, (g) => {
      const rand = seeded(21)
      g.fillStyle = '#7a4e32'
      g.fillRect(0, 0, 512, 512)
      for (let i = 0; i < 900; i++) {
        g.fillStyle = `rgba(${rand() > 0.5 ? '40,20,10' : '190,130,85'},${rand() * 0.12})`
        g.fillRect(0, rand() * 512, 512, 1 + rand() * 3)
      }
      g.fillStyle = 'rgba(15,8,4,.8)'
      for (let y = 0; y < 512; y += 102.4) g.fillRect(0, y, 512, 2.5)
    }),
    roughness: 0.55,
  })
  const dark = new MeshStandardMaterial({ color: '#191a20', roughness: 0.45, metalness: 0.5 })
  const frame = new MeshStandardMaterial({ color: '#2b1d16', roughness: 0.6 })

  const box = (w: number, h: number, d: number, m: MeshStandardMaterial, x: number, y: number, z: number, turn = 0) => {
    const b = new Mesh(new BoxGeometry(w, h, d), m)
    b.position.set(x, y, z)
    b.rotation.y = turn
    group.add(b)
    return b
  }

  // the room
  const floor = new Mesh(new PlaneGeometry(wide, 13).rotateX(-Math.PI / 2), wood)
  floor.position.set(0, 0, -6)
  group.add(floor)
  box(0.2, 4.6, 13, plaster, -wide / 2, 2.3, -6)
  box(0.2, 4.6, 13, plaster, wide / 2, 2.3, -6)
  box(wide, 0.2, 13, plaster, 0, 4.5, -6)
  const winW = narrow ? 3.4 : 4.6
  const winH = 2.35
  const winY = 2.42
  // the wall around the window
  box(wide, winY - winH / 2, 0.24, plaster, 0, (winY - winH / 2) / 2, wallZ)
  box(wide, 4.6 - winY - winH / 2, 0.24, plaster, 0, (4.6 + winY + winH / 2) / 2, wallZ)
  for (const s of [-1, 1]) box((wide - winW) / 2, winH, 0.24, plaster, (s * (wide + winW)) / 4, winY, wallZ)
  const glass = rainyGlass(winW, winH)
  glass.mesh.position.set(0, winY, wallZ - 0.05)
  group.add(glass.mesh)
  for (const x of [-winW / 2, -winW / 6, winW / 6, winW / 2]) box(0.07, winH + 0.1, 0.12, frame, x, winY, wallZ + 0.1)
  for (const y of [-winH / 2, 0.42, winH / 2]) box(winW + 0.1, 0.07, 0.12, frame, 0, winY + y, wallZ + 0.1)
  box(winW + 0.4, 0.07, 0.42, frame, 0, winY - winH / 2 - 0.04, wallZ + 0.24) // the sill

  // curtains: folded cloth
  const cloth = new MeshStandardMaterial({ color: '#74443a', roughness: 1, side: DoubleSide })
  for (const s of [-1, 1]) {
    const fold = new PlaneGeometry(0.95, 3.7, 40, 1)
    const at = fold.getAttribute('position')
    for (let i = 0; i < at.count; i++) at.setZ(i, Math.sin(at.getX(i) * 34) * 0.07)
    fold.computeVertexNormals()
    const curtain = new Mesh(fold, cloth)
    curtain.position.set(s * (winW / 2 + 0.22), 2.25, wallZ + 0.36)
    group.add(curtain)
  }

  // the desk
  const top = 1.0
  box(narrow ? 3.2 : 4.0, 0.08, 1.25, wood, 0, top, -10.85)
  for (const s of [-1, 1]) box(0.09, top, 1.1, frame, s * (narrow ? 1.5 : 1.88), top / 2, -10.85)

  // the lamp: foot, arm, shade
  const lampX = narrow ? -0.98 : -1.38
  const brass = new MeshStandardMaterial({ color: '#b98a4a', roughness: 0.35, metalness: 0.8 })
  const part = (g: CylinderGeometry | ConeGeometry, x: number, y: number, z: number, lean = 0) => {
    const m = new Mesh(g, brass)
    m.position.set(x, y, z)
    m.rotation.z = lean
    group.add(m)
    return m
  }
  part(new CylinderGeometry(0.17, 0.2, 0.05, 24), lampX, top + 0.065, -11)
  part(new CylinderGeometry(0.016, 0.016, 0.78, 8), lampX + 0.06, top + 0.44, -11, -0.16)
  const shadeOut = new MeshStandardMaterial({ color: '#c8793c', roughness: 0.7, side: DoubleSide, emissive: '#ff8c3a', emissiveIntensity: 0.9 })
  const shade = new Mesh(new CylinderGeometry(0.15, 0.31, 0.3, 28, 1, true), shadeOut)
  shade.position.set(lampX + 0.13, top + 0.86, -11)
  group.add(shade)
  const bulb = new Mesh(new SphereGeometry(0.06, 12, 8), new MeshBasicMaterial({ color: '#ffe3b5' }))
  bulb.position.set(lampX + 0.13, top + 0.8, -11)
  group.add(bulb)
  const halo = glow('#ffa650', 2.6, 0.55)
  halo.position.copy(bulb.position)
  group.add(halo)

  // the laptop, with work on the screen
  const code = canvasTexture(512, 320, (g) => {
    const rand = seeded(33)
    g.fillStyle = '#0d1424'
    g.fillRect(0, 0, 512, 320)
    const inks = ['#6f8fc4', '#f19340', '#b3b8c4', '#4f6a99']
    for (let y = 22; y < 300; y += 17) {
      let x = 26 + Math.floor(rand() * 4) * 18
      while (x < 420 && rand() > 0.14) {
        const w = 14 + rand() * 62
        g.fillStyle = inks[Math.floor(rand() * inks.length)]
        g.globalAlpha = 0.85
        g.fillRect(x, y, w, 6)
        x += w + 9
      }
    }
  })
  const laptop = new Group()
  const base = new Mesh(new BoxGeometry(0.86, 0.03, 0.58), dark)
  const lid = new Mesh(new BoxGeometry(0.86, 0.56, 0.02), dark)
  lid.position.set(0, 0.28, -0.36)
  lid.rotation.x = -0.24
  const screen = new Mesh(new PlaneGeometry(0.8, 0.5), new MeshBasicMaterial({ map: code }))
  screen.position.set(0, 0.283, -0.347)
  screen.rotation.x = -0.24
  laptop.add(base, lid, screen)
  laptop.position.set(narrow ? -0.42 : -0.5, top + 0.06, -10.72)
  laptop.rotation.y = 0.22
  group.add(laptop)

  // the tea
  const clay = new MeshStandardMaterial({ color: '#d9d2c5', roughness: 0.35 })
  const cup = new Group()
  const cupBody = new Mesh(new CylinderGeometry(0.115, 0.08, 0.17, 28, 1, true), new MeshStandardMaterial({ color: '#d9d2c5', roughness: 0.35, side: DoubleSide }))
  cupBody.position.y = 0.1
  const tea = new Mesh(new CylinderGeometry(0.104, 0.104, 0.005, 24), new MeshStandardMaterial({ color: '#7a3510', roughness: 0.12 }))
  tea.position.y = 0.155
  const handle = new Mesh(new TorusGeometry(0.05, 0.013, 8, 20), clay)
  handle.position.set(0.125, 0.1, 0)
  const saucer = new Mesh(new CylinderGeometry(0.19, 0.14, 0.02, 28), clay)
  saucer.position.y = 0.01
  cup.add(cupBody, tea, handle, saucer)
  cup.position.set(narrow ? 0.84 : 1.16, top + 0.05, -10.55)
  cup.scale.setScalar(1.15)
  group.add(cup)
  const vapour = steam()
  vapour.mesh.position.copy(cup.position).add(new Vector3(0, 0.52, 0))
  group.add(vapour.mesh)

  // the deck itself, lying next to the laptop
  const paperSide = new MeshStandardMaterial({ color: '#15100d', roughness: 0.8 })
  const art = new MeshStandardMaterial({ map: cardBack, roughness: 0.6 })
  const deck = new Mesh(new BoxGeometry(0.3, 0.09, 0.42), [paperSide, paperSide, art, paperSide, paperSide, paperSide])
  deck.position.set(narrow ? 0.38 : 0.36, top + 0.085, -10.5)
  deck.rotation.y = -0.35
  group.add(deck)

  // shelves with books on the left wall
  const rand = seeded(12)
  const books = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial({ roughness: 0.85 }), 84)
  const covers = ['#5a2a22', '#27364f', '#6b4a2a', '#2f4a42', '#7a6a55', '#3a2a40', '#8a4a24']
  const m = new Matrix4()
  let n = 0
  for (let row = 0; row < 3; row++) {
    const y = 1.5 + row * 0.72
    for (const s of [-1, 1]) box(0.3, 0.05, 3.3, frame, s * (wide / 2 - 0.24), y - 0.03, -8.9)
    for (const s of [-1, 1]) {
      let z = -10.4
      while (z < -7.5 && n < 84) {
        const w = 0.05 + rand() * 0.07
        const h = 0.36 + rand() * 0.2
        if (rand() > 0.12) {
          m.makeScale(0.22, h, w).setPosition(s * (wide / 2 - 0.24), y + h / 2, z)
          books.setMatrixAt(n, m)
          books.setColorAt(n, new Color(covers[Math.floor(rand() * covers.length)]))
          n++
        }
        z += w + 0.008 + (rand() > 0.9 ? 0.18 : 0)
      }
    }
  }
  books.count = n
  group.add(books)

  // a round rug
  const rug = new Mesh(new RingGeometry(0, 1.7, 48).rotateX(-Math.PI / 2), new MeshStandardMaterial({ color: '#5b2f2a', roughness: 1 }))
  rug.position.set(0, 0.012, -7.2)
  group.add(rug)
  const rugEdge = new Mesh(new RingGeometry(1.45, 1.52, 48).rotateX(-Math.PI / 2), new MeshStandardMaterial({ color: '#c99a66', roughness: 1 }))
  rugEdge.position.set(0, 0.016, -7.2)
  group.add(rugEdge)

  const lampAt = new Vector3(lampX + 0.13, top + 0.86, -11 + z0)
  const emberAt = cup.position.clone().add(new Vector3(0, 0.2, 0)).setZ(cup.position.z + z0)
  const ember = { at: emberAt, shown: 0 }
  let on = 1
  let lit = 1

  return {
    group,
    ember,
    lampAt,
    setLamp(next) {
      on = next ? 1 : 0
    },
    air: {
      top: '#05070d',
      bottom: '#05070d',
      fog: '#0a0d16',
      fogDensity: 0.012,
      sky: '#5d78b8',
      ground: '#2a1a12',
      soft: 0.34,
      key: '#7f9fe0',
      keyPower: 0.3,
      keyFrom: [1, 4, -10],
      stars: 0,
      dust: '#ffd2a0',
    },
    update({ time, dt, lights }: Frame) {
      lit = ease(lit, on, 9, dt)
      lights[0].color.set('#ffb477')
      lights[0].position.set(lampAt.x, lampAt.y - 0.08, lampAt.z + 0.05)
      lights[0].intensity = 11 * lit
      lights[0].distance = 11
      // the cold light that comes in through the window
      lights[1].color.set('#7ea4ee')
      lights[1].position.set(0, 2.7, wallZ + z0 + 0.9)
      lights[1].intensity = 5
      lights[1].distance = 9
      // the laptop on the desk
      lights[2].color.set('#8fb4ff')
      lights[2].position.set(laptop.position.x + 0.1, top + 0.42, -10.35 + z0)
      lights[2].intensity = 1.1
      lights[2].distance = 3
      shadeOut.emissiveIntensity = 0.95 * lit
      bulb.visible = lit > 0.05
      halo.material.opacity = lit
      glass.uniforms.uTime.value = time
      vapour.uniforms.uTime.value = time
      vapour.uniforms.uLit.value = lit
      ember.shown = 1 - lit
    },
  }
}
