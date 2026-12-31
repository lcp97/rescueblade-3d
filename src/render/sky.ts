import * as THREE from 'three';
import type { LevelDef } from '../sim/level';
import { Hour, hourOf, SUN } from './daylight';
import { BANK_HEIGHT, BANK_TOP, BANK_WIDTH, cloudBanks, Coast, OUTLINE_SIZE, outlines } from './horizon';
import { layerIndex, TEX } from './surfaces';

/**
 * The sky and everything past the edge of the map: the sea running on to a
 * clean horizon, coasts and banks of cloud in the haze, stars. It is painted
 * on a dome that moves with the camera, so none of it ever gets closer.
 *
 * The sea and the sky share SEA_HAZE: with the distance the sea turns into the
 * very colour the dome has below the horizon, so its mesh ends unseen.
 */

/** Colours of a level's sky, and what stands on its horizon. */
interface SkyLook {
  top: number;
  mid: number;
  /** At the horizon. */
  haze: number;
  /** What distant things fade into, where it is not the colour at the horizon. */
  air?: number;
  /** The sea just short of the horizon. */
  sea: number;
  /** Distance at which the haze starts and where only the haze is left. */
  fog: [number, number];
  /** How strongly the wind draws lanes of light and dark on the water. */
  lanes: number;
  coast: Coast;
  /** The coast from near to far: colour in the light, in the shade, and share of haze over the nearest. */
  land: { light: number; shade: number; haze: number };
  /** Banks of cloud: colour in the light, in the shade, and how solid they are. */
  cloud: { light: number; shade: number; cover: number };
  /** Light low in the sky on the side of `from`, how brightly it glints on the sea, and the colour of the sun where it is low enough to be seen. */
  glow: { color: number; strength: number; glint: number; from: THREE.Vector3; disc?: number };
  /** 0..1 each: stars, lights on the coast, squalls of rain, fire in the far volcanoes, snow on the coast. */
  stars?: number;
  lights?: number;
  squalls?: number;
  fire?: number;
  snow?: number;
}

/** Where the light comes from at night: the moon of storm.ts. */
export const MOON = new THREE.Vector3(-5200, 2300, -4200);
const MOON_DIR = MOON.clone().normalize();

const DAY: SkyLook = {
  top: 0x3a9ae6,
  mid: 0x8ccdf3,
  haze: 0xd3eef8,
  sea: 0x128fbb,
  fog: [1400, 4200],
  lanes: 0.5,
  coast: 'islands',
  land: { light: 0x74a85c, shade: 0x1f5f68, haze: 0.14 },
  cloud: { light: 0xffffff, shade: 0x9dbfdc, cover: 1 },
  glow: { color: 0xfff0cf, strength: 0.16, glint: 0, from: SUN },
};
const STORM: SkyLook = {
  top: 0x2b323b,
  mid: 0x3d4751,
  haze: 0x647077,
  air: 0x3f4d54,
  sea: 0x21383f,
  fog: [700, 2600],
  lanes: 1.2,
  coast: 'capes',
  land: { light: 0x34403f, shade: 0x1d272c, haze: 0.18 },
  cloud: { light: 0x66717b, shade: 0x2c343d, cover: 1 },
  glow: { color: 0x9fb2b4, strength: 0.14, glint: 0, from: SUN },
  squalls: 1,
};
const NIGHT: SkyLook = {
  top: 0x15133a,
  mid: 0x37265f,
  haze: 0x6a3a5c,
  sea: 0x14304f,
  fog: [900, 3600],
  lanes: 1,
  coast: 'port',
  land: { light: 0x3a2c56, shade: 0x1f1a3c, haze: 0.12 },
  cloud: { light: 0x8a6a94, shade: 0x33254f, cover: 0.85 },
  glow: { color: 0xd9925e, strength: 0.34, glint: 1, from: MOON_DIR },
  stars: 1,
  lights: 1,
};
const ARCTIC: SkyLook = {
  top: 0x5b86dc,
  mid: 0xa6bbf2,
  haze: 0xf2dbe8,
  sea: 0x2493b8,
  fog: [1400, 4200],
  lanes: 0.5,
  coast: 'ice',
  land: { light: 0xffffff, shade: 0x5f86c4, haze: 0.0 },
  cloud: { light: 0xfff4f4, shade: 0xb0b4dc, cover: 0.8 },
  glow: { color: 0xffd9c2, strength: 0.2, glint: 0, from: SUN },
  snow: 1,
};
const VOLCANIC: SkyLook = {
  top: 0x3f1c1d,
  mid: 0x7d3b33,
  haze: 0xb06048,
  sea: 0x33262a,
  fog: [900, 3400],
  lanes: 0.9,
  coast: 'volcanoes',
  land: { light: 0x6b3a32, shade: 0x2b1a1c, haze: 0.05 },
  cloud: { light: 0xc07a5e, shade: 0x54302c, cover: 0.9 },
  glow: { color: 0xff9a52, strength: 0.25, glint: 0, from: SUN },
  fire: 1,
};

