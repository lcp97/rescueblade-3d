import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { mergeRigid, uprightGrain } from './merge';
import { runsAlong, surfaceId, SurfaceName } from './surfaces';
import { Look, ModelMaterial, outlineMesh, shadows, toon } from './toon';

/**
 * Modelling kit: the shapes the models are made of (rounded blocks, sharp
 * lathes, lofted hulls, tubes, trusses, railings), painting per vertex, and
 * finish(), which outlines a model, merges it and bakes soft contact shade
 * into its vertex colours.
 */

export type V3 = [number, number, number];
export const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Common surfaces. */
export const GLASS: Look = { gloss: 0.95 };
export const CHROME: Look = { gloss: 0.7 };
export const METAL: Look = { gloss: 0.4 };
export const PAINT: Look = { gloss: 0.26 };
export const SATIN: Look = { gloss: 0.12 };
export const LAMP: Look = { glow: 1 };

const hsl = { h: 0, s: 0, l: 0 };
const span = v3(0, 0, 0);
/** The surface of a part that does not name one, guessed from its colour, gloss and size. */
function guess(geo: THREE.BufferGeometry, color: THREE.ColorRepresentation, look: Look): SurfaceName {
  const gloss = look.gloss ?? 0;
  if (look.glow || gloss > 0.55) return 'none';
  if (gloss > 0.3) return 'metal';
  if (gloss > 0) return 'paint';
  new THREE.Color(color).getHSL(hsl, THREE.SRGBColorSpace);
  if (hsl.l < 0.12) return 'none';
  if (hsl.h > 0.04 && hsl.h < 0.125 && hsl.s > 0.2 && hsl.s < 0.75 && hsl.l < 0.66) return 'wood';
  // Pale, matt and broad: a wall or a slab.
  geo.computeBoundingBox();
  geo.boundingBox!.getSize(span);
  const broad = [span.x, span.y, span.z].sort((a, b) => b - a)[1] > 7;
  if (broad && hsl.s < 0.3 && hsl.l > 0.35) return hsl.l > 0.74 ? 'plaster' : 'concrete';
  return 'paint';
}

/** Lays the grain of a part along its longest side, unless it already has a direction. */
function layGrain(geo: THREE.BufferGeometry, tex: SurfaceName | undefined): void {
  if (geo.attributes.tangent) return;
  const t = uprightGrain(geo.attributes.position.count);
  if (runsAlong(tex)) {
    geo.computeBoundingBox();
    const d = geo.boundingBox!.getSize(v3(0, 0, 0));
    const axis = d.y >= d.x && d.y >= d.z ? 1 : d.x >= d.z ? 0 : 2;
    if (axis !== 1) for (let i = 0; i < t.count; i++) t.setXYZ(i, axis === 0 ? 1 : 0, 0, axis === 2 ? 1 : 0);
  }
  geo.setAttribute('tangent', t);
}

/** Says what a geometry is made of without painting it: for parts coloured with shade() or banded(). */
export function surfaced(geo: THREE.BufferGeometry, tex: SurfaceName, look: Look = {}): THREE.BufferGeometry {
  const n = geo.attributes.position.count;
  const surf = new Float32Array(n * 4);
  const id = surfaceId(tex) / 255;
  for (let i = 0; i < n; i++) surf.set([look.gloss ?? 0, look.glow ?? 0, id], i * 4);
  geo.setAttribute('surf', new THREE.BufferAttribute(surf, 4));
  layGrain(geo, tex);
  return geo;
}

/**
 * A mesh with a shared toon material; geometry painted with shade() keeps its
 * paint, and parts of it that already name their surface keep that too.
 */
export function part(geo: THREE.BufferGeometry, color: THREE.ColorRepresentation, look: Look = {}, x = 0, y = 0, z = 0): THREE.Mesh {
  const painted = !!geo.attributes.color;
  const tex = look.tex ?? (painted ? undefined : guess(geo, color, look));
  if (tex) layGrain(geo, tex);
  const m = new THREE.Mesh(geo, toon(color, { ...look, tex, painted }));
  m.position.set(x, y, z);
  return m;
}

/** Marks a mesh to be drawn with a cartoon outline of this thickness (see finish). */
export function ink<T extends THREE.Mesh>(m: T, thickness = 0.8): T {
  m.userData.ink = thickness;
  return m;
}

// ---------------------------------------------------------------------------
// Shapes

/** Grid lines across a side of length `len`: round edges of radius `r`, then cells no bigger than `cell`. */
function lines(len: number, r: number, cell: number, steps: number): number[] {
  const h = len / 2;
  const out: number[] = [];
  if (r > 0) for (let i = 0; i < steps; i++) out.push(-h + r * (1 - Math.cos((i / steps) * (Math.PI / 2))));
  const inner = len - 2 * r;
  const n = Math.max(1, Math.ceil(inner / cell));
  for (let i = 0; i <= n; i++) out.push(-h + r + (inner * i) / n);
  if (r > 0) for (let i = steps - 1; i >= 0; i--) out.push(h - r * (1 - Math.cos((i / steps) * (Math.PI / 2))));
  return out;
}

/**
 * Box with rounded edges and true corner normals. `cell` splits big faces, so
 * walls have enough vertices to carry baked shade; `steps` rounds the edges.
 */
