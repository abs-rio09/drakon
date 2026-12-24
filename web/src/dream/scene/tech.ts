import {
  BoxGeometry,
  Color,
  CylinderGeometry,
  Group,
  InstancedMesh,
  InstancedBufferAttribute,
  LineBasicMaterial,
  LineSegments,
  BufferGeometry,
  BufferAttribute,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  ShaderMaterial,
  SphereGeometry,
  TorusGeometry,
  Vector3,
  AdditiveBlending,
} from 'three'
import { ease, endGLSL, glow, noiseGLSL, pointedAt, seeded, type Frame, type Scenery } from './kit.ts'

// World 3, diamonds: a city that is a circuit, 2 am. The street carries
// signals, the rain is light, and a small drone follows the pointer.

const fogColour = '#0a1f3a'
const fogDensity = 0.03

const fogGLSL = /* glsl */ `
  float fogAt(vec3 w) { float d = length(cameraPosition - w); return 1.0 - exp(-uFogDensity * uFogDensity * d * d); }
`

// The street: circuit lines on a 0.5 grid, with pulses running along them.
function circuitStreet(width: number, length: number) {
  const uniforms = { uTime: { value: 0 }, uFog: { value: new Color(fogColour) }, uFogDensity: { value: fogDensity }, uDrone: { value: new Vector3() } }
  const material = new ShaderMaterial({
    uniforms,
    vertexShader: `varying vec3 vWorld; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
      uniform float uTime, uFogDensity; uniform vec3 uFog, uDrone; varying vec3 vWorld;
      ${noiseGLSL}
      ${fogGLSL}
      float line(float d, float w) { float a = fwidth(d) * 1.2; return 1.0 - smoothstep(w, w + a, abs(d)); }
      void main() {
        vec2 p = vWorld.xz;
        float d = length(cameraPosition - vWorld);
        vec3 c = vec3(0.006, 0.012, 0.024) * (0.8 + 0.4 * noise(p * 3.0));
        // long tracks that run with the street and step sideways here and there
        float lane = floor(p.x * 2.5);
        float shift = floor(noise(vec2(lane * 3.7, floor(p.y * 0.35))) * 2.0) * 0.2;
        float x = fract((p.x + shift) * 2.5) - 0.5;
        float on = step(0.35, hash(vec2(lane, 2.0)));
        float speed = mix(1.5, 5.0, hash(vec2(lane, 5.0))) * (hash(vec2(lane, 6.0)) > 0.5 ? 1.0 : -1.0);
        float run = fract(p.y * 0.06 + uTime * speed * 0.05 + hash(vec2(lane, 9.0)));
        float pulse = pow(run, 14.0);
        float track = line(x, 0.03) * on;
        vec3 cold = vec3(0.16, 0.48, 0.74), warm = vec3(1.0, 0.45, 0.13);
        vec3 tone = hash(vec2(lane, 11.0)) > 0.8 ? warm : cold;
        c += tone * track * (0.10 + 2.6 * pulse);
        // cross tracks and solder points
        vec2 g = p * vec2(1.25, 0.5); vec2 id = floor(g); vec2 f = fract(g) - 0.5;
        float h = hash(id);
        c += cold * line(f.y / 0.5, 0.025) * step(0.72, h) * (0.12 + 0.9 * pow(fract(uTime * 0.23 + h * 7.0 + f.x * 0.2), 10.0));
        float pad = length(f / vec2(1.25, 0.5));
        c += tone * (1.0 - smoothstep(0.05, 0.07, abs(pad - 0.10))) * step(0.80, hash(id + 4.0)) * 0.7;
        // wet street: the drone and the far gate shine on it
        float near = length(p - uDrone.xz);
        c += vec3(0.35, 0.62, 0.95) * 0.20 / (1.0 + near * near * 1.6);
        c *= smoothstep(60.0, 5.0, d);
        gl_FragColor = vec4(mix(c, uFog, fogAt(vWorld)), 1.0);
        ${endGLSL}
      }`,
  })
  return { mesh: new Mesh(new PlaneGeometry(width, length).rotateX(-Math.PI / 2), material), uniforms }
}

