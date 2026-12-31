import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { SUN } from './daylight';
import { SURFACE_COLOR, SURFACE_FRAGMENT_HEAD, SURFACE_NORMAL, SURFACE_VERTEX, SURFACE_VERTEX_HEAD, SurfaceName, TEX, surfaceId } from './surfaces';

/**
 * Soft toon ramp: five bands blended with linear filtering, so smooth models
 * keep a cartoon look without hard, faceted steps.
 */
let gradient: THREE.DataTexture | null = null;
function gradientMap(): THREE.DataTexture {
  if (!gradient) {
    const steps = [105, 150, 205, 245, 255];
    const data = new Uint8Array(steps.flatMap((v) => [v, v, v, 255]));
    gradient = new THREE.DataTexture(data, steps.length, 1, THREE.RGBAFormat);
    gradient.minFilter = THREE.LinearFilter;
    gradient.magFilter = THREE.LinearFilter;
    gradient.needsUpdate = true;
  }
  return gradient;
}

/** What glossy surfaces mirror: the scene sets these from the weather of the level. */
export const ENV = {
  uEnvTop: { value: new THREE.Color(0x58b6f0) },
  uEnvHorizon: { value: new THREE.Color(0xcdeefa) },
  uEnvGround: { value: new THREE.Color(0x4a6a58) },
  /** Colour and strength of the sun's glint. */
  uEnvSun: { value: new THREE.Color(0xfff3d6) },
  /** Direction of the sun in the world. */
  uEnvSunDir: { value: SUN },
};

/** How a surface answers the light, on top of its colour. */
export interface Look {
  /** 0 matt .. 1 glass: a stylised reflection of sky, horizon and sun. */
  gloss?: number;
  /** 0 .. 1: shines by itself (lamps, lit windows). */
  glow?: number;
  /** What it is made of (see surfaces.ts). Left out, the modelling kit guesses from colour and gloss. */
  tex?: SurfaceName;
}

/**
 * The material of every model: toon shading, the grain of a painted surface, a
 * thin rim of sky light and, where it is glossy, a stylised reflection. Gloss,
 * glow and surface come from the material, or per vertex from the `surf`
 * attribute of merged meshes (`tangent` holds the direction of the grain).
 *
 * A subclass, not an onBeforeCompile hook, so clone() keeps the shading.
 */
export class ModelMaterial extends THREE.MeshToonMaterial {
  /** x gloss, y glow, z number of the surface / 255 (as in the vertices). */
  readonly surf = new THREE.Vector3();
  /** Thin leaves: both faces are lit by the painted normals, and the sun shines through. */
  leafy = false;
  /** Gloss (red channel) and glow (green) painted next to a colour map. */
  glossMap: THREE.Texture | null = null;
  /** Colour of the back faces of a hollow shell (the copter's cabin). */
  inside: THREE.Color | null = null;
  /** Clear glass: see-through face on, a mirror of the sky at a slant. */
  clear = false;

  constructor(params: THREE.MeshToonMaterialParameters = {}, look: Look = {}) {
    super({ gradientMap: gradientMap(), ...params });
    this.surf.set(look.gloss ?? 0, look.glow ?? 0, surfaceId(look.tex) / 255);
  }

  override copy(source: this): this {
    super.copy(source);
    this.surf.copy(source.surf);
    this.leafy = source.leafy;
    this.glossMap = source.glossMap;
    this.inside = source.inside;
    this.clear = source.clear;
    return this;
  }

  override customProgramCacheKey(): string {
    return `model|${this.leafy}|${!!this.glossMap}|${!!this.inside}|${this.clear}`;
  }