export function block(w: number, h: number, d: number, r = 0.4, cell = Infinity, steps = 1): THREE.BufferGeometry {
  r = Math.min(r, w / 2 - 1e-3, h / 2 - 1e-3, d / 2 - 1e-3);
  if (r > 0 && steps === 1 && cell >= Math.max(w, h, d)) return bevelled(w / 2, h / 2, d / 2, r);
  const size = [w, h, d];
  const pos: number[] = [];
  const nor: number[] = [];
  const idx: number[] = [];
  const axes = size.map((s) => lines(s, r, cell, steps));
  const p = [0, 0, 0];
  const n = [0, 0, 0];
  for (let axis = 0; axis < 3; axis++) {
    const u = (axis + 1) % 3;
    const v = (axis + 2) % 3;
    for (const dir of [1, -1]) {
      const base = pos.length / 3;
      const lu = axes[u];
      const lv = axes[v];
      for (const b of lv) {
        for (const a of lu) {
          p[axis] = (dir * size[axis]) / 2;
          p[u] = a;
          p[v] = b;
          let len = 0;
          const c = [0, 0, 0];
          for (let k = 0; k < 3; k++) {
            const lim = size[k] / 2 - r;
            c[k] = Math.max(-lim, Math.min(lim, p[k]));
            n[k] = p[k] - c[k];
            len += n[k] * n[k];
          }
          len = Math.sqrt(len);
          if (r > 0) pos.push(c[0] + (n[0] / len) * r, c[1] + (n[1] / len) * r, c[2] + (n[2] / len) * r);
          else pos.push(p[0], p[1], p[2]);
          if (r > 0) nor.push(n[0] / len, n[1] / len, n[2] / len);
          else nor.push(axis === 0 ? dir : 0, axis === 1 ? dir : 0, axis === 2 ? dir : 0);
        }
      }
      const nu = lu.length;
      for (let j = 0; j < lv.length - 1; j++) {
        for (let i = 0; i < nu - 1; i++) {
          const a = base + j * nu + i;
          if (dir > 0) idx.push(a, a + 1, a + nu + 1, a, a + nu + 1, a + nu);
          else idx.push(a, a + nu + 1, a + 1, a, a + nu, a + nu + 1);
        }
      }
    }
  }
  return geometry(pos, idx, nor);
}

/** The cheapest rounded box: six faces joined by bevels that blend their normals (44 triangles). */
function bevelled(x: number, y: number, z: number, r: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const idx: number[] = [];
  const half = [x, y, z];
  // Corner `k` (bits: x, y, z positive) as seen from the face on `axis`.
  const id = (k: number, axis: number) => k * 3 + axis;
  for (let k = 0; k < 8; k++) {
    for (let axis = 0; axis < 3; axis++) {
      for (let c = 0; c < 3; c++) {
        const s = (k >> c) & 1 ? 1 : -1;
        pos.push(s * (half[c] - (c === axis ? 0 : r)));
        nor.push(c === axis ? s : 0);
      }
    }
  }
  const at = (i: number) => v3(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
  const tri = (a: number, b: number, c: number) => {
    // The box is convex and centred: outward is away from the origin.
    const A = at(a);
    const out = at(b).sub(A).cross(at(c).sub(A)).dot(A) > 0;
    idx.push(a, out ? b : c, out ? c : b);
  };
  const quad = (a: number, b: number, c: number, d: number) => {
    tri(a, b, c);
    tri(a, c, d);
  };
  for (let axis = 0; axis < 3; axis++) {
    const au = (axis + 1) % 3;
    const av = (axis + 2) % 3;
    const w = 1 << axis;
    const u = 1 << au;
    const v = 1 << av;
    // Two faces across this axis, and the four edges along it.
    for (const o of [0, w]) quad(id(o, axis), id(o + u, axis), id(o + u + v, axis), id(o + v, axis));
    for (const k of [0, u, v, u + v]) quad(id(k, au), id(k + w, au), id(k + w, av), id(k, av));
  }
  for (let k = 0; k < 8; k++) tri(id(k, 0), id(k, 1), id(k, 2));
  return geometry(pos, idx, nor);
}

export function geometry(pos: number[], idx: number[], nor?: number[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  if (nor) g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  else g.computeVertexNormals();
  return g;
}

/** Merges geometries of any kind into one indexed geometry (position, normal, and paint and surface if any part has them). */
export function join(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const painted = list.some((g) => g.attributes.color);
  const surfed = list.some((g) => g.attributes.surf);
  const grained = list.some((g) => g.attributes.tangent);
  const ready = list.map((src) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', src.attributes.position);
    if (!src.attributes.normal) src.computeVertexNormals();
    g.setAttribute('normal', src.attributes.normal);
    const n = src.attributes.position.count;
    if (painted) g.setAttribute('color', src.attributes.color ?? new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3));
    if (surfed) g.setAttribute('surf', src.attributes.surf ?? new THREE.BufferAttribute(new Float32Array(n * 4), 4));
    if (grained) g.setAttribute('tangent', src.attributes.tangent ?? uprightGrain(n));
    g.setIndex(src.index ?? Array.from({ length: n }, (_, i) => i));
    return g;
  });
  return mergeGeometries(ready)!;
}

/** Plain boxes [x, y, z, w, h, d, ry?, rx?, rz?] in one mesh of one colour, with rounded edges when `r` > 0. */
export function boxes(list: number[][], color: THREE.ColorRepresentation, look: Look = {}, r = 0): THREE.Mesh {
  const e = new THREE.Euler(0, 0, 0, 'YXZ');
  const m = new THREE.Matrix4();
  const geos = list.map(([x, y, z, w, h, d, ry = 0, rx = 0, rz = 0]) => {
    const g = r > 0 ? block(w, h, d, r) : new THREE.BoxGeometry(w, h, d);
    m.makeRotationFromEuler(e.set(rx, ry, rz)).setPosition(x, y, z);
    return g.applyMatrix4(m);
  });
  return part(join(geos), color, look);
}