/** Bermuda, day 1: the light under a tornado, yellow and green. */
const TWISTER: SkyLook = {
  top: 0x3d4a4a,
  mid: 0x66706a,
  haze: 0xa3a07f,
  air: 0x858a74,
  sea: 0x2f5c62,
  fog: [900, 3400],
  lanes: 1.2,
  coast: 'capes',
  land: { light: 0x5c6a58, shade: 0x343f38, haze: 0.2 },
  cloud: { light: 0x8f948a, shade: 0x3d4746, cover: 1 },
  glow: { color: 0xe6d28a, strength: 0.3, glint: 0, from: SUN },
  squalls: 0.6,
};
/** Bermuda, day 4: under the sea there is only water to see. */
const DEEP: SkyLook = {
  top: 0x2f9cc0,
  mid: 0x1c7ca6,
  haze: 0x14668e,
  sea: 0x14668e,
  fog: [60, 1250],
  lanes: 0,
  coast: 'capes',
  land: { light: 0x14668e, shade: 0x14668e, haze: 1 },
  cloud: { light: 0x14668e, shade: 0x14668e, cover: 0 },
  glow: { color: 0x000000, strength: 0, glint: 0, from: SUN },
};

/** The open sky at other hours than noon. */
const SKIES: Partial<Record<Hour, SkyLook>> = {
  // Over the archipelago one sees as far as the next isle, blue in the distance.
  clear: { ...DAY, air: 0x9ccbe6, fog: [1900, 5600], coast: 'capes', land: { light: 0x7aa27c, shade: 0x3f7488, haze: 0.42 } },
  morning: {
    ...DAY,
    top: 0x4a9ade,
    mid: 0xa9d3ee,
    haze: 0xf6ead2,
    sea: 0x1f8fb4,
    cloud: { light: 0xfffaf0, shade: 0xb3bfd8, cover: 1 },
    glow: { color: 0xffe0a4, strength: 0.32, glint: 0.18, from: SUN },
  },
  afternoon: {
    ...DAY,
    top: 0x4a8fd0,
    mid: 0xb4cbdc,
    haze: 0xf7dfb4,
    sea: 0x2a86a2,
    land: { light: 0x93a056, shade: 0x3a5c60, haze: 0.16 },
    cloud: { light: 0xfff0d2, shade: 0xb2a9ba, cover: 1 },
    glow: { color: 0xffc56a, strength: 0.42, glint: 0.3, from: SUN },
  },
  sunset: {
    ...DAY,
    top: 0x34508f,
    mid: 0xa67fa4,
    haze: 0xf6a878,
    sea: 0x3a5b80,
    fog: [1300, 4000],
    lanes: 0.8,
    land: { light: 0x7a5a5c, shade: 0x40385c, haze: 0.14 },
    cloud: { light: 0xffbd8a, shade: 0x7c5d88, cover: 1 },
    glow: { color: 0xff8a3c, strength: 0.55, glint: 0.75, from: SUN, disc: 0xffe2a8 },
  },
  winter: ARCTIC,
  overcast: {
    ...DAY,
    top: 0x8fa4b4,
    mid: 0xb0bfc8,
    haze: 0xd3dbdc,
    sea: 0x3f7f90,
    fog: [1200, 3800],
    lanes: 0.8,
    land: { light: 0x6c8468, shade: 0x3a565c, haze: 0.22 },
    cloud: { light: 0xe2e7e9, shade: 0x8b98a4, cover: 1 },
    glow: { color: 0xe8ecec, strength: 0.08, glint: 0, from: SUN },
  },
};