  override onBeforeCompile(shader: THREE.WebGLProgramParametersWithUniforms): void {
    Object.assign(shader.uniforms, ENV, TEX);
    shader.uniforms.uSurf = { value: this.surf };
    if (this.glossMap) shader.uniforms.uGlossMap = { value: this.glossMap };
    if (this.inside) shader.uniforms.uInside = { value: this.inside };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${SURFACE_VERTEX_HEAD}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${SURFACE_VERTEX}`);
    let f = shader.fragmentShader.replace(
      '#include <common>',
      `#include <common>
      varying vec2 vSurf;
      uniform vec3 uSurf;
      ${SURFACE_FRAGMENT_HEAD}
      uniform vec3 uEnvTop;
      uniform vec3 uEnvHorizon;
      uniform vec3 uEnvGround;
      uniform vec3 uEnvSun;
      uniform vec3 uEnvSunDir;
      ${this.glossMap ? 'uniform sampler2D uGlossMap;' : ''}
      ${this.inside ? 'uniform vec3 uInside;' : ''}`,
    );
    f = f.replace('#include <color_fragment>', `#include <color_fragment>\n${SURFACE_COLOR}`).replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${SURFACE_NORMAL}`);
    // Contact shade painted beside a colour map: it tints like that of the merged models.
    if (this.aoMap) f = f.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= mix(vec3(0.22, 0.17, 0.3), vec3(1.0), texture2D(aoMap, vAoMapUv).r);');
    if (this.leafy) f = f.replace('#include <normal_fragment_begin>', '#undef DOUBLE_SIDED\n#include <normal_fragment_begin>');
    if (this.inside) f = f.replace('#include <color_fragment>', '#include <color_fragment>\nif (!gl_FrontFacing) diffuseColor.rgb = uInside;');
    f = f.replace(
      '#include <opaque_fragment>',
      `{
        vec3 wn = inverseTransformDirection(normal, viewMatrix);
        vec3 wv = inverseTransformDirection(normalize(vViewPosition), viewMatrix);
        float gloss = vSurf.x + uSurf.x;
        ${this.glossMap ? 'gloss += texture2D(uGlossMap, vMapUv).r;' : ''}
        ${this.inside ? 'if (!gl_FrontFacing) gloss = 0.0;' : ''}
        gloss *= 1.0 - texDull;
        float glow = vSurf.y + uSurf.y;
        ${this.glossMap ? 'glow += texture2D(uGlossMap, vMapUv).g;' : ''}
        ${this.inside ? 'if (!gl_FrontFacing) glow = 0.0;' : ''}
        float fres = pow(1.0 - clamp(dot(wn, wv), 0.0, 1.0), 3.0);
        // Sky light on the edges, stronger where the surface looks up.
        outgoingLight += uEnvTop * fres * 0.13 * (0.55 + 0.45 * wn.y);
        ${this.leafy ? `outgoingLight += diffuseColor.rgb * uEnvSun * pow(max(dot(-wv, uEnvSunDir), 0.0), 3.0) * 0.35;` : ''}
        if (gloss > 0.004) {
          vec3 r = reflect(-wv, wn);
          vec3 sky = mix(uEnvHorizon, uEnvTop, smoothstep(0.02, 0.6, r.y));
          vec3 env = mix(uEnvGround, sky, smoothstep(-0.14, 0.03, r.y));
          outgoingLight = mix(outgoingLight, env, clamp(gloss * (0.17 + 0.83 * fres), 0.0, 0.9));
          float s = max(dot(r, uEnvSunDir), 0.0);
          outgoingLight += uEnvSun * gloss * (smoothstep(0.982, 0.994, s) * 0.8 + pow(s, 22.0) * 0.22);
          ${this.clear ? 'diffuseColor.a = clamp(diffuseColor.a + fres * 0.75 + smoothstep(0.982, 0.994, s), 0.0, 1.0);' : ''}
        }
        outgoingLight = mix(outgoingLight, diffuseColor.rgb * 1.08, clamp(glow, 0.0, 1.0));
      }
      #include <opaque_fragment>`,
    );
    shader.fragmentShader = f;
  }
}

const cache = new Map<string, ModelMaterial>();

