import {
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  ExtrudeGeometry,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  Path,
  PlaneGeometry,
  ShaderMaterial,
  Shape,
  Vector3,
  type Texture,
} from 'three'
import { makeDragon } from './dragon.ts'
import { dreamItems, type DreamItem } from './dreamItems.ts'
import { hang, startOf } from './framePlan.ts'
import { makeBoat } from './historical.ts'
import { ease, endGLSL, glow, noiseGLSL, scaleUV, seeded, smooth, type Frame, type Scenery } from './kit.ts'
import { makeDrone } from './tech.ts'

// World 4, clubs: the dream, 4 am. Islands float over a sea of cloud, trees
// carry cards as leaves, and points of light gather into the dragon. One
// more thing is here every night, for 30 nights (dreamItems.ts).

function seaOfCloud() {
  const uniforms = { uTime: { value: 0 } }
  const mesh = new Mesh(
    new PlaneGeometry(120, 90, 1, 1).rotateX(-Math.PI / 2),
    new ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      vertexShader: `varying vec3 vWorld; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: /* glsl */ `
        uniform float uTime; varying vec3 vWorld;
        ${noiseGLSL}
        void main() {
          vec2 p = vWorld.xz * 0.16;
          float n = fbm(p + vec2(uTime * 0.02, uTime * 0.035) + fbm(p * 1.7 - uTime * 0.02));
          float d = length(cameraPosition - vWorld);
          vec3 low = vec3(0.018, 0.018, 0.060), high = vec3(0.17, 0.10, 0.20);
          vec3 c = mix(low, high, smoothstep(0.32, 0.78, n));
          c = mix(c, vec3(0.36, 0.15, 0.17), smoothstep(12.0, 46.0, d) * 0.6);
          float a = smoothstep(0.18, 0.6, n) * smoothstep(1.0, 7.0, d) * (1.0 - smoothstep(34.0, 52.0, d) * 0.4);
          gl_FragColor = vec4(c, a * 0.92);
          ${endGLSL}
        }`,
    }),
  )
  return { mesh, uniforms }
}

// A piece of ground torn out of the city floor: flat on top, broken below.
function islandShape(seed: number) {
  const g = new IcosahedronGeometry(1, 3)
  const at = g.getAttribute('position')
  const r = seeded(seed)
  const a = r() * 9
  const b = r() * 9
  for (let i = 0; i < at.count; i++) {
    const x = at.getX(i)
    const y = at.getY(i)
    const z = at.getZ(i)
    const rough = 1 + 0.16 * Math.sin(x * 5 + a) * Math.cos(z * 4 + b) + 0.08 * Math.sin(y * 11 + x * 7 + a)
    if (y > 0) at.setXYZ(i, x * rough, y * 0.1 + 0.02 * Math.sin(x * 6 + z * 5), z * rough)
    else at.setXYZ(i, x * rough * (1 + y * 0.35), y * 1.25 * rough, z * rough * (1 + y * 0.35))
  }
  g.computeVertexNormals()
  return g
}

export type Dream = Scenery & { wake(time: number, atOnce?: boolean): void }

export function dream(
  z0: number,
  clay: MeshStandardMaterial,
  cardBack: Texture,
  dragonPoints: ArrayBuffer,
  night: number,
  narrow: boolean,
): Dream {
  const group = new Group()
  group.position.z = z0
  const squeeze = narrow ? 0.55 : 1 // a phone sees less to the sides

  const cloud = seaOfCloud()
  cloud.mesh.position.set(0, -1.6, -34)
  group.add(cloud.mesh)

  const rock = new MeshStandardMaterial({ color: '#5a4c66', roughness: 0.95, flatShading: true })
  const grass = new MeshStandardMaterial({ color: '#4d5f63', roughness: 1 })
  const bark = new MeshStandardMaterial({ color: '#3a2830', roughness: 0.9 })
  const brass = new MeshStandardMaterial({ color: '#b98a4a', roughness: 0.4, metalness: 0.7 })
  const paperGlow = new MeshBasicMaterial({ color: '#ffb469' })
  const leafArt = new MeshStandardMaterial({
    map: cardBack,
    side: DoubleSide,
    roughness: 0.6,
    emissive: '#ff8a3c',
    emissiveMap: cardBack,
    emissiveIntensity: 0.55,
  })
  const leaf = new PlaneGeometry(0.135, 0.19)

  const floating: { thing: Object3D; y: number; phase: number; turn: number }[] = []
  const swaying: { leaves: InstancedMesh; base: Matrix4[]; phase: number }[] = []

  const makeTree = (seed: number) => {
    const tree = new Group()
    const r = seeded(seed)
    const tips: Vector3[] = []
    const branch = (from: Vector3, way: Vector3, length: number, thick: number, depth: number) => {
      const to = from.clone().addScaledVector(way, length)
      const wood = new Mesh(new CylinderGeometry(thick * 0.62, thick, length, 6), bark)
      wood.position.copy(from).lerp(to, 0.5)
      wood.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), way)
      tree.add(wood)
      if (depth === 0) {
        tips.push(to)
        return
      }
      const n = depth === 3 ? 4 : 3
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + r() * 1.4
        const next = way.clone().add(new Vector3(Math.cos(a) * 0.75, 0.15 + r() * 0.3, Math.sin(a) * 0.75)).normalize()
        branch(to, next, length * (0.62 + r() * 0.14), thick * 0.6, depth - 1)
      }
    }
    branch(new Vector3(0, -0.05, 0), new Vector3(0.08, 1, 0.03).normalize(), 0.62, 0.06, 2)
    const per = 11
    const leaves = new InstancedMesh(leaf, leafArt, tips.length * per)
    const base: Matrix4[] = []
    const e = new Object3D()
    tips.forEach((tip, t) => {
      for (let i = 0; i < per; i++) {
        e.position.set(tip.x + (r() - 0.5) * 0.55, tip.y + (r() - 0.4) * 0.45, tip.z + (r() - 0.5) * 0.55)
        e.rotation.set((r() - 0.5) * 1.5, r() * Math.PI * 2, (r() - 0.5) * 1.5)
        e.updateMatrix()
        base.push(e.matrix.clone())
        leaves.setMatrixAt(t * per + i, e.matrix)
      }
    })
    tree.add(leaves)
    swaying.push({ leaves, base, phase: r() * 6 })
    return tree
  }

  const makeArch = () => {
    const s = new Shape()
    s.moveTo(-1.9, 0)
    s.lineTo(-1.9, 2.7)
    s.quadraticCurveTo(0, 3.9, 1.9, 2.7)
    s.lineTo(1.9, 0)
    const door = new Path()
    door.moveTo(-0.9, 0)
    door.lineTo(-0.9, 1.4)
    door.quadraticCurveTo(-0.85, 2.1, 0, 2.6)
    door.quadraticCurveTo(0.85, 2.1, 0.9, 1.4)
    door.lineTo(0.9, 0)
    s.holes.push(door)
    const g = new ExtrudeGeometry(s, { depth: 0.6, bevelEnabled: false, curveSegments: 12 })
    return new Mesh(hang(scaleUV(g, 0.25, 0.5), startOf.arch), clay)
  }

  const makeLantern = () => {
    const lantern = new Group()
    const paper = new Mesh(new CylinderGeometry(0.13, 0.1, 0.28, 10), paperGlow)
    const cap = new Mesh(new ConeGeometry(0.16, 0.1, 10), bark)
    cap.position.y = 0.19
    const halo = glow('#ff9a4a', 1.3, 0.75)
    lantern.add(paper, cap, halo)
    return lantern
  }

  const makeDeskLamp = () => {
    const lamp = new Group()
    const foot = new Mesh(new CylinderGeometry(0.13, 0.15, 0.04, 18), brass)
    const arm = new Mesh(new CylinderGeometry(0.013, 0.013, 0.6, 8), brass)
    arm.position.y = 0.3
    const shade = new Mesh(
      new CylinderGeometry(0.12, 0.25, 0.24, 24, 1, true),
      new MeshStandardMaterial({ color: '#c8793c', side: DoubleSide, emissive: '#ff8c3a', emissiveIntensity: 1 }),
    )
    shade.position.y = 0.66
    const halo = glow('#ffa650', 1.6, 0.7)
    halo.position.y = 0.6
    lamp.add(foot, arm, shade, halo)
    return lamp
  }

  const build = (item: DreamItem, i: number): Object3D => {
    switch (item.kind) {
      case 'island': {
        const island = new Group()
        const ground = new Mesh(islandShape(100 + i * 13), rock)
        const top = new Mesh(new CylinderGeometry(0.86, 0.98, 0.05, 22), grass)
        top.position.y = 0.09
        island.add(ground, top)
        return island
      }
      case 'tree':
        return makeTree(200 + i * 7)
      case 'lantern':
        return makeLantern()
      case 'boat':
        return makeBoat().boat
      case 'drone':
        return makeDrone()
      case 'arch':
        return makeArch()
      case 'lamp':
        return makeDeskLamp()
    }
  }

  // Things that stand on an island move together with it.
  const islands: { x: number; z: number; phase: number }[] = []
  dreamItems.slice(0, night).forEach((item, i) => {
    const thing = build(item, i)
    thing.position.set(item.x * squeeze, item.y, item.z)
    thing.scale.setScalar(item.size)
    thing.rotation.y = item.turn ?? 0
    let phase = i * 1.7
    if (item.kind === 'island') islands.push({ x: item.x, z: item.z, phase })
    else if (item.kind === 'tree' || item.kind === 'arch' || item.kind === 'lamp') {
      const under = islands.find((s) => Math.abs(s.x - item.x) < 2 && Math.abs(s.z - item.z) < 2)
      if (under) phase = under.phase
      thing.position.y += 0.1
    }
    floating.push({ thing, y: thing.position.y, phase, turn: item.kind === 'drone' || item.kind === 'boat' ? 0.15 : 0 })
    group.add(thing)
  })

  const beast = makeDragon(dragonPoints, cardBack)
  const nest = new Group()
  nest.add(beast.dragon)
  nest.position.set(0, narrow ? 4.1 : 3.7, -15.5)
  nest.scale.setScalar(narrow ? 2.05 : 3)
  group.add(nest)

  // the sun is not up yet: only its light on the horizon
  const dawn = glow('#ff8a5a', 60, 0.28)
  dawn.position.set(6, -2, -75)
  dawn.scale.set(120, 34, 1)
  group.add(dawn)

  const first = dreamItems[0]
  const ember = { at: new Vector3(first.x * squeeze + 0.1, first.y - 1.62, first.z + 0.5 + z0), shown: 1 }

  const m = new Matrix4()
  const wind = new Matrix4()
  let gather = 0
  let swayTurn = 0

  return {
    group,
    ember,
    wake: (time, atOnce) => beast.wake(time, atOnce),
    air: {
      top: '#070a22',
      bottom: '#43264e',
      fog: '#2e2148',
      fogDensity: 0.018,
      sky: '#7a78c0',
      ground: '#6a3440',
      soft: 0.8,
      key: '#ffa27a',
      keyPower: 1.5,
      keyFrom: [6, 2.5, -8],
      stars: 0.8,
      dust: '#ffcfa0',
    },
    update({ time, dt, place, camera, lights, pixels }: Frame) {
      cloud.uniforms.uTime.value = time
      for (const f of floating) {
        f.thing.position.y = f.y + Math.sin(time * 0.45 + f.phase) * 0.09
        if (f.turn) f.thing.rotation.z = Math.sin(time * 0.6 + f.phase) * 0.05
      }
      // Leaves move in the wind: one tree per frame is enough to see it
      if (swaying.length > 0) {
        const s = swaying[swayTurn++ % swaying.length]
        for (let i = 0; i < s.base.length; i++) {
          wind.makeRotationZ(Math.sin(time * 1.3 + s.phase + i) * 0.16)
          m.copy(s.base[i]).multiply(wind)
          s.leaves.setMatrixAt(i, m)
        }
        s.leaves.instanceMatrix.needsUpdate = true
      }
      gather = beast.awake ? ease(gather, 1, 3, dt) : ease(gather, smooth(3.5, 3.95, place), 2.2, dt)
      beast.update(time, gather, pixels)

      lights[0].color.set('#ff7a2a')
      lights[0].position.set(nest.position.x, nest.position.y - 0.4, nest.position.z + z0 + 2.5)
      lights[0].intensity = 30 * gather
      lights[0].distance = 14
      lights[1].color.set('#ffc592')
      lights[1].position.set(camera.position.x - 2, 3.4, camera.position.z - 2)
      lights[1].intensity = 7
      lights[1].distance = 10
      lights[2].intensity = 0
      ember.shown = 1
    },
  }
}