function lookOf(level: LevelDef): SkyLook {
  if (level.underwater) return DEEP;
  if (level.script === 'tornado') return TWISTER;
  if (level.volcano) return VOLCANIC;
  if (level.theme === 'snow') return ARCTIC;
  if (level.night) return NIGHT;
  if (level.storm) return STORM;
  return SKIES[hourOf(level) ?? 'day'] ?? DAY;
}

/** Uniforms shared by the dome and the sea. */
export const HAZE = {
  uHaze: { value: new THREE.Color() },
  uFarSea: { value: new THREE.Color() },
  uGlow: { value: new THREE.Color() },
  uGlowDir: { value: new THREE.Vector3(0, 1, 0) },
  uGlint: { value: new THREE.Color() },
  /** Lightning lighting it all up. */
  uFlash: { value: new THREE.Color(0, 0, 0) },
  /** The coasts round the horizon (see outlines() in horizon.ts). */
  uOutline: { value: null as THREE.Texture | null },
  uLanes: { value: 0 },
  /** 0..1: lights on the coast, mirrored in the sea. */
  uLights: { value: 0 },
  uHazeTime: { value: 0 },
};

/**
 * hazeAt(): the air at the horizon in a direction. farSea(): the sea seen that
 * way when only haze is left of it. seaLanes(): how much lighter or darker the
 * wind leaves the water at a point, `far` away; both the mesh of the sea and
 * farSea() use it, so the lanes run on where the mesh ends.
 */