/** Copies of a geometry at many places, in one geometry. */
export function repeat(geo: THREE.BufferGeometry, places: THREE.Matrix4[]): THREE.BufferGeometry {
  return join(places.map((m) => geo.clone().applyMatrix4(m)));
}

export function place(x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, s: number | V3 = 1): THREE.Matrix4 {
  const sc = typeof s === 'number' ? v3(s, s, s) : v3(...s);
  return new THREE.Matrix4().compose(v3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), sc);
}

const UP = v3(0, 1, 0);

/** Cylinder between two points (tapered when `r1` differs). */
export function rodGeo(a: THREE.Vector3 | V3, b: THREE.Vector3 | V3, r0: number, segs = 8, r1 = r0): THREE.BufferGeometry {
  const p = Array.isArray(a) ? v3(...a) : a;
  const q = Array.isArray(b) ? v3(...b) : b;
  const d = q.clone().sub(p);
  const len = d.length();
  const g = new THREE.CylinderGeometry(r1, r0, len, segs, 1);
  // The grain runs along the rod.
  g.setAttribute('tangent', uprightGrain(g.attributes.position.count));
  const m = new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()));
  return g.applyMatrix4(m.setPosition(p.clone().add(q).multiplyScalar(0.5)));
}

export function rod(a: THREE.Vector3 | V3, b: THREE.Vector3 | V3, r: number, color: THREE.ColorRepresentation, look: Look = {}, segs = 8, r1 = r): THREE.Mesh {
  return part(rodGeo(a, b, r, segs, r1), color, look);
}

/** Many rods [from, to, radius] in one mesh. */
export function rods(list: [V3, V3, number][], color: THREE.ColorRepresentation, look: Look = {}, segs = 6): THREE.Mesh {
  return part(join(list.map(([a, b, r]) => rodGeo(a, b, r, segs))), color, look);
}

/** Rounds a coarse outline into a smooth curve of `n` points. */
export function smooth(points: [number, number][], n = 24): [number, number][] {
  return new THREE.SplineCurve(points.map(([a, b]) => new THREE.Vector2(a, b))).getPoints(n).map((p) => [p.x, p.y]);
}

/**
 * Solid of revolution round y from a profile of [radius, y] points, top to
 * bottom or bottom to top. Corners sharper than `crease` degrees stay sharp.
 */
export function lathe(profile: [number, number][], segs = 24, crease = 35, arc = Math.PI * 2): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const idx: number[] = [];
  const rising = profile[profile.length - 1][1] >= profile[0][1];
  const dir = rising ? 1 : -1;
  // Outward normal of each stretch of the profile.
  const seg = profile.slice(1).map(([r1, y1], i) => {
    const [r0, y0] = profile[i];
    const l = Math.hypot(r1 - r0, y1 - y0) || 1;
    return [(dir * (y1 - y0)) / l, (-dir * (r1 - r0)) / l];
  });
  const cos = Math.cos((crease * Math.PI) / 180);
  const joint = (i: number, side: number): number[] => {
    // Normal at point i seen from the stretch on `side`.
    const a = seg[Math.max(0, i - 1)];
    const b = seg[Math.min(seg.length - 1, i)];
    const own = side < 0 ? a : b;
    if (a[0] * b[0] + a[1] * b[1] < cos) return own;
    const x = a[0] + b[0];
    const y = a[1] + b[1];
    const l = Math.hypot(x, y) || 1;
    return [x / l, y / l];
  };
  const ring = (i: number, n: number[]) => {
    const [r, y] = profile[i];
    for (let j = 0; j <= segs; j++) {
      const a = (j / segs) * arc;
      const s = Math.sin(a);
      const c = Math.cos(a);
      pos.push(r * s, y, r * c);
      nor.push(n[0] * s, n[1], n[0] * c);
    }
    return pos.length / 3 - segs - 1;
  };
  for (let i = 0; i < seg.length; i++) {
    const a = ring(i, joint(i, 1));
    const b = ring(i + 1, joint(i + 1, -1));
    for (let j = 0; j < segs; j++) {
      if (rising) {
        if (profile[i][0] > 1e-6) idx.push(a + j, a + j + 1, b + j);
        if (profile[i + 1][0] > 1e-6) idx.push(a + j + 1, b + j + 1, b + j);
      } else {
        if (profile[i][0] > 1e-6) idx.push(a + j, b + j, a + j + 1);
        if (profile[i + 1][0] > 1e-6) idx.push(a + j + 1, b + j, b + j + 1);
      }
    }
  }
  return geometry(pos, idx, nor);
}

/** Lathe laid along x: the profile is [radius, x]. */
export function latheX(profile: [number, number][], segs = 24, crease = 35): THREE.BufferGeometry {
  return lathe(profile, segs, crease).rotateZ(-Math.PI / 2);
}

/**
 * Skin over rings of points: ring i to ring i + 1. Rings have the same number
 * of points; a closed ring joins its last point to the first. Smooth normals.
 */
