import * as THREE from 'three';
import { CAUSTIC } from './missions/undersea';
import { HAZE } from './sky';
import { Layer, layerIndex, TEX } from './surfaces';

/**
 * The ground of the islands: the colours painted in the vertices, with the
 * grain of up to five painted textures blended over them (sand, grass, rock,
 * trodden earth...). The first is what is left where the other four, weighed
 * per vertex in the `ground` attribute, do not cover it.
 */
interface GroundLayer {
  layer: Layer;
  /** Length of a tile, in stage pixels. */
  size: number;
  accent: number;
  amount: number;
  bump: number;
  tone: number;
}

const g = (layer: Layer, size: number, accent: number, amount: number, bump: number, tone: number): GroundLayer => ({ layer, size, accent, amount, bump, tone });

const ROCKY = g('rock', 95, 0x8fa562, 0.45, 1, 0.85);
/** Five layers for each kind of island; GROUND says which is which. */
const THEMES: Record<string, GroundLayer[]> = {
  green: [g('sand', 78, 0xfff6dc, 0.55, 0.7, 0.55), g('grass', 84, 0xd9ee7c, 0.3, 0.75, 0.7), ROCKY, g('dirt', 58, 0xe2cba2, 0.6, 0.9, 0.7), g('gravel', 40, 0xe6e0d2, 0.5, 0.8, 0.8)],
  industrial: [g('sand', 78, 0xfff6dc, 0.55, 0.7, 0.55), g('grass', 84, 0xc9c884, 0.35, 0.75, 0.75), ROCKY, g('asphalt', 62, 0x8d8d8f, 0.3, 0.6, 1), g('concrete', 74, 0x5f5a4e, 0.5, 0.7, 0.8)],
  snow: [g('ice', 120, 0xf4fbff, 0.7, 0.7, 0.8), g('snow', 110, 0x9fbfe6, 0.5, 0.9, 0.55), g('rock', 95, 0xf2f6fb, 0.9, 1, 0.85), g('snow', 48, 0x8fadd2, 0.5, 0.9, 0.7), g('gravel', 40, 0xf2f6fb, 0.6, 0.8, 0.8)],
  seabed: [g('sand', 78, 0xfff6dc, 0.5, 0.9, 0.6), g('grass', 70, 0xb8e08a, 0.35, 0.8, 0.75), g('rock', 95, 0x7fae8c, 0.5, 1, 0.9), g('dirt', 58, 0xd8c8a0, 0.5, 0.9, 0.7), g('gravel', 40, 0xf0e6d2, 0.6, 0.9, 0.8)],
  volcanic: [g('sand', 78, 0x8a8078, 0.45, 0.7, 0.8), g('dirt', 66, 0x9b8f86, 0.4, 0.9, 0.8), g('rock', 95, 0x6b3a2a, 0.5, 1, 0.9), g('basalt', 100, 0x120e0e, 0.6, 1, 0.9), g('gravel', 40, 0x8d827a, 0.5, 0.8, 0.8)],
};

/** Places in the weights: 0 is the base (sand or ice). */
export const GROUND = { base: 0, cover: 1, rock: 2, path: 3, lava: 3, paved: 4, gravel: 4 };

/** Weights of the five layers at a point; over() lays one on top of the others. */
export class GroundMix {
  readonly w = [1, 0, 0, 0, 0];
  only(k: number): this {
    this.w.fill(0);
    this.w[k] = 1;
    return this;
  }
  over(k: number, t: number): this {
    for (let i = 0; i < 5; i++) this.w[i] *= 1 - t;
    this.w[k] += t;
    return this;
  }
}

const f = (v: number) => v.toFixed(4);