export const SEA_HAZE = /* glsl */ `
  uniform vec3 uHaze;
  uniform vec3 uFarSea;
  uniform vec3 uGlow;
  uniform vec3 uGlowDir;
  uniform vec3 uGlint;
  uniform vec3 uFlash;
  uniform sampler2D uOutline;
  uniform float uLanes;
  uniform float uLights;
  uniform float uHazeTime;
  float hazeHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float hazeNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hazeHash(i), hazeHash(i + vec2(1.0, 0.0)), f.x), mix(hazeHash(i + vec2(0.0, 1.0)), hazeHash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  float seaLanes(vec2 xz, float far) {
    // Ground covered by a pixel: a lane fades before it is too thin to draw.
    float foot = far * far * 0.001 / max(cameraPosition.y, 20.0);
    vec2 p = mat2(0.8, 0.6, -0.6, 0.8) * xz + uHazeTime * vec2(5.0, 2.0);
    float broad = hazeNoise(p / vec2(1500.0, 520.0)) - 0.5;
    float mid = hazeNoise(p / vec2(430.0, 150.0) + 9.0) - 0.5;
    float fine = hazeNoise(p / vec2(120.0, 44.0) + 23.0) - 0.5;
    return 1.0 + uLanes * (broad * 0.6 * (1.0 - smoothstep(250.0, 900.0, foot)) + mid * 0.42 * (1.0 - smoothstep(70.0, 260.0, foot)) + fine * 0.26 * (1.0 - smoothstep(20.0, 75.0, foot)));
  }
  /** The lit coast mirrored in the water under it, broken up by the waves. */
  vec3 mirrored(vec3 c, vec3 dir) {
    float down = -dir.y;
    float turn = atan(dir.z, dir.x) / 6.2831853;
    float ripple = hazeNoise(vec2(turn * 700.0, down * 1100.0 + uHazeTime * 0.9));
    vec4 land = textureLod(uOutline, vec2(turn + (ripple - 0.5) * 0.0016, 0.5), 0.0);
    float tall = max(land.r, land.g * 0.8);
    c *= 1.0 - 0.5 * step(0.0004, tall) * exp(-down / (tall * 0.9 + 0.0005));
    // A trail under every few lamps, longer under the tall buildings.
    float at = turn * 1300.0 + (ripple - 0.5) * 0.7;
    float cell = floor(at);
    float pick = hazeHash(vec2(cell, 5.0));
    float over = textureLod(uOutline, vec2((cell + 0.5) / 1300.0, 0.5), 0.0).r;
    float trail = step(0.55, pick) * step(0.0015, over) * (1.0 - smoothstep(0.12, 0.5, abs(at - cell - 0.5)));
    trail *= exp(-down / (0.006 + over * 0.9)) * (0.25 + 0.75 * smoothstep(0.3, 0.7, ripple));
    return c + mix(vec3(1.0, 0.56, 0.2), vec3(0.7, 0.85, 1.0), step(0.93, pick)) * trail * uLights * (0.2 + 0.4 * fract(pick * 37.0));
  }
  float glowSide(vec3 dir) { return max(0.0, dot(normalize(dir.xz + 1e-5), normalize(uGlowDir.xz))); }
  vec3 hazeAt(vec3 dir) {
    float s = glowSide(dir);
    return uHaze + uGlow * s * s * s;
  }
  vec3 farSea(vec3 dir) {
    float s = glowSide(dir);
    // Lighter towards the horizon, where it mirrors the low sky.
    // Little by little, or a pale band would part the coast from the sea.
    float low = exp(min(dir.y, 0.0) * 26.0) * 0.8;
    vec3 c = mix(uFarSea, hazeAt(dir), 0.05 + 0.24 * low);
    if (dir.y < -0.0002) {
      float far = cameraPosition.y / -dir.y;
      c *= seaLanes(cameraPosition.xz + dir.xz * far, far);
      if (uLights > 0.0 && dir.y > -0.2) c = mirrored(c, dir);
    }
    // The end of the path the moon draws on the water: narrow, and softer towards us.
    c += uGlint * 0.2 * exp((s - 1.0) * 900.0) * smoothstep(-0.3, -0.05, dir.y);
    return c * (1.0 + uFlash);
  }`;