export function loft(rings: THREE.Vector3[][], opts: { closed?: boolean; caps?: boolean; flip?: boolean } = {}): THREE.BufferGeometry {
  const closed = opts.closed ?? true;
  const n = rings[0].length;
  const pos: number[] = [];
  const idx: number[] = [];
  for (const ring of rings) for (const p of ring) pos.push(p.x, p.y, p.z);
  const tri = (a: number, b: number, c: number) => (opts.flip ? idx.push(a, c, b) : idx.push(a, b, c));
  const m = closed ? n : n - 1;
  for (let i = 0; i < rings.length - 1; i++) {
    for (let j = 0; j < m; j++) {
      const a = i * n + j;
      const b = i * n + ((j + 1) % n);
      tri(a, a + n, b);
      tri(b, a + n, b + n);
    }
  }
  const skin = geometry(pos, idx);
  if (!opts.caps) return skin;
  const caps = [0, rings.length - 1].map((i) => {
    const c = rings[i].reduce((s, p) => s.add(p), v3(0, 0, 0)).divideScalar(n);
    const cp: number[] = [c.x, c.y, c.z];
    for (const p of rings[i]) cp.push(p.x, p.y, p.z);
    const ci: number[] = [];
    for (let j = 0; j < m; j++) {
      const a = 1 + j;
      const b = 1 + ((j + 1) % n);
      if ((i === 0) !== !!opts.flip) ci.push(0, a, b);
      else ci.push(0, b, a);
    }
    return geometry(cp, ci);
  });
  return join([skin, ...caps]);
}

/**
 * Tube through points, with a radius that can change along it and an optional
 * flattening (`squash`: thickness across the bend as a share of the width).
 */
export function tube(points: (THREE.Vector3 | V3)[], radius: number | ((t: number) => number), segs = 16, radial = 8, opts: { closed?: boolean; caps?: boolean; squash?: number; tension?: number } = {}): THREE.BufferGeometry {
  const pts = points.map((p) => (Array.isArray(p) ? v3(...p) : p));
  const curve = new THREE.CatmullRomCurve3(pts, opts.closed, opts.tension !== undefined ? 'catmullrom' : 'centripetal', opts.tension);
  const frames = curve.computeFrenetFrames(segs, !!opts.closed);
  const rings: THREE.Vector3[][] = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const c = curve.getPointAt(t);
    const r = typeof radius === 'number' ? radius : radius(t);
    const ring: THREE.Vector3[] = [];
    for (let j = 0; j < radial; j++) {
      const a = (j / radial) * Math.PI * 2;
      ring.push(
        c
          .clone()
          .addScaledVector(frames.normals[i], Math.cos(a) * r)
          .addScaledVector(frames.binormals[i], Math.sin(a) * r * (opts.squash ?? 1)),
      );
    }
    rings.push(ring);
  }
  return loft(rings, { caps: !opts.closed && opts.caps !== false, flip: true });
}

/** Extruded outline in the xy plane, centred on z = 0, with a small bevel. */
export function plate(shape: THREE.Shape | [number, number][], depth: number, bevel = 0.2, curveSegments = 8): THREE.BufferGeometry {
  let s: THREE.Shape;
  if (Array.isArray(shape)) {
    s = new THREE.Shape(shape.map(([x, y]) => new THREE.Vector2(x, y)));
  } else s = shape;
  const b = Math.min(bevel, depth / 2 - 1e-3);
  const g = new THREE.ExtrudeGeometry(s, { depth: depth - 2 * b, bevelEnabled: b > 0, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: 1, curveSegments });
  return g.translate(0, 0, -(depth - 2 * b) / 2);
}

export function ball(r: number, w = 16, h = 10, scale: V3 = [1, 1, 1]): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(r, w, h);
  return scale[0] === 1 && scale[1] === 1 && scale[2] === 1 ? g : g.scale(...scale);
}

export function torus(r: number, t: number, segs = 24, radial = 8, arc = Math.PI * 2): THREE.BufferGeometry {
  return new THREE.TorusGeometry(r, t, radial, segs, arc);
}

/** Torus lying flat, its axis along y. */
export function hoop(r: number, t: number, segs = 28, radial = 6): THREE.BufferGeometry {
  return torus(r, t, segs, radial).rotateX(Math.PI / 2);
}

/** Unit icospheres with shared corners, by detail. */
const spheres = new Map<number, THREE.BufferGeometry>();

/** Smooth icosphere pushed in and out by layered sines: crowns, puffs, lumps. */
export function blob(r: number, detail: number, amount: number, seed: number, scale: V3 = [1, 1, 1]): THREE.BufferGeometry {
  let sphere = spheres.get(detail);
  if (!sphere) spheres.set(detail, (sphere = mergeVertices(new THREE.IcosahedronGeometry(1, detail).deleteAttribute('uv').deleteAttribute('normal'), 1e-4)));
  const g = sphere.clone();
  const pos = g.attributes.position as THREE.BufferAttribute;
  const v = v3(0, 0, 0);
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const n =
      Math.sin(v.x * 3.1 + seed) * Math.cos(v.y * 3.7 - seed * 0.7) * Math.sin(v.z * 2.9 + seed * 1.3) +
      0.5 * Math.sin(v.x * 6.3 - seed) * Math.sin(v.z * 5.7 + seed) * Math.cos(v.y * 5.1 + seed * 2);
    v.multiplyScalar(r * (1 + n * amount));
    pos.setXYZ(i, v.x * scale[0], v.y * scale[1], v.z * scale[2]);
  }
  g.computeVertexNormals();
  return g;
}

/** Paints a geometry's vertices: `fn` gives a colour that multiplies the mesh colour. */
export function shade(geo: THREE.BufferGeometry, fn: (p: THREE.Vector3, n: THREE.Vector3, out: THREE.Color) => void): THREE.BufferGeometry {
  if (!geo.attributes.normal) geo.computeVertexNormals();
  const pos = geo.attributes.position;
  const nor = geo.attributes.normal;
  const old = geo.attributes.color;
  const col = new Float32Array(pos.count * 3);
  const p = v3(0, 0, 0);
  const n = v3(0, 0, 0);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    n.fromBufferAttribute(nor, i);
    c.setRGB(1, 1, 1);
    fn(p, n, c);
    if (old) {
      c.r *= old.getX(i);
      c.g *= old.getY(i);
      c.b *= old.getZ(i);
    }
    col.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}

