import * as THREE from 'three';
import type { Island } from '../sim/island';

/**
 * Things painted on the ground: flat shapes laid over the slopes, a finger's
 * breadth above the terrain, with texture coordinates from 0 to 1.
 */

/** A disc round (x, z). `turn` turns the picture on it. */
export function drapedDisc(island: Island, x: number, z: number, radius: number, turn = 0, lift = 0.7): THREE.BufferGeometry {
  const RINGS = 7;
  const SEGS = 40;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= RINGS; i++) {
    const r = (i / RINGS) * radius;
    for (let j = 0; j <= SEGS; j++) {
      const a = (j / SEGS) * Math.PI * 2;
      const px = x + Math.cos(a) * r;
      const pz = z + Math.sin(a) * r;
      pos.push(px, island.surfaceAt(px, pz).height + lift, pz);
      uv.push(0.5 + (Math.cos(a - turn) * i) / RINGS / 2, 0.5 - (Math.sin(a - turn) * i) / RINGS / 2);
      if (i < RINGS && j < SEGS) {
        const k = i * (SEGS + 1) + j;
        idx.push(k, k + 1, k + SEGS + 1, k + 1, k + SEGS + 2, k + SEGS + 1);
      }
    }
  }
  return finished(pos, uv, idx);
}

/** A strip along a line of points: roads and streams. v runs along it in lengths of `tile`. */
export function drapedStrip(island: Island, path: [number, number][], width: number | ((t: number) => number), lift = 0.8, tile = width): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(path.map(([x, z]) => new THREE.Vector3(x, 0, z)));
  const length = curve.getLength();
  const n = Math.max(4, Math.ceil(length / 7));
  const ACROSS = 6;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const t = new THREE.Vector3();
  for (let i = 0; i <= n; i++) {
    const c = curve.getPointAt(i / n);
    curve.getTangentAt(i / n, t);
    const w = typeof width === 'number' ? width : width(i / n);
    for (let j = 0; j <= ACROSS; j++) {
      const o = (j / ACROSS - 0.5) * w;
      const px = c.x - t.z * o;
      const pz = c.z + t.x * o;
      pos.push(px, island.terrainHeight(px, pz) + lift, pz);
      uv.push(j / ACROSS, ((i / n) * length) / (typeof tile === 'number' ? tile : 40));
      if (i < n && j < ACROSS) {
        const k = i * (ACROSS + 1) + j;
        idx.push(k, k + 1, k + ACROSS + 1, k + 1, k + ACROSS + 2, k + ACROSS + 1);
      }
    }
  }
  return finished(pos, uv, idx);
}

function finished(pos: number[], uv: number[], idx: number[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  // Whichever way the line runs, it is seen from above.
  const nor = g.attributes.normal;
  let up = 0;
  for (let i = 0; i < nor.count; i++) up += nor.getY(i);
  if (up < 0) {
    for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
    g.setIndex(idx);
    g.computeVertexNormals();
  }
  return g;
}

/** A picture drawn on a canvas, as a texture for the ground. */
export function painted(size: number, draw: (c: CanvasRenderingContext2D, size: number) => void): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  draw(canvas.getContext('2d')!, size);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Paint on the ground: lit like it, and drawn over it. */
export function paintMaterial(map: THREE.Texture, opacity = 1): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial({ map, transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  m.userData.own = true;
  m.addEventListener('dispose', () => map.dispose());
  return m;
}

/** Worn paint: bites little holes out of what was drawn, more towards the outside. */
export function wear(c: CanvasRenderingContext2D, size: number, holes: number, seed = 1): void {
  let s = seed;
  const rand = () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
  c.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < holes; i++) {
    const x = rand() * size;
    const y = rand() * size;
    c.globalAlpha = 0.25 + rand() * 0.6;
    c.beginPath();
    c.ellipse(x, y, (0.004 + rand() * 0.014) * size, (0.003 + rand() * 0.007) * size, rand() * 3, 0, Math.PI * 2);
    c.fill();
  }
  c.globalAlpha = 1;
  c.globalCompositeOperation = 'source-over';
}
