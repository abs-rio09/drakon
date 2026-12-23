import { Color, ExtrudeGeometry, Mesh, Shape, ShaderMaterial, Vector2, type Texture } from 'three'
import { endGLSL, noiseGLSL } from './kit.ts'

// A giant playing card: the gate between two worlds. It has real thickness,
// its orange ink shines like foil, and it can burn away from the middle
// (`burn` 0..1) so the visitor walks through the hole into the next world.

export const cardShape = 512 / 720 // width : height, like the pictures

function roundedCard(width: number, height: number, radius: number) {
  const x = width / 2
  const y = height / 2
  const s = new Shape()
  s.moveTo(-x + radius, -y)
  s.lineTo(x - radius, -y)
  s.quadraticCurveTo(x, -y, x, -y + radius)
  s.lineTo(x, y - radius)
  s.quadraticCurveTo(x, y, x - radius, y)
  s.lineTo(-x + radius, y)
  s.quadraticCurveTo(-x, y, -x, y - radius)
  s.lineTo(-x, -y + radius)
  s.quadraticCurveTo(-x, -y, -x + radius, -y)
  return s
}

export type Card = Mesh<ExtrudeGeometry, ShaderMaterial>

export function makeCard(height: number, front: Texture, back: Texture): Card {
  const width = height * cardShape
  const depth = height * 0.012
  const geometry = new ExtrudeGeometry(roundedCard(width, height, height * 0.05), {
    depth,
    bevelEnabled: false,
    curveSegments: 8,
  }).translate(0, 0, -depth / 2)
  const material = new ShaderMaterial({
    uniforms: {
      uFront: { value: front },
      uBack: { value: back },
      uSize: { value: new Vector2(width, height) },
      uBurn: { value: 0 },
      uTime: { value: 0 },
      uShown: { value: 1 },
      uBright: { value: 1 },
      uEdge: { value: new Color('#ff7a1f') },
    },
    transparent: true,
    vertexShader: /* glsl */ `
      varying vec3 vAt, vNormalAt, vWorld, vWorldNormal;
      void main() {
        vAt = position; vNormalAt = normal;
        vec4 w = modelMatrix * vec4(position, 1.0);
        vWorld = w.xyz; vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uFront, uBack;
      uniform vec2 uSize; uniform float uBurn, uTime, uShown, uBright; uniform vec3 uEdge;
      varying vec3 vAt, vNormalAt, vWorld, vWorldNormal;
      ${noiseGLSL}
      void main() {
        vec2 uv = vAt.xy / uSize + 0.5;
        // Burning: the hole starts in the middle and its edge is ragged
        float ragged = fbm(uv * vec2(5.0, 7.0) + 3.0);
        float edge = length((uv - 0.5) * vec2(1.0, 1.15)) * 1.15 + ragged * 0.55 - uBurn * 1.5;
        if (uBurn > 0.001 && edge < 0.0) discard;

        vec3 n = normalize(vWorldNormal);
        vec3 v = normalize(cameraPosition - vWorld);
        vec3 paper; float foil = 0.0;
        if (vNormalAt.z > 0.5) paper = texture2D(uFront, uv).rgb;
        else if (vNormalAt.z < -0.5) paper = texture2D(uBack, vec2(1.0 - uv.x, uv.y)).rgb;
        else paper = vec3(0.35, 0.32, 0.29);
        foil = smoothstep(0.12, 0.45, paper.r - paper.b);

        // One warm light from the upper left, like the product photos
        vec3 light = normalize(vec3(-0.55, 0.75, 0.7));
        if (dot(n, v) < 0.0) n = -n;
        float day = 0.24 + 0.52 * max(dot(n, light), 0.0);
        // darker toward the lower right, as if one lamp stood close to it
        day *= 1.12 - 0.42 * length(uv - vec2(0.25, 0.8));
        vec3 r = reflect(-v, n);
        float shine = pow(max(dot(r, light), 0.0), 18.0);
        // The foil catches the light in a band that moves as the card turns
        float band = 0.5 + 0.5 * sin((uv.x + uv.y * 0.6) * 7.0 + n.x * 14.0 + n.y * 9.0);
        vec3 c = paper * day * uBright;
        c += foil * vec3(1.0, 0.46, 0.14) * (0.05 + 0.30 * pow(band, 5.0) + 0.9 * shine);
        c += vec3(1.0, 0.93, 0.85) * shine * 0.10;
        c += vec3(0.9, 0.75, 0.6) * pow(1.0 - max(dot(n, v), 0.0), 3.0) * 0.25;

        if (uBurn > 0.001) {
          float fire = 1.0 - smoothstep(0.0, 0.10, edge);
          float ash = 1.0 - smoothstep(0.05, 0.26, edge);
          c = mix(c, vec3(0.02, 0.01, 0.01), ash * 0.9);
          c += uEdge * fire * fire * (3.0 + 1.5 * noise(uv * 40.0 + uTime * 3.0));
        }
        gl_FragColor = vec4(c, uShown);
        ${endGLSL}
      }`,
  })
  return new Mesh(geometry, material)
}