/** The whole geometry in one colour, for parts painted in several colours and joined. */
export function tinted(geo: THREE.BufferGeometry, color: THREE.ColorRepresentation, look: Look = {}): THREE.BufferGeometry {
  const c = new THREE.Color(color);
  surfaced(geo, look.tex ?? guess(geo, color, look), look);
  return shade(geo, (_p, _n, out) => out.copy(c));
}

/** Welds a surface that was bent after it was made, and gives it smooth normals again. */
export function weld(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', geo.attributes.position);
  g.setIndex(geo.index);
  const out = mergeVertices(g, 1e-3);
  out.computeVertexNormals();
  return out;
}

/** Turns a surface inside out: for the inner face of bowls, funnels and open shells. */
export function invert(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const idx = geo.index!;
  for (let i = 0; i < idx.count; i += 3) {
    const b = idx.getX(i + 1);
    idx.setX(i + 1, idx.getX(i + 2));
    idx.setX(i + 2, b);
  }
  const n = geo.attributes.normal;
  for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i));
  return geo;
}

/** Smooth step between two edges, 0 below `a` and 1 above `b` (or the reverse). */
export function ease(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

// ---------------------------------------------------------------------------
// Assemblies

/** Railing along a path: posts every `gap`, and `bars` rails up to height `h`. */
export function railing(path: V3[], opts: { h?: number; gap?: number; bars?: number; r?: number; color?: number; closed?: boolean; look?: Look } = {}): THREE.Mesh {
  const { h = 6, gap = 8, bars = 2, r = 0.35, color = 0xe6e9ee, closed = false, look = SATIN } = opts;
  const list: THREE.BufferGeometry[] = [];
  const pts = closed ? [...path, path[0]] : path;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = v3(...pts[i]);
    const b = v3(...pts[i + 1]);
    const n = Math.max(1, Math.round(a.distanceTo(b) / gap));
    for (let k = i === 0 && !closed ? 0 : 1; k <= n; k++) {
      const p = a.clone().lerp(b, k / n);
      list.push(new THREE.CylinderGeometry(r * 1.15, r * 1.15, h, 5, 1, true).translate(p.x, p.y + h / 2, p.z));
    }
    for (let k = 1; k <= bars; k++) {
      const y = (h * k) / bars;
      list.push(rodGeo([a.x, a.y + y, a.z], [b.x, b.y + y, b.z], k === bars ? r * 1.25 : r, 5));
    }
  }
  return part(join(list), color, look);
}

/** Square truss from a to b: four chords, rungs and zigzag braces, tapering from w0 to w1. */
export function truss(a: V3, b: V3, w0: number, w1: number, bays: number, r: number, color: THREE.ColorRepresentation, braceColor: THREE.ColorRepresentation = color, look: Look = SATIN): THREE.Mesh {
  const A = v3(...a);
  const d = v3(...b).sub(A);
  const len = d.length();
  const q = new THREE.Quaternion().setFromUnitVectors(UP, d.normalize());
  const at = (k: number, t: number): THREE.Vector3 => {
    const w = (w0 + (w1 - w0) * t) / 2;
    const [sx, sz] = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ][k % 4];
    return v3(sx * w, t * len, sz * w).applyQuaternion(q).add(A);
  };
  const geos: THREE.BufferGeometry[] = [];
  for (let k = 0; k < 4; k++) geos.push(tinted(rodGeo(at(k, 0), at(k, 1), r, 6), color, look));
  for (let i = 0; i < bays; i++) {
    for (let k = 0; k < 4; k++) {
      const t0 = i / bays;
      const t1 = (i + 1) / bays;
      geos.push(tinted(rodGeo(at(k, t1), at(k + 1, t1), r * 0.6, 4), braceColor, look));
      geos.push(tinted(rodGeo(i % 2 ? at(k, t0) : at(k + 1, t0), i % 2 ? at(k + 1, t1) : at(k, t1), r * 0.5, 4), braceColor, look));
    }
  }
  return part(join(geos), 0xffffff);
}

/** Ladder standing against a wall: from the foot up `h`, facing `ry`. */
export function ladder(x: number, y: number, z: number, h: number, ry = 0, w = 4, color = 0x8a8f99): THREE.Mesh {
  const list: number[][] = [
    [-w / 2, h / 2, 0, 0.5, h, 0.5],
    [w / 2, h / 2, 0, 0.5, h, 0.5],
  ];
  for (let k = 1; k < h / 2.4; k++) list.push([0, k * 2.4, 0, w, 0.4, 0.4]);
  const m = boxes(list, color, SATIN);
  m.position.set(x, y, z);
  m.rotation.y = ry;
  return m;
}

export interface HullSpec {
  /** Stations from stern to bow: x, half beam at the deck, deck height, keel depth, and flare (half beam at the waterline as a share of the deck's). */
  stations: { x: number; beam: number; deck: number; keel: number; flare: number }[];
  /** Points per side and stations sampled along the length. */
  around?: number;
  along?: number;
  /** Bands of paint: colours from the keel up, each reaching to a height that may change along x. */
  bands: { color: number; to: number | ((x: number) => number) }[];
  look?: Look;
}