/** Material of the terrain. Its geometry carries `color` and `ground` (four weights, 0..1). */
export function groundMaterial(theme: string): THREE.Material {
  const layers = THEMES[theme] ?? THEMES.green;
  const lava = theme === 'volcanic';
  const deep = theme === 'seabed';
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  // One block per layer, each skipped where it does not show.
  const code = layers.map((l, i) => {
    const c = new THREE.Color(l.accent);
    const steep = l.layer === 'rock';
    return `
      if (w${i} > 0.02) {
        float k = ${f(1 / l.size)};
        vec4 s = groundTile(${f(layerIndex(l.layer))}, k, ${steep});
        // What stands out of a layer shows first where it thins out: stones through the grass, blades over the sand.
        float h = w${i} * w${i} * (0.35 + s.x * 1.3);
        sum += h;
        mixTone += h * (s.x * 2.0 - 1.0) * ${f(l.tone)};
        mixAccent += h * vec4(${f(c.r)}, ${f(c.g)}, ${f(c.b)}, 1.0) * s.w * ${f(l.amount)};
        groundSlope += h * tileSlope * ${f(l.bump * 3)};
        ${lava && i === GROUND.lava ? 'groundCrack = h * s.w;' : ''}
      }`;
  });
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uTex: TEX.uTex, uTexMode: TEX.uTexMode, uHazeTime: HAZE.uHazeTime });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 ground;\nvarying vec4 vGround;\nvarying vec3 vWorld;\nvarying vec3 vWorldN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGround = ground;\nvWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvWorldN = normal;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2DArray uTex;
        uniform vec2 uTexMode;
        ${deep ? `uniform float uHazeTime;\n${CAUSTIC}` : ''}
        varying vec4 vGround;
        varying vec3 vWorld;
        varying vec3 vWorldN;
        vec3 groundSlope = vec3(0.0);
        float groundCrack = 0.0;
        vec3 wdx, wdy, tileSlope;
        float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float vnoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y);
        }
        /** One layer from above and, for rock on a slope, from the sides; leaves its relief in tileSlope. */
        vec4 groundTile(float layer, float k, bool steep) {
          vec3 p = vWorld * k;
          vec3 w = vec3(0.0, 1.0, 0.0);
          if (steep) {
            w = pow(abs(normalize(vWorldN)) * vec3(1.25, 0.9, 1.25), vec3(5.0));
            if (uTexMode.y > 0.5) w = step(max(w.x, max(w.y, w.z)), w);
            w = max(w / (w.x + w.y + w.z) - 0.05, 0.0);
            w /= w.x + w.y + w.z;
          }
          vec4 t = vec4(0.0);
          tileSlope = vec3(0.0);
          if (w.y > 0.0) {
            vec4 s = textureGrad(uTex, vec3(p.xz, layer), wdx.xz * k, wdy.xz * k);
            t += s * w.y;
            tileSlope += vec3(s.y - 0.502, 0.0, s.z - 0.502) * w.y;
            if (uTexMode.y < 0.5) {
              // The same tile five times as big and turned, so the ground never looks laid out in squares.
              const mat2 turn = mat2(0.1610, 0.1186, -0.1186, 0.1610);
              vec4 b = textureGrad(uTex, vec3(turn * p.xz + 0.37, layer), turn * wdx.xz * k, turn * wdy.xz * k);
              t.x += (b.x - 0.502) * 0.75 * w.y;
              t.w *= 0.55 + b.x * 0.9;
              tileSlope += vec3(b.y - 0.502, 0.0, b.z - 0.502) * 0.35 * w.y;
            }
          }
          if (w.x > 0.0) {
            vec4 s = textureGrad(uTex, vec3(p.zy, layer), wdx.zy * k, wdy.zy * k);
            t += s * w.x;
            tileSlope += vec3(0.0, s.z - 0.502, s.y - 0.502) * w.x;
          }
          if (w.z > 0.0) {
            vec4 s = textureGrad(uTex, vec3(p.xy, layer), wdx.xy * k, wdy.xy * k);
            t += s * w.z;
            tileSlope += vec3(s.y - 0.502, s.z - 0.502, 0.0) * w.z;
          }
          return t;
        }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        {
          wdx = dFdx(vWorld);
          wdy = dFdy(vWorld);
          float w1 = vGround.x, w2 = vGround.y, w3 = vGround.z, w4 = vGround.w;
          float w0 = max(0.0, 1.0 - w1 - w2 - w3 - w4);
          float sum = 1e-4, mixTone = 0.0;
          vec4 mixAccent = vec4(0.0);
          // Deep under the sea there is nothing to see of all this.
          if (vWorld.y > -24.0) {
            ${code.join('')}
          }
          mixTone /= sum;
          mixAccent /= sum;
          groundSlope /= sum;
          groundCrack /= sum;
          float lum = dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15));
          diffuseColor.rgb = diffuseColor.rgb * (1.0 - mixAccent.a) + mixAccent.rgb * min(1.0, 0.3 + lum * 1.3);
          // Broad patches of light and dark, too big for any tile.
          diffuseColor.rgb *= (1.0 + mixTone) * (0.93 + 0.14 * vnoise(vWorld.xz * 0.045));
        }`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        normal = normalize(normal + (viewMatrix * vec4(groundSlope * uTexMode.x, 0.0)).xyz);`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        lava
          ? `#include <emissivemap_fragment>
        {
          // Near the crater the cracks still glow.
          float hot = smoothstep(260.0, 90.0, length(vWorld.xz) + vnoise(vWorld.xz * 0.03) * 90.0) * smoothstep(25.0, 80.0, vWorld.y);
          totalEmissiveRadiance += mix(vec3(0.85, 0.10, 0.01), vec3(1.0, 0.55, 0.12), groundCrack * hot) * groundCrack * hot * 1.6;
        }`
          : deep
            ? `#include <emissivemap_fragment>
        // The net of light under the waves, on whatever faces up.
        totalEmissiveRadiance += diffuseColor.rgb * vec3(0.75, 1.0, 1.0) * caustic(vWorld.xz * 0.0068, uHazeTime * 0.8) * 0.95 * smoothstep(0.3, 0.9, normalize(vWorldN).y);`
            : '#include <emissivemap_fragment>',
      );
  };
  mat.customProgramCacheKey = () => `ground|${theme}`;
  return mat;
}
