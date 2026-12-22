import * as THREE from 'three';

/**
 * Painted surfaces: bark, planks, bricks, plaster, steel plates, grass, rock...
 *
 * The models and the ground have no texture coordinates, only colours in their
 * vertices. A surface adds the grain on top: a grey, tiling texture multiplies
 * the colour, a mask lets a second colour through (mortar, moss, rust) and a
 * relief bends the light. It is projected along the three axes of each part, so
 * nothing needs unwrapping, and all the textures sit in one texture array, so
 * parts of any surface still draw in one call.
 *
 * The textures are painted by scripts/make-textures.py into public/textures.
 */

/** Textures in the order of the array's layers. */
export const LAYERS = [
  'grass', 'sand', 'rock', 'dirt', 'snow', 'basalt', 'asphalt', 'concrete', 'wood', 'bark', 'brick', 'plaster',
  'panel', 'metal', 'paint', 'corrugated', 'cloth', 'foliage', 'ice', 'gravel', 'water', 'cirrus',
] as const;
export type Layer = (typeof LAYERS)[number];
export const layerIndex = (name: Layer): number => LAYERS.indexOf(name);

interface Surface {
  layer: Layer;
  /** Length of a tile, in stage pixels. */
  size: number;
  /** The second colour, and how much of it shows where the mask is full. */
  accent: number;
  amount: number;
  /** Strength of the relief and of the light and dark of the texture. */
  bump: number;
  tone: number;
  /** The texture's upright follows the longest side of the part (planks, trunks) instead of the vertical. */
  along?: boolean;
}

const s = (layer: Layer, size: number, accent: number, amount: number, bump: number, tone: number, along = false): Surface => ({ layer, size, accent, amount, bump, tone, along });

/** Every surface a model can ask for (Look.tex). */
export const SURFACES = {
  /** A plain, even colour. */
  none: s('paint', 1, 0, 0, 0, 0),
  rock: s('rock', 34, 0x7f9a52, 0.55, 0.8, 0.8),
  /** Bare rock, without lichen. */
  bareRock: s('rock', 34, 0xb9ae9c, 0.3, 0.85, 0.85),
  basalt: s('basalt', 40, 0x1c1716, 0.6, 0.8, 0.8),
  pebble: s('sand', 26, 0xffffff, 0.2, 0.4, 0.6),
  dirt: s('dirt', 30, 0xb8a78c, 0.5, 0.7, 0.8),
  gravel: s('gravel', 26, 0xd8d2c4, 0.5, 0.7, 0.8),
  snow: s('snow', 60, 0xa9c4e4, 0.45, 0.6, 0.6),
  /** The snowball, modelled one unit big. */
  snowball: s('snow', 2.4, 0xa9c4e4, 0.5, 0.6, 0.7),
  ice: s('ice', 64, 0xf4fbff, 0.6, 0.55, 0.7),
  asphalt: s('asphalt', 44, 0x8a8a8c, 0.3, 0.5, 0.8),
  concrete: s('concrete', 40, 0x6e675a, 0.45, 0.55, 0.6),
  /** The same, cast in much bigger panels: towers and domes. */
  bigConcrete: s('concrete', 84, 0x6e675a, 0.5, 0.6, 0.65),
  plaster: s('plaster', 44, 0xa8977c, 0.4, 0.5, 0.6),
  brick: s('brick', 26, 0xd9cdb8, 0.75, 0.7, 0.8),
  /** Bricks under a coat of paint: only the relief shows. */
  paintedBrick: s('brick', 30, 0x8a8f99, 0.16, 0.7, 0.4),
  wood: s('wood', 11, 0x4a2f1c, 0.55, 0.55, 0.75, true),
  bark: s('bark', 13, 0x7f9450, 0.4, 0.8, 0.9, true),
  foliage: s('foliage', 15, 0xd6ee86, 0.35, 0.75, 0.75),
  /** Fronds and blades: fine streaks along the leaf. */
  frond: s('wood', 9, 0xe6f0a0, 0.2, 0.3, 0.5, true),
  panel: s('panel', 46, 0x8c4a28, 0.6, 0.6, 0.6),
  /** Ship's plating: bigger plates, more rust. */
  hull: s('panel', 72, 0x7d3d22, 0.7, 0.65, 0.65),
  metal: s('metal', 16, 0x6b4a34, 0.35, 0.35, 0.6, true),
  /** Rusty old iron. */
  rust: s('metal', 14, 0xa8522a, 0.8, 0.6, 0.9, true),
  paint: s('paint', 26, 0x6a6460, 0.3, 0.4, 0.5),
  corrugated: s('corrugated', 14, 0x7d4a2c, 0.5, 0.7, 0.6),
  cloth: s('cloth', 9, 0x20242e, 0.16, 0.35, 0.5),
  /** Canvas and sails: the weave is too fine to see, the creases are not. */
  canvas: s('cloth', 34, 0x3a4660, 0.18, 0.45, 0.55),
  skin: s('paint', 18, 0x2b3a44, 0.14, 0.3, 0.5),
} satisfies Record<string, Surface>;