/** A ship's hull: a smooth skin from keel to deck edge, closed by a flat transom. Bow at +x. */
export function shipHull(spec: HullSpec): THREE.BufferGeometry {
  const around = spec.around ?? 12;
  const along = spec.along ?? 40;
  const s = spec.stations;
  const at = (x: number) => {
    let i = 0;
    while (i < s.length - 2 && x > s[i + 1].x) i++;
    const a = s[i];
    const b = s[i + 1];
    const t = (x - a.x) / (b.x - a.x);
    const p0 = s[Math.max(0, i - 1)];
    const p3 = s[Math.min(s.length - 1, i + 2)];
    const f = (k: 'beam' | 'deck' | 'keel' | 'flare') => {
      // Monotone-ish cubic: tangents scaled to the spacing of the stations.
      const m0 = i === 0 ? b[k] - a[k] : ((b[k] - p0[k]) / (b.x - p0.x)) * (b.x - a.x);
      const m1 = i === s.length - 2 ? b[k] - a[k] : ((p3[k] - a[k]) / (p3.x - a.x)) * (b.x - a.x);
      const t2 = t * t;
      const t3 = t2 * t;
      return (2 * t3 - 3 * t2 + 1) * a[k] + (t3 - 2 * t2 + t) * m0 + (-2 * t3 + 3 * t2) * b[k] + (t3 - t2) * m1;
    };
    return { beam: Math.max(0, f('beam')), deck: f('deck'), keel: f('keel'), flare: f('flare') };
  };
  const x0 = s[0].x;
  const x1 = s[s.length - 1].x;
  const rings: THREE.Vector3[][] = [];
  for (let i = 0; i <= along; i++) {
    // Closer stations towards the bow, where the hull curves most.
    const u = i / along;
    const x = x0 + (x1 - x0) * (1 - Math.pow(1 - u, 1.35));
    const c = at(x);
    const ring: THREE.Vector3[] = [];
    for (let j = -around; j <= around; j++) {
      const side = Math.sign(j);
      const v = Math.abs(j) / around;
      // From the keel round the bilge, then up the side, flaring to the deck.
      const h = Math.pow(v, 1.6);
      const bilge = Math.pow(1 - Math.pow(1 - Math.min(1, v * 1.25), 3), 0.8);
      const w = c.beam * (c.flare + (1 - c.flare) * Math.pow(h, 1.4)) * bilge;
      ring.push(v3(x, c.keel + (c.deck - c.keel) * h, side * w));
    }
    rings.push(ring);
  }
  const skin = loft(rings, { closed: false });
  const stern = rings[0];
  const cp: number[] = [];
  const ci: number[] = [];
  for (const p of stern) cp.push(p.x, p.y, p.z);
  const n = stern.length;
  for (let j = 0; j < around; j++) ci.push(j, j + 1, n - 1 - j, j + 1, n - 2 - j, n - 1 - j);
  const transom = geometry(cp, ci);
  let g = join([skin, transom]);
  // Cut along each edge in turn; above the last one the colour is the last band's.
  const top = (k: number, x: number): number => {
    const to = spec.bands[k].to;
    return typeof to === 'number' ? to : to(x);
  };
  for (let k = 0; k < spec.bands.length - 1; k++) {
    g = banded(g, (p) => p.y - top(k, p.x), [0], (p, _f, out) => {
      let i = 0;
      while (i < spec.bands.length - 1 && p.y > top(i, p.x)) i++;
      out.set(spec.bands[i].color);
    });
  }
  if (spec.bands.length === 1) tinted(g, spec.bands[0].color);
  return g;
}

/** Outline of a hull's deck edge at a share of its beam, bow last: for decks, rubbing strakes and rails. */
export function deckLine(spec: HullSpec, inset = 0, lift = 0, n = 28): { port: V3[]; starboard: V3[] } {
  const g = shipHull({ ...spec, along: n, around: 2, bands: [{ color: 0xffffff, to: 0 }] });
  const pos = g.attributes.position;
  const port: V3[] = [];
  const starboard: V3[] = [];
  for (let i = 0; i <= n; i++) {
    const a = i * 5;
    const wz = pos.getZ(a + 4);
    const k = Math.max(0, wz - inset);
    port.push([pos.getX(a), pos.getY(a) + lift, -k]);
    starboard.push([pos.getX(a + 4), pos.getY(a + 4) + lift, k]);
  }
  return { port, starboard };
}

/** Flat deck between the two sides of a deck line. */
export function deckGeo(line: { port: V3[]; starboard: V3[] }, across = 6): THREE.BufferGeometry {
  const rings = line.port.map((p, i) => {
    const q = line.starboard[i];
    return Array.from({ length: across + 1 }, (_, k) => v3(...p).lerp(v3(...q), k / across));
  });
  return loft(rings, { closed: false, flip: true });
}

// ---------------------------------------------------------------------------
// Finishing

export interface FinishOptions {
  /** Animated nodes: what hangs under them is merged in their own space. */
  joints?: Iterable<THREE.Object3D>;
  /** Nodes left as they are (lamps that change colour, beams). */
  skip?: Iterable<THREE.Object3D>;
  cast?: boolean;
  receive?: boolean;
  /** Baked contact shade: strength 0..1, size of a cell in px, and a floor height that shades like a wall. */
  shade?: number;
  cell?: number;
  floor?: number;
}