// All buildings in one draw: windows, edges and circuit lines are painted
// by the material from the wall position.
function buildings(z0: number, side: number, darkZ: number) {
  const rand = seeded(77)
  const count = 150
  const uniforms = { uTime: { value: 0 }, uFog: { value: new Color(fogColour) }, uFogDensity: { value: fogDensity } }
  const material = new ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      attribute float aSeed; varying vec3 vWorld, vN; varying vec2 vWall; varying float vSeed, vTop, vSize;
      void main() {
        vec3 size = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
        vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0);
        vWorld = w.xyz; vN = normal; vSeed = aSeed; vTop = (position.y + 0.5) * size.y; vSize = size.y;
        vWall = abs(normal.x) > 0.5 ? vec2(position.z * size.z, vTop) : vec2(position.x * size.x, vTop);
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime, uFogDensity; uniform vec3 uFog;
      varying vec3 vWorld, vN; varying vec2 vWall; varying float vSeed, vTop, vSize;
      ${noiseGLSL}
      ${fogGLSL}
      void main() {
        vec3 c = vec3(0.010, 0.017, 0.032) * (abs(vN.x) > 0.5 ? 1.0 : 1.7);
        if (vN.y < 0.5) {
          // three kinds of front: small windows, tall strips, wide bands
          vec2 pitch = vSeed < 0.4 ? vec2(4.2, 3.4) : vSeed < 0.7 ? vec2(6.5, 1.5) : vec2(1.6, 4.4);
          vec2 grid = vWall * pitch + vSeed * 31.0;
          vec2 id = floor(grid), f = fract(grid);
          float r = hash(id + floor(vSeed * 97.0));
          float pane = smoothstep(0.16, 0.22, f.x) * smoothstep(0.84, 0.78, f.x) * smoothstep(0.22, 0.30, f.y) * smoothstep(0.80, 0.72, f.y);
          float lit = step(0.86, r);
          float blink = r > 0.985 ? step(0.5, fract(uTime * 0.4 + r * 50.0)) : 1.0;
          vec3 tone = r > 0.93 ? vec3(1.0, 0.56, 0.22) : r > 0.86 ? vec3(0.95, 0.80, 0.60) : vec3(0.30, 0.58, 0.90);
          c += pane * mix(vec3(0.002, 0.005, 0.011), tone * (0.25 + 1.1 * pow(hash(id + 5.0), 2.0)) * blink, lit);
          // a thin line of light around the roof
          c += vec3(0.10, 0.34, 0.60) * (1.0 - smoothstep(0.02, 0.05, vSize - vTop)) * step(0.35, vSeed);
          // one signal climbs some of the walls
          float mast = step(0.62, vSeed) * (1.0 - smoothstep(0.012, 0.03, abs(vWall.x)));
          c += vec3(0.2, 0.62, 0.95) * mast * (0.25 + 2.4 * pow(fract(vTop * 0.09 - uTime * 0.18 + vSeed * 9.0), 12.0));
        }
        gl_FragColor = vec4(mix(c, uFog, fogAt(vWorld)), 1.0);
        ${endGLSL}
      }`,
  })
  const box = new BoxGeometry(1, 1, 1)
  const seeds = new Float32Array(count + 1)
  const mesh = new InstancedMesh(box, material, count + 1)
  const m = new Matrix4()
  for (let i = 0; i < count; i++) {
    const s = i % 2 === 0 ? 1 : -1
    const row = Math.floor(i / 2) % 3
    let z = z0 - 2.5 - rand() * 44
    // leave room for the building with the dark window
    if (s === 1 && row === 0 && Math.abs(z - darkZ) < 3.4) z -= 7
    const w = 1.5 + rand() * 1.7
    const h = 2.5 + rand() * 5 + row * 3.4 * rand() + row * 1.6
    m.makeScale(w, h, 1.4 + rand() * 2).setPosition(s * (side + w / 2 + row * 3.1 + rand() * 0.8), h / 2, z)
    mesh.setMatrixAt(i, m)
    seeds[i] = rand()
  }
  // the building with the dark window (see `ember` below)
  m.makeScale(1.6, 6.6, 2.6).setPosition(side + 0.8, 3.3, darkZ)
  mesh.setMatrixAt(count, m)
  seeds[count] = 0.9
  box.setAttribute('aSeed', new InstancedBufferAttribute(seeds, 1))
  mesh.frustumCulled = false
  return { mesh, uniforms }
}

// A small four-rotor drone of our own design.
export function makeDrone() {
  const drone = new Group()
  const shell = new MeshStandardMaterial({ color: '#2a3040', roughness: 0.35, metalness: 0.6 })
  const body = new Mesh(new SphereGeometry(0.17, 24, 14), shell)
  body.scale.set(1, 0.55, 1.25)
  const eye = new Mesh(new SphereGeometry(0.055, 14, 10), new MeshBasicMaterial({ color: '#bfe2ff' }))
  eye.position.set(0, 0, 0.2)
  drone.add(body, eye)
  const rotors: Mesh[] = []
  const blur = new MeshBasicMaterial({ color: '#8fb6d8', transparent: true, opacity: 0.16, depthWrite: false })
  for (const [x, z] of [
    [1, 1],
    [-1, 1],
    [1, -1],
    [-1, -1],
  ]) {
    const arm = new Mesh(new CylinderGeometry(0.014, 0.02, 0.36, 6), shell)
    arm.rotation.set(0, 0, Math.PI / 2)
    arm.position.set(x * 0.15, 0.02, z * 0.15)
    arm.rotation.y = -x * z * (Math.PI / 4)
    const ring = new Mesh(new TorusGeometry(0.135, 0.012, 6, 28).rotateX(Math.PI / 2), shell)
    ring.position.set(x * 0.29, 0.05, z * 0.29)
    const disc = new Mesh(new CylinderGeometry(0.125, 0.125, 0.004, 20), blur)
    disc.position.copy(ring.position)
    rotors.push(disc)
    drone.add(arm, ring, disc)
  }
  const light = glow('#7fc0ff', 1.1, 0.7)
  light.position.set(0, 0, 0.24)
  drone.add(light)
  return drone
}

export function tech(z0: number, narrow: boolean): Scenery {
  const group = new Group()
  const side = narrow ? 2.7 : 4
  const street = circuitStreet(40, 60)
  street.mesh.position.set(0, 0, z0 - 24)
  // the building with the dark window; a phone sees less to the sides, so further away
  const darkZ = z0 - (narrow ? 27 : 18.5)
  const city = buildings(z0, side, darkZ)
  group.add(street.mesh, city.mesh)

  // rain of light: the rain from the window, grown into lines
  const rand = seeded(41)
  const drops = narrow ? 260 : 420
  const at = new Float32Array(drops * 6)
  const start = new Float32Array(drops * 3)
  const tint = new Float32Array(drops * 6)
  for (let i = 0; i < drops; i++) {
    start.set([(rand() - 0.5) * 20, rand() * 12, z0 - rand() * 40], i * 3)
    const warm = rand() > 0.9
    const c = warm ? [0.7, 0.32, 0.1] : [0.14, 0.34, 0.55]
    tint.set([...c, 0, 0, 0], i * 6)
  }
  const rainShape = new BufferGeometry()
  rainShape.setAttribute('position', new BufferAttribute(at, 3))
  rainShape.setAttribute('color', new BufferAttribute(tint, 3))
  const rain = new LineSegments(rainShape, new LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.55, blending: AdditiveBlending, depthWrite: false, fog: false }))
  rain.frustumCulled = false
  group.add(rain)

  const drone = makeDrone()
  drone.scale.setScalar(narrow ? 1.15 : 1.45)
  drone.position.set(1.2, 2.6, z0 - 12)
  group.add(drone)

  // one dark window hides the ember
  const ember = { at: new Vector3(side - 0.14, 3.3, darkZ), shown: 0 }
  const dark = new Mesh(new BoxGeometry(0.1, 0.62, 0.72), new MeshStandardMaterial({ color: '#0a1020', roughness: 0.3, metalness: 0.4 }))
  dark.position.set(side - 0.02, 3.3, darkZ)
  group.add(dark)

  const aim = new Vector3()
  return {
    group,
    ember,
    air: {
      top: '#03060f',
      bottom: '#12355c',
      fog: fogColour,
      fogDensity,
      sky: '#3f6da8',
      ground: '#0a1424',
      soft: 0.6,
      key: '#8fc0ff',
      keyPower: 0.7,
      keyFrom: [-4, 9, 3],
      stars: 0.35,
      dust: '#7fc4ff',
    },
    update({ time, dt, pointer, camera, lights }: Frame) {
      aim.set(pointer.x, pointer.y, 0.5).unproject(camera).sub(camera.position).normalize()
      const reach = Math.min(8, (side - 0.5) / Math.max(0.01, Math.abs(aim.x)))
      aim.multiplyScalar(reach).add(camera.position)
      aim.y = Math.min(6, Math.max(0.7, aim.y)) + Math.sin(time * 1.7) * 0.07
      const before = drone.position.x
      drone.position.x = ease(drone.position.x, aim.x, 3.2, dt)
      drone.position.y = ease(drone.position.y, aim.y, 3.2, dt)
      drone.position.z = ease(drone.position.z, aim.z, 4, dt)
      const speed = dt > 0 ? (drone.position.x - before) / dt : 0
      drone.rotation.z = ease(drone.rotation.z, Math.max(-0.5, Math.min(0.5, -speed * 0.12)), 6, dt)
      drone.rotation.y = 0.3 * Math.sin(time * 0.5) + pointer.x * 0.5
      drone.rotation.x = 0.12

      lights[0].color.set('#9fd0ff')
      lights[0].position.copy(drone.position)
      lights[0].intensity = 12
      lights[0].distance = 8
      lights[1].color.set('#ff8a3c')
      lights[1].position.set(0, 3, z0 - 31)
      lights[1].intensity = 20
      lights[1].distance = 12
      lights[2].intensity = 0

      for (let i = 0; i < drops; i++) {
        const x = start[i * 3]
        const z = start[i * 3 + 2]
        const y = (((start[i * 3 + 1] - time * (5 + (i % 7) * 0.6)) % 12) + 12) % 12
        at.set([x, y, z, x, y + 0.75, z], i * 6)
      }
      rainShape.getAttribute('position').needsUpdate = true
      street.uniforms.uTime.value = time
      street.uniforms.uDrone.value.copy(drone.position)
      city.uniforms.uTime.value = time
      ember.shown = pointedAt(camera, drone.position, ember.at)
    },
  }
}