export type SurfaceName = keyof typeof SURFACES;
const NAMES = Object.keys(SURFACES) as SurfaceName[];

/** Number of a surface in the vertices: 0 leaves it to the material. */
export const surfaceId = (name: SurfaceName | undefined): number => (name ? NAMES.indexOf(name) + 1 : 0);
export const runsAlong = (name: SurfaceName | undefined): boolean => !!name && !!(SURFACES[name] as Surface).along;

/** Rows of the table read by the shaders, one per surface id. */
const COUNT = NAMES.length + 1;
const table = { look: [new THREE.Vector4(-1, 1, 0, 0)], accent: [new THREE.Vector4()] };
for (const name of NAMES) {
  const f = SURFACES[name] as Surface;
  const c = new THREE.Color(f.accent);
  table.look.push(new THREE.Vector4(name === 'none' ? -1 : layerIndex(f.layer), 1 / f.size, f.bump, f.tone));
  table.accent.push(new THREE.Vector4(c.r, c.g, c.b, f.amount));
}

// ---------------------------------------------------------------------------
// The texture array

/** An array in which every surface is even grey, the sea has no foam and the sky no clouds: what is drawn until the textures are in. */
function blank(): THREE.DataArrayTexture {
  const px = LAYERS.flatMap((name) => [name === 'water' || name === 'cirrus' ? 0 : 128, 128, 128, 0]);
  const t = new THREE.DataArrayTexture(new Uint8Array(px), 1, 1, LAYERS.length);
  t.needsUpdate = true;
  return t;
}

/** Shared by every material that draws surfaces. The array holds tone, relief x, relief y and mask. */
export const TEX = {
  uTex: { value: blank() },
  /** x: relief on or off; y: 1 = one projection per point instead of a blend of three (low quality). */
  uTexMode: { value: new THREE.Vector2(1, 0) },
  uSurfLook: { value: table.look },
  uSurfAccent: { value: table.accent },
};

/** The four grey tiles of an image, packed into one RGBA tile with its first row at the bottom. */
export function packTiles(src: Uint8ClampedArray, size: number, out: Uint8Array, at: number): void {
  const w = size * 2;
  for (let y = 0; y < size; y++) {
    const row = size - 1 - y;
    for (let x = 0; x < size; x++) {
      const top = (row * w + x) * 4;
      const low = ((row + size) * w + x) * 4;
      out[at++] = src[top];
      out[at++] = src[low];
      out[at++] = src[low + size * 4];
      out[at++] = src[top + size * 4];
    }
  }
}

let loaded = 0;
let loading: Promise<void> = Promise.resolve();

async function load(size: number): Promise<void> {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size * 2;
  const g = canvas.getContext('2d', { willReadFrequently: true })!;
  const tile = size * size * 4;
  const data = new Uint8Array(tile * LAYERS.length);
  const images = LAYERS.map(async (name) => {
    const r = await fetch(`${import.meta.env.BASE_URL}textures/${name}.webp`);
    if (!r.ok) throw new Error(`${name}: ${r.status}`);
    return createImageBitmap(await r.blob(), { colorSpaceConversion: 'none' });
  });
  for (let i = 0; i < images.length; i++) {
    const im = await images[i];
    g.drawImage(im, 0, 0, size * 2, size * 2);
    im.close();
    packTiles(g.getImageData(0, 0, size * 2, size * 2).data, size, data, i * tile);
  }
  const t = new THREE.DataArrayTexture(data, size, size, LAYERS.length);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = size > 256 ? 8 : 4;
  t.needsUpdate = true;
  TEX.uTex.value.dispose();
  TEX.uTex.value = t;
}

/**
 * Fetches the textures at the size this quality needs, and sets how much work
 * the shaders do. Going down keeps the bigger textures: they are paid for.
 */
export function setSurfaceQuality(q: 'low' | 'medium' | 'high'): Promise<void> {
  TEX.uTexMode.value.set(q === 'low' ? 0 : 1, q === 'low' ? 1 : 0);
  const size = q === 'high' ? 512 : 256;
  if (size > loaded) {
    loaded = size;
    // Without them the game looks plainer and still plays.
    loading = loading.then(() => load(size)).catch((e) => console.warn('Textures not loaded', e));
  }
  return loading;
}