/** Outlines the inked parts, merges what never moves and bakes contact shade into the vertex colours. */
export function finish<T extends THREE.Object3D>(root: T, opts: FinishOptions = {}): T {
  root.updateMatrixWorld(true);
  const inked: THREE.Mesh[] = [];
  root.traverse((o) => {
    if (o instanceof THREE.Mesh && o.userData.ink) inked.push(o);
  });
  for (const m of inked) outlineMesh(m, m.userData.ink as number);
  shadows(root, opts.cast ?? true, opts.receive ?? false);
  mergeRigid(root, opts.joints, opts.skip);
  const strength = opts.shade ?? 0.75;
  if (strength > 0) bakeShade(root, strength, opts.cell, opts.floor);
  return root;
}

const SHADE = new THREE.Color(0x3a3550);

/**
 * Soft contact shade, cheap enough to run when a level loads. The model's
 * surface is put into a coarse voxel grid, blurred at three sizes; a vertex
 * is as dark as the grid is full a little way in front of it, so corners,
 * undersides and gaps darken and open faces stay clean.
 */
export function bakeShade(root: THREE.Object3D, strength: number, cellSize?: number, floor?: number): void {
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert();
  const list: { mesh: THREE.Mesh; m: THREE.Matrix4 }[] = [];
  const box = new THREE.Box3();
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || !(o.material instanceof ModelMaterial) || !o.visible) return;
    if (!o.material.vertexColors || !o.geometry.attributes.color || o.material.transparent) return;
    const m = inv.clone().multiply(o.matrixWorld);
    list.push({ mesh: o, m });
    o.geometry.computeBoundingBox();
    box.union(o.geometry.boundingBox!.clone().applyMatrix4(m));
  });
  if (!list.length) return;
  const size = box.getSize(v3(0, 0, 0));
  const cell = cellSize ?? Math.max(size.x, size.y, size.z) / 60;
  // Room for the widest blur to fade to nothing: samples further out are clamped to the border.
  const pad = 5;
  const nx = Math.ceil(size.x / cell) + pad * 2;
  const ny = Math.ceil(size.y / cell) + pad * 2;
  const nz = Math.ceil(size.z / cell) + pad * 2;
  const ox = box.min.x - pad * cell;
  const oy = box.min.y - pad * cell;
  const oz = box.min.z - pad * cell;
  const grid = new Float32Array(nx * ny * nz);
  const at = (i: number, j: number, k: number) => i + nx * (j + ny * k);
  const a = v3(0, 0, 0);
  const b = v3(0, 0, 0);
  const c = v3(0, 0, 0);
  for (const { mesh, m } of list) {
    const pos = mesh.geometry.attributes.position;
    const idx = mesh.geometry.index!;
    for (let t = 0; t < idx.count; t += 3) {
      a.fromBufferAttribute(pos, idx.getX(t)).applyMatrix4(m);
      b.fromBufferAttribute(pos, idx.getX(t + 1)).applyMatrix4(m).sub(a);
      c.fromBufferAttribute(pos, idx.getX(t + 2)).applyMatrix4(m).sub(a);
      const n = Math.max(1, Math.ceil(Math.max(b.length(), c.length(), b.distanceTo(c)) / (cell * 0.7)));
      for (let u = 0; u <= n; u++) {
        for (let v = 0; v <= n - u; v++) {
          const s = u / n;
          const w = v / n;
          const i = Math.floor((a.x + b.x * s + c.x * w - ox) / cell);
          const j = Math.floor((a.y + b.y * s + c.y * w - oy) / cell);
          const k = Math.floor((a.z + b.z * s + c.z * w - oz) / cell);
          grid[at(i, j, k)] = 1;
        }
      }
    }
  }
  if (floor !== undefined) {
    const j = Math.max(0, Math.min(ny - 1, Math.floor((floor - oy) / cell)));
    for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) grid[at(i, j, k)] = 1;
  }
  const levels = [
    { r: 1, d: 2.4, w: 0.42 },
    { r: 2, d: 3.6, w: 0.34 },
    { r: 4, d: 6, w: 0.24 },
  ].map((l) => ({ ...l, g: boxBlur(grid, nx, ny, nz, l.r) }));
  const sample = (g: Float32Array, x: number, y: number, z: number): number => {
    const fx = Math.min(nx - 1.001, Math.max(0, (x - ox) / cell - 0.5));
    const fy = Math.min(ny - 1.001, Math.max(0, (y - oy) / cell - 0.5));
    const fz = Math.min(nz - 1.001, Math.max(0, (z - oz) / cell - 0.5));
    const i = Math.floor(fx);
    const j = Math.floor(fy);
    const k = Math.floor(fz);
    const u = fx - i;
    const v = fy - j;
    const w = fz - k;
    const o = at(i, j, k);
    const X = 1;
    const Y = nx;
    const Z = nx * ny;
    const l = (p: number, q: number, t: number) => p + (q - p) * t;
    return l(
      l(l(g[o], g[o + X], u), l(g[o + Y], g[o + X + Y], u), v),
      l(l(g[o + Z], g[o + X + Z], u), l(g[o + Y + Z], g[o + X + Y + Z], u), v),
      w,
    );
  };
  const nm = new THREE.Matrix3();
  for (const { mesh, m } of list) {
    nm.getNormalMatrix(m);
    const pos = mesh.geometry.attributes.position;
    const nor = mesh.geometry.attributes.normal;
    const col = mesh.geometry.attributes.color as THREE.BufferAttribute;
    const surf = mesh.geometry.attributes.surf as THREE.BufferAttribute | undefined;
    for (let i = 0; i < pos.count; i++) {
      if (surf && surf.getY(i) > 0.5) continue;
      a.fromBufferAttribute(pos, i).applyMatrix4(m);
      b.fromBufferAttribute(nor, i).applyMatrix3(nm).normalize();
      let occ = 0;
      for (const l of levels) occ += l.w * Math.min(1, sample(l.g, a.x + b.x * l.d * cell, a.y + b.y * l.d * cell, a.z + b.z * l.d * cell) * 1.25);
      const k = Math.min(1, occ) * strength;
      col.setXYZ(i, col.getX(i) * (1 - k + k * SHADE.r), col.getY(i) * (1 - k + k * SHADE.g), col.getZ(i) * (1 - k + k * SHADE.b));
    }
    col.needsUpdate = true;
  }
}

