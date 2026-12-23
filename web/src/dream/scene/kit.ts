import {
  AdditiveBlending,
  BufferAttribute,
  CanvasTexture,
  Color,
  Mesh,
  PlaneGeometry,
  RepeatWrapping,
  ShaderMaterial,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  Vector3,
  type BufferGeometry,
  type Group,
  type PerspectiveCamera,
  type PointLight,
  type Texture,
} from 'three'

// Small tools that every world of the scene shares.

// What a world knows about the moment it draws.
export type Frame = {
  time: number // seconds since the scene started
  dt: number // seconds since the last frame
  place: number // where the visitor is on the walk (dream/walk.ts)
  pointer: { x: number; y: number } // -1..1, 0 in the middle
  camera: PerspectiveCamera
  pixels: number // how many pixels one unit covers at distance 1
  // Three lights that move with the visitor from world to world. The number
  // of lights never changes: a new light would make every material rebuild.
  lights: [PointLight, PointLight, PointLight]
}

// The air of a world: sky, fog and the soft light from everywhere.
export type Air = {
  top: string
  bottom: string
  fog: string
  fogDensity: number
  sky: string // hemisphere light from above
  ground: string // and from below
  soft: number // its strength
  key: string // the one far light (moon, dawn)
  keyPower: number
  keyFrom: [number, number, number]
  stars: number // 0..1
  dust: string // the small lights in the air
}

export type Scenery = {
  group: Group
  air: Air
  update(frame: Frame): void
  // The hidden ember of this world: where it is and how visible it is now.
  ember: { at: Vector3; shown: number }
}

// The same "random" numbers on every visit, so everyone walks the same world.
export function seeded(seed: number): () => number {
  let s = seed
  return () => {
    s = (s * 16807) % 2147483647
    return (s - 1) / 2147483646
  }
}

export const clamp01 = (x: number) => Math.min(1, Math.max(0, x))
export const mix = (a: number, b: number, t: number) => a + (b - a) * t
export const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}
// Moves toward a target at the same speed on slow and fast screens.
export const ease = (from: number, to: number, speed: number, dt: number) => mix(from, to, 1 - Math.exp(-speed * dt))

// How well the pointer points at something: 1 = right at it, 0 = away.
const wayA = new Vector3()
const wayB = new Vector3()
export function pointedAt(camera: PerspectiveCamera, thing: Vector3, target: Vector3): number {
  wayA.copy(thing).sub(camera.position).normalize()
  wayB.copy(target).sub(camera.position).normalize()
  return 1 - smooth(0.06, 0.15, wayA.distanceTo(wayB))
}

export const noiseGLSL = /* glsl */ `
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * noise(p); p = p * 2.03 + 17.0; a *= 0.5; } return s; }
`

// Every hand-written material ends with this: the same tone and colour
// handling as the built-in materials.
export const endGLSL = /* glsl */ `
#include <tonemapping_fragment>
#include <colorspace_fragment>
`

export function canvasTexture(width: number, height: number, draw: (g: CanvasRenderingContext2D) => void, colour = true): Texture {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const g = canvas.getContext('2d')
  if (g) draw(g)
  const texture = new CanvasTexture(canvas)
  texture.wrapS = texture.wrapT = RepeatWrapping
  if (colour) texture.colorSpace = SRGBColorSpace
  texture.anisotropy = 4
  return texture
}

let glowTexture: Texture | undefined
// A soft round light that always faces the visitor.
export function glow(colour: string, size: number, power = 1): Sprite {
  glowTexture ??= canvasTexture(128, 128, (g) => {
    const light = g.createRadialGradient(64, 64, 0, 64, 64, 64)
    light.addColorStop(0, 'rgba(255,255,255,1)')
    light.addColorStop(0.18, 'rgba(255,255,255,0.45)')
    light.addColorStop(0.45, 'rgba(255,255,255,0.12)')
    light.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = light
    g.fillRect(0, 0, 128, 128)
  })
  const sprite = new Sprite(
    new SpriteMaterial({
      map: glowTexture,
      color: new Color(colour).multiplyScalar(power),
      blending: AdditiveBlending,
      depthWrite: false,
      transparent: true,
      fog: false,
    }),
  )
  sprite.scale.setScalar(size)
  return sprite
}
export function forgetGlow() {
  glowTexture?.dispose()
  glowTexture = undefined
}

// Stretches a shape's texture so one picture covers `width` x `height` units.
export function scaleUV(geometry: BufferGeometry, width: number, height: number) {
  const uv = geometry.getAttribute('uv') as BufferAttribute
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * width, uv.getY(i) * height)
  return geometry
}

// Still or moving water. It has no real mirror: it works out where the sky,
// the moon and up to three lamps would shine back from the small waves.
export function water(width: number, length: number, colour: string) {
  const uniforms = {
    uTime: { value: 0 },
    uDeep: { value: new Color(colour) },
    uSky: { value: new Color('#1b2a4a') },
    uMoon: { value: new Vector3(-0.16, 0.26, -1).normalize() },
    uMoonColour: { value: new Color('#9fb6e0') },
    uLamp: { value: [new Vector3(), new Vector3()] },
    uLampColour: { value: [new Color('#000000'), new Color('#000000')] },
    uFog: { value: new Color('#000000') },
    uFogDensity: { value: 0 },
  }
  const material = new ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      varying vec3 vWorld;
      void main() { vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
      uniform float uTime, uFogDensity;
      uniform vec3 uDeep, uSky, uMoon, uMoonColour, uFog, uLamp[2], uLampColour[2];
      varying vec3 vWorld;
      ${noiseGLSL}
      // three turned layers, so no straight grid shows in the reflections
      float waves(vec2 q) {
        mat2 turn = mat2(0.80, 0.60, -0.60, 0.80);
        float s = noise(q);
        q = turn * q * 1.9 - uTime * 0.21; s += 0.55 * noise(q);
        q = turn * q * 2.1 + uTime * 0.27; s += 0.28 * noise(q);
        return s;
      }
      void main() {
        vec2 p = vWorld.xz;
        float d = length(cameraPosition - vWorld);
        float calm = 1.0 / (1.0 + d * 0.06);
        vec2 q = p * vec2(2.2, 1.1) + vec2(uTime * 0.12, uTime * 0.25);
        float e = 0.08;
        float h = waves(q), hx = waves(q + vec2(e, 0)), hz = waves(q + vec2(0, e));
        vec3 n = normalize(vec3((h - hx) * 1.4 * calm, 1.0, (h - hz) * 1.4 * calm));
        vec3 v = normalize(vWorld - cameraPosition);
        vec3 r = reflect(v, n);
        float fresnel = pow(1.0 - max(dot(-v, n), 0.0), 3.0);
        vec3 c = mix(uDeep, uSky, 0.12 + 0.7 * fresnel);
        c += uMoonColour * pow(max(dot(r, uMoon), 0.0), 140.0) * 0.8;
        for (int i = 0; i < 2; i++) {
          vec3 l = uLamp[i] - vWorld;
          float far = length(l);
          c += uLampColour[i] * (pow(max(dot(r, l / far), 0.0), 60.0) * 0.9 + 0.05 / (1.0 + far * far * 0.5));
        }
        float fog = 1.0 - exp(-uFogDensity * uFogDensity * d * d);
        gl_FragColor = vec4(mix(c, uFog, fog), 1.0);
        ${endGLSL}
      }`,
  })
  const mesh = new Mesh(new PlaneGeometry(width, length).rotateX(-Math.PI / 2), material)
  return { mesh, uniforms }
}