const VERTEX = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = position;
    gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
    // As far as can be: it only fills what everything else leaves open.
    gl_Position.z = gl_Position.w;
  }`;

const FRAGMENT = /* glsl */ `
  uniform sampler2DArray uTex;
  uniform sampler2D uBanks;
  uniform vec3 uTop;
  uniform vec3 uMid;
  uniform vec3 uLandLight;
  uniform vec3 uLandShade;
  uniform vec3 uCloudLight;
  uniform vec3 uCloudShade;
  /** x: haze over the nearest land, y: cover of the clouds, z: time, w: how far round the clouds are turned. */
  uniform vec4 uAmount;
  uniform float uStars;
  uniform float uSqualls;
  uniform float uFire;
  uniform float uSnow;
  uniform vec3 uDisc;
  varying vec3 vDir;
  ${SEA_HAZE}
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

  void main() {
    vec3 dir = normalize(vDir);
    float y = dir.y;
    float px = fwidth(y);
    float turn = atan(dir.z, dir.x) / 6.2831853;
    vec3 col;
    if (y < -px) col = farSea(dir);
    else {
      float up = max(y, 0.0);
      vec3 haze = hazeAt(dir);
      col = mix(mix(uMid, uTop, smoothstep(0.08, 0.75, up)), haze, exp(-up * 9.0));

      if (uStars > 0.0 && up > 0.05) {
        // A star here and there in a grid laid over the cube around us.
        vec3 a = abs(dir);
        vec2 at = a.y > max(a.x, a.z) ? dir.xz / a.y : a.x > a.z ? dir.yz / a.x + 7.0 : dir.xy / a.z + 13.0;
        at *= 42.0;
        vec2 cell = floor(at);
        float pick = hash(cell);
        vec2 spot = 0.25 + 0.5 * vec2(hash(cell + 3.1), hash(cell + 8.7));
        float size = 0.008 + 0.03 * fract(pick * 71.0);
        float soft = fwidth(at.x) + fwidth(at.y);
        float star = step(0.72, pick) * (1.0 - smoothstep(size, size + min(soft, 0.2), length(at - cell - spot)));
        col += vec3(0.9, 0.88, 1.0) * star * uStars * (0.55 + 0.45 * sin(uAmount.z * 1.7 + pick * 90.0)) * smoothstep(0.05, 0.3, up);
      }

      // Painted high clouds, a shade lighter than the sky behind them whatever its colour.
      vec2 high = dir.xz / (up + 0.22);
      float wisp = max(texture(uTex, vec3(high * 0.31, ${layerIndex('cirrus')}.0)).x - 0.19, 0.0) * 1.6;
      float bank = texture(uTex, vec3(high.yx * 0.23 + 0.37, ${layerIndex('cirrus')}.0)).w;
      float veil = min(wisp * 0.8 + bank * 0.45, 1.0) * smoothstep(0.02, 0.22, up);
      col = mix(col, mix(col, vec3(max(col.r, max(col.g, col.b))), 0.75) * 1.08, veil);

      if (uDisc.r > 0.0) {
        // The low sun, in a wide bloom of its own light.
        float s = dot(dir, uGlowDir);
        col += uGlow * (pow(max(s, 0.0), 60.0) * 0.7 + pow(max(s, 0.0), 700.0) * 0.8);
        col = mix(col, uDisc * 1.15, smoothstep(0.99945, 0.9996, s));
      }

      // Banks of cloud standing round the horizon, drifting very slowly.
      if (up < ${BANK_TOP.toFixed(2)}) {
        vec4 b = textureLod(uBanks, vec2(turn + uAmount.w + uAmount.z * 0.00012, up / ${BANK_TOP.toFixed(2)}), 0.0);
        vec2 face = b.xy * 2.0 - 1.0;
        vec2 right = vec2(-dir.z, dir.x) / max(length(dir.xz), 0.01);
        float side = dot(right, normalize(uGlowDir.xz));
        float light = smoothstep(-0.45, 0.75, face.y * 0.75 + face.x * side * 0.55);
        vec3 puff = mix(uCloudShade, uCloudLight, light) + uGlow * glowSide(dir) * light * 0.6;
        // Paler with the distance, and where they stand in the mist.
        puff = mix(puff, haze, min(1.0, b.z + 0.55 * exp(-up * 34.0)));
        col = mix(col, puff, b.a * uAmount.y);
      }

      if (up < 0.14) {
        if (uSqualls > 0.0) {
          // Curtains of rain hanging from the clouds, slanting with the wind.
          float t = turn + up * 0.05;
          float rain = textureLod(uTex, vec3(t * 5.0, 0.31, ${layerIndex('cirrus')}.0), 3.0).w + 0.35 * sin(t * 44.0) * sin(t * 25.13274 + 2.0);
          float streak = 0.8 + 0.2 * textureLod(uTex, vec3(t * 37.0, up * 0.8, ${layerIndex('metal')}.0), 0.0).x;
          col = mix(col, uCloudShade * 0.85, uSqualls * 0.55 * smoothstep(0.0, 0.8, rain) * streak * (1.0 - smoothstep(0.05, 0.13, up)));
        }

        // Three coasts, one behind the other, each with its feet in the mist.
        vec4 h = textureLod(uOutline, vec2(turn, 0.5), 0.0);
        vec4 rock = textureLod(uTex, vec3(turn * 40.0, up * 6.3, ${layerIndex('rock')}.0), 1.0);
        float grain = (rock.x - 0.5) * 0.7 + (rock.y - 0.5) * 1.1;
        // A lit town stands on dark ground: mist at its feet would lift it off the sea.
        float mist = exp(-up * 170.0) * 0.4 * (1.0 - 0.8 * uLights);
        vec3 far = mix(mix(uLandShade, uLandLight, 0.45 + 0.3 * uSnow * smoothstep(0.2, 0.9, up / max(h.b, 0.001)) + grain * 0.5), haze, min(1.0, uAmount.x + 0.4 + mist));
        vec3 mid = mix(mix(uLandShade, uLandLight, 0.4 + 0.35 * uSnow * smoothstep(0.2, 0.9, up / max(h.g, 0.001)) + grain * 0.8), haze, min(1.0, uAmount.x + 0.18 + mist));
        vec3 near = mix(mix(uLandShade, uLandLight, clamp(h.a + 0.25 * uSnow + grain * 0.9, 0.0, 1.0)), haze, min(1.0, uAmount.x + mist * 0.8));
        if (uFire > 0.0) {
          // Fire in the craters: a red glow over the tallest cones.
          float rim = smoothstep(0.076, 0.088, h.b) * exp(-abs(up - h.b) * 85.0);
          vec3 fire = vec3(1.0, 0.2, 0.03) * uFire * rim * (0.75 + 0.15 * sin(uAmount.z * 1.3) + 0.1 * sin(uAmount.z * 3.1));
          col += fire * 0.7;
          far += fire * 0.5;
        }
        col = mix(col, far, smoothstep(-px, px, h.b - up) * step(0.0004, h.b));
        col = mix(col, mid, smoothstep(-px, px, h.g - up) * step(0.0004, h.g));
        col = mix(col, near, smoothstep(-px, px, h.r - up) * step(0.0004, h.r));
        float roof = max(h.r, h.g);
        if (uLights > 0.0 && roof > 0.0004) {
          // Lamps and windows of the works, and a red light on whatever is tall.
          vec2 at = vec2(turn * 2200.0, up * 350.0);
          vec2 cell = floor(at);
          float pick = hash(cell);
          float lamp = step(0.7, pick) * step((cell.y + 1.0) / 350.0, h.r);
          // The town behind: fewer and dimmer, and only on its buildings, not on the hills.
          float behind = step(0.82, pick) * step((cell.y + 1.0) / 350.0, h.g) * step(h.r, cell.y / 350.0) * step(0.0125, h.g) * 0.55;
          lamp = max(lamp, behind);
          vec2 off = abs(at - cell - 0.5);
          float soft = fwidth(at.y);
          lamp *= 1.0 - smoothstep(0.2, 0.2 + soft, max(off.x, off.y));
          col += mix(vec3(1.0, 0.62, 0.22), vec3(0.75, 0.9, 1.0), step(0.9, pick)) * lamp * uLights * (0.5 + 0.4 * fract(pick * 37.0)) / (1.0 + soft * 0.5);
          float tip = smoothstep(0.019, 0.021, h.r) * (1.0 - smoothstep(0.0005, 0.0005 + px, abs(up - h.r + 0.0008)));
          col += vec3(1.0, 0.08, 0.05) * tip * uLights * (0.35 + 0.65 * step(0.0, sin(uAmount.z * 3.0 + floor(turn * 90.0))));
        }
      }
      col *= 1.0 + uFlash * 2.2;
      col = mix(farSea(dir), col, smoothstep(-px, px, y));
    }
    // Break up the bands that a slow gradient makes on an 8-bit screen.
    col *= 1.0 + (hash(gl_FragCoord.xy) - 0.5) * 0.018;
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }`;

export class Sky {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  /** Colours of the sky overhead and at the horizon, for the fog and the reflections. */
  readonly top = new THREE.Color();
  readonly haze = HAZE.uHaze.value;
  /** Colours of the clouds, for the ones that float over the map. */
  readonly cloudLight = new THREE.Color();
  readonly cloudShade = new THREE.Color();
  private outline: THREE.DataTexture | null = null;
  private readonly banks: THREE.DataTexture;

  constructor() {
    this.banks = new THREE.DataTexture(cloudBanks(), BANK_WIDTH, BANK_HEIGHT, THREE.RGBAFormat);
    this.banks.wrapS = THREE.RepeatWrapping;
    this.banks.magFilter = this.banks.minFilter = THREE.LinearFilter;
    this.banks.needsUpdate = true;
    const color = () => ({ value: new THREE.Color() });
    const mat = new THREE.ShaderMaterial({
      name: 'Sky',
      uniforms: {
        ...HAZE,
        uTex: TEX.uTex,
        uBanks: { value: this.banks },
        uTop: { value: this.top },
        uMid: color(),
        uLandLight: color(),
        uLandShade: color(),
        uCloudLight: { value: this.cloudLight },
        uCloudShade: { value: this.cloudShade },
        uAmount: { value: new THREE.Vector4() },
        uStars: { value: 0 },
        uSqualls: { value: 0 },
        uFire: { value: 0 },
        uSnow: { value: 0 },
        uDisc: color(),
      },
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      side: THREE.BackSide,
      depthWrite: false,
    });
    this.mesh = new THREE.Mesh(new THREE.BoxGeometry(200, 200, 200), mat);
    this.mesh.frustumCulled = false;
    // After everything solid, so only the open sky is worked out.
    this.mesh.renderOrder = 10;
  }

  setLevel(level: LevelDef, fog: THREE.Fog): void {
    const look = lookOf(level);
    const u = this.mesh.material.uniforms;
    this.top.set(look.top);
    u.uMid.value.set(look.mid);
    HAZE.uHaze.value.set(look.haze);
    HAZE.uFarSea.value.set(look.sea);
    HAZE.uGlow.value.set(look.glow.color).multiplyScalar(look.glow.strength);
    HAZE.uGlint.value.set(look.glow.color).multiplyScalar(look.glow.glint);
    HAZE.uGlowDir.value.copy(look.glow.from);
    HAZE.uFlash.value.setScalar(0);
    fog.color.set(look.air ?? look.haze);
    [fog.near, fog.far] = look.fog;
    u.uLandLight.value.set(look.land.light);
    u.uLandShade.value.set(look.land.shade);
    this.cloudLight.set(look.cloud.light);
    this.cloudShade.set(look.cloud.shade);
    u.uAmount.value.set(look.land.haze, look.cloud.cover, 0, level.number * 0.382);
    u.uStars.value = look.stars ?? 0;
    HAZE.uLanes.value = look.lanes;
    HAZE.uLights.value = look.lights ?? 0;
    u.uSqualls.value = look.squalls ?? 0;
    u.uFire.value = look.fire ?? 0;
    u.uSnow.value = look.snow ?? 0;
    u.uDisc.value.set(look.glow.disc ?? 0);

    // Every level has a coast of its own.
    const data = Uint16Array.from(outlines(look.coast, level.number), THREE.DataUtils.toHalfFloat);
    this.outline?.dispose();
    this.outline = new THREE.DataTexture(data, OUTLINE_SIZE, 1, THREE.RGBAFormat, THREE.HalfFloatType);
    this.outline.wrapS = THREE.RepeatWrapping;
    this.outline.magFilter = this.outline.minFilter = THREE.LinearFilter;
    this.outline.needsUpdate = true;
    HAZE.uOutline.value = this.outline;
  }

  /** Lightning: 0 dark .. 1 full, in the colour of the flash. */
  flash(r: number, g: number, b: number): void {
    HAZE.uFlash.value.setRGB(r, g, b);
  }

  update(time: number): void {
    this.mesh.material.uniforms.uAmount.value.z = time;
    HAZE.uHazeTime.value = time;
  }
}
