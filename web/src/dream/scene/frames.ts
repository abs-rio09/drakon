import {
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  RedFormat,
  ShaderChunk,
  type MeshStandardMaterial,
} from 'three'
import { ground, makePen } from './carvings/pen.ts'
import { carvings, columns, makePlan, rows } from './framePlan.ts'

// Cuts the carvings of framePlan.ts into the terracotta. They are drawn once
// into one big grey picture (white = high); the clay material looks up, for
// each frame, which part of it to show.

const grid = 14 // carvings side by side in the picture; place 0 stays plain
const cellUnits = 188 // one frame, in the units of the panel drawing (1024 x 512)

export async function carve(big: boolean): Promise<DataTexture> {
  const cell = big ? 292 : 220
  const size = cell * grid
  const heights = new Uint8Array(size * size)
  const strip = document.createElement('canvas')
  strip.width = size
  strip.height = cell
  const g = strip.getContext('2d', { willReadFrequently: true })
  // One row at a time, with a breath in between: the page keeps moving
  for (let row = 0; g && row < grid; row++) {
    g.shadowColor = 'transparent'
    g.fillStyle = ground
    g.fillRect(0, 0, size, cell)
    const scale = cell / cellUnits
    for (let i = 0; i < grid; i++) {
      const draw = carvings[row * grid + i - 1]
      if (!draw) continue
      g.save()
      g.beginPath()
      g.rect(i * cell, 0, cell, cell)
      g.clip()
      g.translate((i + 0.5) * cell, cell / 2)
      g.scale(scale, scale)
      draw(makePen(g, scale))
      g.restore()
    }
    const pixels = g.getImageData(0, 0, size, cell).data
    const from = row * cell * size
    for (let i = 0; i < size * cell; i++) heights[from + i] = pixels[i * 4]
    await new Promise((next) => setTimeout(next))
  }
  const texture = new DataTexture(heights, size, size, RedFormat)
  texture.magFilter = LinearFilter
  texture.minFilter = LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.anisotropy = 4
  texture.needsUpdate = true
  return texture
}

const groundHeight = (parseInt(ground.slice(1, 3), 16) / 255).toFixed(5)

const lookUp = /* glsl */ `
  uniform sampler2D uCarved;
  uniform sampler2D uPlan;
  // The height of the carving at a place on the wall, 0 = the back of the frame
  float carved(vec2 at) {
    vec2 panel = floor(at);
    vec2 p = vec2(at.x - panel.x, 1.0 - at.y + panel.y) * vec2(1024.0, 512.0);
    float column = floor(p.x / 204.8);
    float lower = step(258.0, p.y);
    vec2 inFrame = p - vec2((column + 0.5) * 204.8, 160.0 + lower * 196.0);
    if (abs(inFrame.x) > 86.0 || abs(inFrame.y) > 82.0) return 0.0;
    ivec2 cell = ivec2(int(panel.x) * 5 + int(column), int(panel.y) * 2 + 1 - int(lower));
    ivec2 all = textureSize(uPlan, 0);
    if (cell.x < 0 || cell.y < 0 || cell.x >= all.x || cell.y >= all.y) return 0.0;
    float number = floor(texelFetch(uPlan, cell, 0).r * 255.0 + 0.5);
    if (number < 0.5) return 0.0;
    vec2 spot = vec2(mod(number, ${grid}.0), floor(number / ${grid}.0));
    const vec2 toPicture = vec2(1024.0, -512.0) / ${cellUnits * grid}.0;
    vec2 uv = (spot + 0.5 + inFrame / ${cellUnits}.0) / ${grid}.0;
    return textureGrad(uCarved, uv, dFdx(vMapUv) * toPicture, dFdy(vMapUv) * toPicture).r - ${groundHeight};
  }
`

export function hangCarvings(clay: MeshStandardMaterial, picture: DataTexture) {
  const plan = new DataTexture(makePlan(), columns, rows, RedFormat)
  plan.needsUpdate = true
  clay.onBeforeCompile = (shader) => {
    shader.uniforms.uCarved = { value: picture }
    shader.uniforms.uPlan = { value: plan }
    // The height of the clay = the panel + its carving
    const bumps = ShaderChunk.bumpmap_pars_fragment.replace(
      /texture2D\( bumpMap, ([^)]+) \)\.x/g,
      '( texture2D( bumpMap, $1 ).x + carved( $1 ) )',
    )
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <bumpmap_pars_fragment>', lookUp + bumps)
      // High parts are lighter, redder clay. The three powers are measured
      // from the panel itself, so a carving has the colour of its frame.
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        diffuseColor.rgb *= pow(vec3(1.0 + carved(vMapUv) / ${groundHeight}), vec3(2.46, 2.16, 1.88));`,
      )
  }
  clay.addEventListener('dispose', () => {
    picture.dispose()
    plan.dispose()
  })
}