/** Box blur of radius r, scaled so that a flat sheet through the box counts as full. */
function boxBlur(src: Float32Array, nx: number, ny: number, nz: number, r: number): Float32Array {
  const k = 1 / (2 * r + 1) ** 2;
  const total = src.length;
  // Along x: a sum sliding over each row.
  let cur = new Float32Array(total);
  for (let row = 0; row < total; row += nx) {
    let sum = 0;
    for (let i = 0; i < r; i++) sum += src[row + i];
    for (let i = 0; i < nx; i++) {
      if (i + r < nx) sum += src[row + i + r];
      if (i > r) sum -= src[row + i - r - 1];
      cur[row + i] = sum * k;
    }
  }
  // Along y and z the same with whole rows or layers at a time, which lie side by side in memory.
  for (const [block, len] of [
    [nx, ny],
    [nx * ny, nz],
  ]) {
    const out = new Float32Array(total);
    const sum = new Float32Array(block);
    for (let base = 0; base < total; base += block * len) {
      sum.fill(0);
      for (let i = 0; i < r; i++) for (let j = 0, o = base + i * block; j < block; j++) sum[j] += cur[o + j];
      for (let i = 0; i < len; i++) {
        const o = base + i * block;
        const add = o + r * block;
        const sub = o - (r + 1) * block;
        if (i + r < len) for (let j = 0; j < block; j++) sum[j] += cur[add + j];
        if (i > r) for (let j = 0; j < block; j++) sum[j] -= cur[sub + j];
        out.set(sum, o);
      }
    }
    cur = out;
  }
  return cur;
}

/**
 * Paints a geometry in clean bands. Triangles are cut where `field` crosses
 * the values in `cuts`, then every triangle gets one flat colour from
 * `paint` (called with its centre), so edges between colours stay sharp.
 */
export function banded(src: THREE.BufferGeometry, field: (p: THREE.Vector3) => number, cuts: number[], paint: (p: THREE.Vector3, f: number, out: THREE.Color) => void = () => {}): THREE.BufferGeometry {
  interface Corner {
    p: THREE.Vector3;
    n: THREE.Vector3;
    f: number;
  }
  if (!src.attributes.normal) src.computeVertexNormals();
  const pos = src.attributes.position;
  const nor = src.attributes.normal;
  const count = src.index ? src.index.count : pos.count;
  const corners: Corner[] = [];
  for (let i = 0; i < pos.count; i++) {
    const p = v3(pos.getX(i), pos.getY(i), pos.getZ(i));
    corners.push({ p, n: v3(nor.getX(i), nor.getY(i), nor.getZ(i)), f: field(p) });
  }
  let tris: Corner[][] = [];
  for (let i = 0; i < count; i += 3) tris.push([0, 1, 2].map((k) => corners[src.index ? src.index.getX(i + k) : i + k]));
  for (const x of cuts) {
    const out: Corner[][] = [];
    for (const t of tris) {
      const s = t.map((v) => (Math.abs(v.f - x) < 1e-4 ? 0 : v.f - x));
      if (!s.some((v) => v > 0) || !s.some((v) => v < 0)) {
        out.push(t);
        continue;
      }
      // Walk round the triangle once per side, cutting the edges that cross.
      const mid = t.map((a, k) => {
        const l = (k + 1) % 3;
        if (s[k] * s[l] >= 0) return null;
        const b = t[l];
        const q = s[k] / (s[k] - s[l]);
        return { p: a.p.clone().lerp(b.p, q), n: a.n.clone().lerp(b.n, q).normalize(), f: x };
      });
      for (const side of [1, -1]) {
        const poly: Corner[] = [];
        for (let k = 0; k < 3; k++) {
          if (s[k] * side >= 0) poly.push(t[k]);
          const m = mid[k];
          if (m) poly.push(m);
        }
        for (let k = 1; k + 1 < poly.length; k++) out.push([poly[0], poly[k], poly[k + 1]]);
      }
    }
    tris = out;
  }
  // Corners with the same place, normal and colour are stored once.
  const P: number[] = [];
  const N: number[] = [];
  const C: number[] = [];
  const I: number[] = [];
  const seen = new Map<Corner, Map<number, number>>();
  const c = new THREE.Color();
  for (const t of tris) {
    const m = v3(0, 0, 0).add(t[0].p).add(t[1].p).add(t[2].p).divideScalar(3);
    paint(m, field(m), c);
    const hex = c.getHex();
    for (const v of t) {
      let byColor = seen.get(v);
      if (!byColor) seen.set(v, (byColor = new Map()));
      let id = byColor.get(hex);
      if (id === undefined) {
        id = P.length / 3;
        byColor.set(hex, id);
        P.push(v.p.x, v.p.y, v.p.z);
        N.push(v.n.x, v.n.y, v.n.z);
        C.push(c.r, c.g, c.b);
      }
      I.push(id);
    }
  }
  const g = geometry(P, I, N);
  g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  return g;
}