/** Shared toon material for a colour and a look. `painted` multiplies the geometry's own vertex colours in. */
export function toon(color: THREE.ColorRepresentation, look: Look & { painted?: boolean; side?: THREE.Side; leafy?: boolean } = {}): ModelMaterial {
  const c = new THREE.Color(color);
  const side = look.side ?? THREE.FrontSide;
  const key = `${c.getHexString()}|${look.gloss ?? 0}|${look.glow ?? 0}|${look.tex ?? ''}|${!!look.painted}|${side}|${!!look.leafy}`;
  let m = cache.get(key);
  if (!m) {
    m = new ModelMaterial({ color: c, side, vertexColors: !!look.painted }, look);
    m.leafy = !!look.leafy;
    cache.set(key, m);
  }
  return m;
}

/** A fresh (not shared) toon material, for things whose colour changes at runtime. */
export function toonUnique(color: THREE.ColorRepresentation, look: Look = {}): ModelMaterial {
  const m = new ModelMaterial({ color: new THREE.Color(color) }, look);
  // Its colour changes while playing: never bake it into a merged mesh (see merge.ts).
  m.userData.dynamic = true;
  return m;
}

const baked = new Map<string, ModelMaterial>();

/**
 * Shared toon material that takes colour, gloss, glow and surface from the vertices.
 * Meshes merged by merge.ts use it, so any number of colours and surfaces
 * draw in one call.
 */
export function bakedToon(side: THREE.Side = THREE.FrontSide, leafy = false): ModelMaterial {
  const key = `${side}|${leafy}`;
  let m = baked.get(key);
  if (!m) {
    m = new ModelMaterial({ vertexColors: true, side });
    m.leafy = leafy;
    baked.set(key, m);
  }
  return m;
}

/** Toon material drawn on both faces, for thin sheets and sails. */
export function toonDouble(color: THREE.ColorRepresentation, look: Look = {}): ModelMaterial {
  return toon(color, { ...look, side: THREE.DoubleSide });
}

const INK = new THREE.Color(0x1d1a2b);
/** Outline hulls take their colour from the vertices: a dark shade of the part they go round. */
const outlineMaterial = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide });

/**
 * Cartoon outline by the inverted hull trick: a dark copy of a mesh, pushed
 * out along its normals and drawn from the back.
 */
export function outlineMesh(mesh: THREE.Mesh, thickness: number): void {
  // Smooth normals on welded vertices, so the hull has no cracks at hard edges.
  const src = new THREE.BufferGeometry();
  src.setAttribute('position', mesh.geometry.attributes.position.clone());
  if (mesh.geometry.index) src.setIndex(mesh.geometry.index.clone());
  const geo = mergeVertices(src, 0.01);
  geo.computeVertexNormals();
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const nor = geo.attributes.normal as THREE.BufferAttribute;
  const scale = new THREE.Vector3();
  mesh.getWorldScale(scale);
  const color = INK.clone();
  const own = mesh.material as THREE.MeshToonMaterial;
  if (own.color && !own.vertexColors) color.lerp(own.color, 0.12);
  const col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    pos.setXYZ(
      i,
      pos.getX(i) + (nor.getX(i) * thickness) / scale.x,
      pos.getY(i) + (nor.getY(i) * thickness) / scale.y,
      pos.getZ(i) + (nor.getZ(i) * thickness) / scale.z,
    );
    col.set([color.r, color.g, color.b], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const hull = new THREE.Mesh(geo, outlineMaterial);
  hull.userData.noOutline = true;
  hull.castShadow = false;
  hull.receiveShadow = false;
  mesh.add(hull);
}

/** Outlines every mesh under `root`. */
export function addOutline(root: THREE.Object3D, thickness = 1.2): void {
  const meshes: THREE.Mesh[] = [];
  root.traverse((o) => {
    if (o instanceof THREE.Mesh && !o.userData.noOutline) meshes.push(o);
  });
  for (const m of meshes) outlineMesh(m, thickness);
}

export function shadows(root: THREE.Object3D, cast = true, receive = false): void {
  root.traverse((o) => {
    if (o instanceof THREE.Mesh && !o.userData.noOutline) {
      o.castShadow = cast;
      // Sheer facets that graze the sunlight would only show stripes of their own shadow.
      o.receiveShadow = receive && !o.userData.sheer;
    }
  });
}