// ---------------------------------------------------------------------------
// Shader code, for the materials of the models (toon.ts)

export const SURFACE_VERTEX_HEAD = /* glsl */ `
  attribute vec4 surf;
  attribute vec4 tangent;
  uniform vec3 uSurf;
  uniform vec4 uSurfLook[${COUNT}];
  uniform vec4 uSurfAccent[${COUNT}];
  varying vec2 vSurf;
  varying vec3 vTexPos;
  flat varying vec3 vTexB;
  flat varying vec3 vTexG;
  flat varying vec4 vTexLook;
  flat varying vec4 vTexAccent;`;

/** Goes after <begin_vertex>. The undisplaced position is used, so the grain stays put on leaves that sway. */
export const SURFACE_VERTEX = /* glsl */ `
  vSurf = surf.xy;
  {
    int id = int(floor((surf.z > 0.0 ? surf.z : uSurf.z) * 255.0 + 0.5));
    vTexLook = uSurfLook[id];
    vTexAccent = uSurfAccent[id];
    // The part's own frame: g along its grain, b and c across.
    vec3 g = dot(tangent.xyz, tangent.xyz) > 0.1 ? normalize(tangent.xyz) : vec3(0.0, 1.0, 0.0);
    float yaw = tangent.w * PI;
    vec3 b = abs(g.y) > 0.98 ? vec3(cos(yaw), 0.0, -sin(yaw)) : normalize(cross(vec3(0.0, 1.0, 0.0), g));
    vTexPos = vec3(dot(position, b), dot(position, g), dot(position, cross(b, g))) * vTexLook.y;
    vTexB = normalize(normalMatrix * b);
    vTexG = normalize(normalMatrix * g);
  }`;

export const SURFACE_FRAGMENT_HEAD = /* glsl */ `
  uniform sampler2DArray uTex;
  uniform vec2 uTexMode;
  varying vec3 vTexPos;
  flat varying vec3 vTexB;
  flat varying vec3 vTexG;
  flat varying vec4 vTexLook;
  flat varying vec4 vTexAccent;
  /** What the surface does here: slope of the relief (view space), and a share taken off the gloss. */
  vec3 texSlope = vec3(0.0);
  float texDull = 0.0;`;

/** Goes after <color_fragment>. */
export const SURFACE_COLOR = /* glsl */ `
  {
    vec3 tdx = dFdx(vTexPos);
    vec3 tdy = dFdy(vTexPos);
    if (vTexLook.x >= 0.0) {
      vec3 n = normalize(vNormal);
      vec3 c = cross(vTexB, vTexG);
      vec3 w = abs(vec3(dot(n, vTexB), dot(n, vTexG), dot(n, c)));
      w *= w;
      w *= w;
      if (uTexMode.y > 0.5) w = step(max(w.x, max(w.y, w.z)), w);
      w = max(w / (w.x + w.y + w.z) - 0.06, 0.0);
      w /= w.x + w.y + w.z;
      vec4 t = vec4(0.0);
      if (w.z > 0.0) {
        vec4 s = textureGrad(uTex, vec3(vTexPos.xy, vTexLook.x), tdx.xy, tdy.xy);
        t += s * w.z;
        texSlope += (vTexB * (s.y - 0.502) + vTexG * (s.z - 0.502)) * w.z;
      }
      if (w.x > 0.0) {
        vec4 s = textureGrad(uTex, vec3(vTexPos.zy, vTexLook.x), tdx.zy, tdy.zy);
        t += s * w.x;
        texSlope += (c * (s.y - 0.502) + vTexG * (s.z - 0.502)) * w.x;
      }
      if (w.y > 0.0) {
        vec4 s = textureGrad(uTex, vec3(vTexPos.xz, vTexLook.x), tdx.xz, tdy.xz);
        t += s * w.y;
        texSlope += (vTexB * (s.y - 0.502) + c * (s.z - 0.502)) * w.y;
      }
      texSlope *= 3.0 * vTexLook.z * uTexMode.x;
      // The second colour keeps the light and shade baked in the first.
      float lum = dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15));
      diffuseColor.rgb = mix(diffuseColor.rgb, vTexAccent.rgb * min(1.0, 0.25 + lum * 1.4), t.w * vTexAccent.w);
      diffuseColor.rgb *= 1.0 + (t.x * 2.0 - 1.004) * vTexLook.w;
      texDull = clamp(t.w * vTexAccent.w * 1.2 + (0.5 - t.x) * vTexLook.w, 0.0, 1.0);
    }
  }`;

/** Goes after <normal_fragment_maps>. */
export const SURFACE_NORMAL = /* glsl */ `
  normal = normalize(normal + texSlope);`;
