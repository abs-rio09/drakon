import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  Group,
  Mesh,
  PlaneGeometry,
  Points,
  ShaderMaterial,
  type Texture,
} from 'three'
import { cardShape, makeCard } from './card.ts'
import { clamp01, endGLSL, glow, mix, noiseGLSL, smooth } from './kit.ts'

// The dragon from the back of our cards, as points of light. The points in
// public/dream/dragon.bin were picked from the card picture itself: four
// numbers for each point (x, y, depth, brightness), -127..127.

const wakeSeconds = 9

export function makeDragon(points: ArrayBuffer, cardBack: Texture) {
  const raw = new Int8Array(points)
  const count = Math.floor(raw.length / 4)
  const position = new Float32Array(count * 3)
  const bright = new Float32Array(count)
  for (let i = 0; i < count; i++) {
    position.set([raw[i * 4] / 127, raw[i * 4 + 1] / 127, raw[i * 4 + 2] / 127], i * 3)
    bright[i] = raw[i * 4 + 3] / 127
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(position, 3))
  geometry.setAttribute('aBright', new BufferAttribute(bright, 1))
  const uniforms = {
    uTime: { value: 0 },
    uGather: { value: 0 }, // 0 = dust in the air, 1 = the dragon
    uFlat: { value: 0 }, // 1 = pressed flat onto the card
    uFly: { value: 0 }, // how strongly the body waves
    uPixels: { value: 1 },
    uPower: { value: 1 },
  }
  const cloud = new Points(
    geometry,
    new ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      vertexShader: /* glsl */ `
        attribute float aBright; uniform float uTime, uGather, uFlat, uFly, uPixels; varying float vBright, vFar;
        ${noiseGLSL}
        void main() {
          vec3 p = position;
          float seed = hash(position.xy * 91.0);
          // breathing, and the wave that runs through the body
          float wave = p.y * 3.4 - uTime * (1.1 + uFly * 3.0);
          p.x += sin(wave) * (0.018 + 0.07 * uFly) * (1.0 - uFlat);
          p.z = p.z * (1.0 - uFlat) * (1.0 + 0.06 * sin(uTime * 0.9)) + cos(wave) * 0.10 * uFly * (1.0 - uFlat);
          p += (vec3(noise(position.xy * 9.0 + uTime * 0.3), noise(position.yx * 9.0 - uTime * 0.25), 0.5) - 0.5) * 0.03 * (1.0 - uFlat);
          // before it gathers, every point drifts in a wide slow ring
          float a = seed * 6.283 + uTime * 0.12;
          vec3 loose = vec3(cos(a) * (1.4 + seed * 1.6), (hash(position.yx * 37.0) - 0.5) * 2.6, sin(a) * (1.2 + seed));
          float own = smoothstep(seed * 0.55, seed * 0.55 + 0.45, uGather);
          p = mix(loose, p, own);
          vec4 v = modelViewMatrix * vec4(p, 1.0);
          vBright = aBright * mix(0.35, 1.0, own) * (0.8 + 0.2 * sin(uTime * 2.0 + seed * 40.0));
          vFar = -v.z;
          gl_PointSize = clamp(uPixels * (0.0075 + 0.009 * seed) * length(modelMatrix[1].xyz) / -v.z, 1.0, 12.0);
          gl_Position = projectionMatrix * v;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uPower; varying float vBright, vFar;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          float a = smoothstep(0.5, 0.05, d);
          vec3 c = mix(vec3(0.70, 0.07, 0.005), vec3(1.0, 0.22, 0.02), vBright);
          c = mix(c, vec3(1.0, 0.50, 0.16), smoothstep(0.90, 1.0, vBright));
          gl_FragColor = vec4(c * uPower, a * vBright);
          ${endGLSL}
        }`,
    }),
  )
  cloud.frustumCulled = false

  const dragon = new Group()
  dragon.add(cloud)
  const eye = glow('#ffe9c4', 0.2, 2)
  eye.position.set(0.447, 0.476, 0.2)
  const eyeHalo = glow('#ff7a1f', 0.75, 1.2)
  eyeHalo.position.copy(eye.position)
  dragon.add(eye, eyeHalo)

  // the card it settles into, exactly behind the points
  const cardHeight = 2.92
  const cardWidth = cardHeight * cardShape
  const card = makeCard(cardHeight, cardBack, cardBack)
  card.position.set(-0.017, -0.054, -0.03)
  card.visible = false
  card.material.uniforms.uShown.value = 0
  dragon.add(card)

  // The skin: the dragon of the card picture itself as faint light between
  // the points, so its scales can be seen. It waves with the same wave.
  const skin = new Mesh(
    new PlaneGeometry(cardWidth, cardHeight, 24, 36),
    new ShaderMaterial({
      uniforms: { ...uniforms, uArt: { value: cardBack } },
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      vertexShader: /* glsl */ `
        uniform float uTime, uFlat, uFly; varying vec2 vUv;
        void main() {
          vec3 p = position; vUv = uv;
          float wave = p.y * 3.4 - uTime * (1.1 + uFly * 3.0);
          p.x += sin(wave) * (0.018 + 0.07 * uFly) * (1.0 - uFlat);
          p.z += cos(wave) * 0.10 * uFly * (1.0 - uFlat);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uArt; uniform float uTime, uGather, uFlat, uPower; varying vec2 vUv;
        ${noiseGLSL}
        void main() {
          vec3 art = texture2D(uArt, vUv).rgb;
          // only the dragon, not the frame around it
          float inside = smoothstep(0.135, 0.17, vUv.x) * smoothstep(0.89, 0.86, vUv.x) * smoothstep(0.165, 0.20, vUv.y) * smoothstep(0.845, 0.82, vUv.y);
          float ink = smoothstep(0.04, 0.30, art.r - art.b) * inside;
          float own = smoothstep(0.55, 1.0, uGather + 0.25 * (noise(vUv * 9.0) - 0.5));
          float live = 0.75 + 0.25 * noise(vUv * 6.0 + vec2(0.0, uTime * 0.5));
          gl_FragColor = vec4(art * vec3(1.0, 0.80, 0.65) * (0.5 + 0.5 * uPower), ink * own * live * 0.85 * (1.0 - uFlat));
          ${endGLSL}
        }`,
    }),
  )
  skin.position.set(-0.017, -0.054, 0)
  dragon.add(skin)

  let wokeAt: number | null = null // scene time; can be below 0 for a visitor who woke it before
  let asleepFor = 0

  return {
    dragon,
    get awake() {
      return wokeAt !== null
    },
    wake(time: number, atOnce = false) {
      if (wokeAt === null) wokeAt = atOnce ? time - wakeSeconds : time
    },
    update(time: number, gather: number, pixels: number) {
      uniforms.uTime.value = time
      uniforms.uGather.value = gather
      uniforms.uPixels.value = pixels
      const t = wokeAt === null ? 0 : (time - wokeAt) / wakeSeconds
      // eyes: closed (almost dark) until it wakes
      const open = wokeAt === null ? 0 : smooth(0, 0.08, t)
      const blink = open * (Math.sin(time * 0.7) > 0.985 ? 0.1 : 1)
      eye.material.opacity = blink * gather
      eyeHalo.material.opacity = blink * gather * (0.75 + 0.25 * Math.sin(time * 3))
      // one flight around the islands, then onto the card
      const fly = smooth(0.1, 0.2, t) * (1 - smooth(0.68, 0.82, t))
      const round = smooth(0.1, 0.8, t) * Math.PI * 2
      dragon.position.set(Math.sin(round) * 2.6, Math.sin(round * 2) * 0.5 + 0.12 * Math.sin(time * 0.5), (Math.cos(round) - 1) * 2.2)
      dragon.rotation.y = Math.sin(round) * 0.9 + 0.22 * Math.sin(time * 0.23) * (1 - smooth(0.7, 0.9, t))
      dragon.rotation.z = -Math.sin(round * 2) * 0.18
      uniforms.uFly.value = fly
      const settle = smooth(0.82, 1, clamp01(t))
      uniforms.uFlat.value = settle
      // the finished card stands lower, smaller and in front of the island
      dragon.position.y -= 0.22 * settle
      dragon.position.z += 0.5 * settle
      dragon.scale.setScalar(1 - 0.26 * settle)
      uniforms.uPower.value = mix(0.95 + 0.7 * open * (1 - settle), 0.4, settle)
      card.visible = settle > 0.01
      card.material.uniforms.uShown.value = settle
      card.material.uniforms.uTime.value = time
      if (settle >= 1) {
        asleepFor += 1
        dragon.rotation.y = 0.3 * Math.sin(asleepFor * 0.006)
      }
    },
  }
}
