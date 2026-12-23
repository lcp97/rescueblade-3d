import * as THREE from 'three';
import type { CargoKind } from '../../sim/level';
import { block, boxes, CHROME, finish, hoop, ink, join, LAMP, METAL, PAINT, part, place, repeat, rodGeo, SATIN, tinted, torus, tube, V3 } from '../kit';
import { buildCrate } from './coast';

/** What the air lift carries on the cable, and where it goes: loads, the piers of the bridge, the pallet they stand on. */

const T = tinted;
const STEEL = 0xaab0ba;
const DARK = 0x2a2d38;
const YELLOW = 0xf6b81c;
const ORANGE = 0xf0642d;
const WHITE = 0xf4f5f2;
const RED = 0xd8322b;

/** Four slings from the corners up to a ring at height `y`. */
function slings(b: THREE.BufferGeometry[], x: number, z: number, from: number, y: number): void {
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      b.push(T(rodGeo([sx * x, from, sz * z], [0, y, 0], 0.32, 6), 0xd9d2bd));
      b.push(T(new THREE.SphereGeometry(0.75, 8, 6).translate(sx * x, from, sz * z), DARK, METAL));
    }
  }
  b.push(T(torus(1.5, 0.42, 16, 8).translate(0, y + 1.1, 0), ORANGE, PAINT));
}

/** A load with its foot at y = 0 (see LOADS in sim/missions/cargo.ts for the sizes). */
export function buildLoad(kind: CargoKind): THREE.Group {
  const root = new THREE.Group();
  const b: THREE.BufferGeometry[] = [];
  if (kind === 'crate') {
    const crate = buildCrate(19);
    crate.position.y = 10.4;
    root.add(crate);
    // Two straps round it, and skids underneath.
    for (const x of [-5, 5]) b.push(T(block(1.7, 19.9, 20, 0.2).translate(x, 10.4, 0), 0x2f6fb5, { tex: 'cloth' }));
    for (const z of [-6, 6]) b.push(T(block(19, 1.4, 2.4, 0.3).translate(0, 0.7, z), 0x8a6238));
    slings(b, 9, 9, 20, 28);
  } else if (kind === 'medicine') {
    // An insulated box in two halves, with a red cross on every side.
    root.add(ink(part(block(21, 15, 17, 1.6, Infinity, 3).translate(0, 9.2, 0), WHITE, PAINT), 0.45));
    b.push(T(block(21.5, 1.2, 17.5, 0.4).translate(0, 11.6, 0), 0x9fb4c8, METAL));
    for (const x of [-7, 0, 7]) b.push(T(block(2, 3, 0.8, 0.25).translate(x, 11.6, 8.9), STEEL, CHROME));
    const cross = (m: THREE.Matrix4) => {
      b.push(T(block(6.2, 2.1, 0.5, 0.12), RED, PAINT).applyMatrix4(m), T(block(2.1, 6.2, 0.5, 0.12), RED, PAINT).applyMatrix4(m));
    };
    cross(place(-0, 6.6, 8.65));
    cross(place(0, 6.6, -8.65));
    cross(place(10.65, 7, 0, 0, Math.PI / 2));
    cross(place(-10.65, 7, 0, 0, Math.PI / 2));
    cross(place(0, 16.8, 0, -Math.PI / 2, 0, 0, 1.25));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (const y of [2.8, 15.6]) b.push(T(block(3, 2.6, 3, 0.8).translate(sx * 9.6, y, sz * 7.6), 0xf0a23a, PAINT));
    for (const z of [-5, 5]) b.push(T(block(20, 1.6, 2.6, 0.3).translate(0, 0.8, z), DARK));
    slings(b, 9.6, 7.6, 17, 26);
  } else if (kind === 'generator') {
    // A diesel set on its skid: canopy with louvres, radiator, exhaust and a control panel that is lit.
    root.add(ink(part(block(30, 14, 15, 1.4, Infinity, 2).translate(0, 10.6, 0), YELLOW, PAINT), 0.45));
    b.push(T(block(34, 3, 16.5, 0.5).translate(0, 1.7, 0), DARK, PAINT));
    for (const z of [-7.7, 7.7]) {
      for (let k = 0; k < 6; k++) b.push(T(block(9, 0.7, 0.8, 0.15).rotateX(z > 0 ? 0.5 : -0.5).translate(6, 6.6 + k * 1.5, z), 0x3a3d47, METAL));
      b.push(T(block(9.4, 9.6, 0.4, 0.3).translate(-6.4, 10.4, z), 0xe2a512, PAINT), T(block(1.8, 0.7, 0.8, 0.15).translate(-3.4, 10.4, z), DARK));
    }
    for (let k = 0; k < 7; k++) b.push(T(block(0.6, 9.5, 1.1, 0.15).translate(15.2, 10.4, -6 + k * 2), 0x3a3d47, METAL));
    b.push(T(tube([[9, 17.4, 3.6], [9, 21, 3.6], [10.6, 22, 3.6], [13, 22, 3.6]], 1.2, 12, 10), STEEL, METAL), T(new THREE.CylinderGeometry(2.4, 2.4, 7, 14).rotateZ(Math.PI / 2).translate(3, 18.9, 3.6), 0x767c88, METAL));
    b.push(T(block(0.7, 7, 9, 0.3).translate(-15.2, 11.4, 0), 0x454a57, PAINT));
    for (const [y, z, c] of [[13.4, -2.6, 0x7dff6a], [13.4, 0, 0xffd23f], [13.4, 2.6, 0xff5a48]] as [number, number, number][]) b.push(T(new THREE.SphereGeometry(0.7, 8, 6).translate(-15.7, y, z), c, LAMP));
    b.push(T(block(0.4, 2.6, 5.4, 0.1).translate(-15.6, 10, 0), 0x9fe8ff, LAMP));
    for (const sx of [-1, 1]) for (const s of [0, 1, 2]) b.push(T(block(1.6, 3, 0.4, 0.05).rotateZ(-0.6).translate(sx * 13 - s * 2.6 * sx, 1.7, 8.3), s % 2 ? DARK : YELLOW));
    slings(b, 15, 7, 17.6, 29);
  } else {
    root.add(buildBridge(b));
    slings(b, 26, 9, 7.6, 34);
  }
  root.add(part(join(b), 0xffffff));
  return finish(root, { shade: 0.6 });
}

/** The bridge section: planks on two steel beams, with a curb on each side. 92 long, 26 wide, 9 high. */
function buildBridge(b: THREE.BufferGeometry[]): THREE.Mesh {
  const tones = [0xb98a55, 0xa97a47, 0xc59661, 0xb07f4b];
  for (let k = 0; k < 23; k++) b.push(T(block(3.7, 1.5, 25 + ((k * 7) % 3) * 0.5, 0.25).translate(-44 + k * 4, 6.2, 0), tones[(k * 5) % 4]));
  for (const z of [-8.5, 8.5]) {
    b.push(T(block(91, 1, 4.2, 0.2).translate(0, 5, z), RED, PAINT), T(block(91, 4, 1.1, 0.2).translate(0, 2.8, z), RED, PAINT), T(block(91, 1, 4.2, 0.2).translate(0, 0.5, z), RED, PAINT));
  }
  for (let k = 0; k < 6; k++) b.push(T(block(1.2, 3.4, 17, 0.2).translate(-38 + k * 15.2, 2.7, 0), 0xb02a24, PAINT));
  for (const z of [-12.2, 12.2]) for (let k = 0; k < 8; k++) b.push(T(block(2.2, 1.3, 2, 0.2).translate(-42 + k * 12, 7.5, z), 0x8f6539));
  return ink(boxes([[0, 8.7, -12.2, 91, 1.3, 1.6], [0, 8.7, 12.2, 91, 1.3, 1.6]], WHITE, SATIN, 0.3), 0.3);
}

/** One stone pier of the bridge, `h` high, with a step for the section to lie on. The gap is towards +x. */
export function buildPier(h: number): THREE.Group {
  const root = new THREE.Group();
  const b: THREE.BufferGeometry[] = [];
  const stones = [0xa79c8a, 0x9a8f7d, 0xb3a896, 0x8f8574];
  const depth = 26;
  let k = 0;
  for (let y = -depth; y < h - 1; y += 5) {
    const shift = (Math.round(y / 5) & 1) * 4;
    for (let z = -18 + shift; z < 18; z += 9) {
      const w = Math.min(9, 18 - z);
      b.push(T(block(14 + ((k * 5) % 3) * 0.6, 4.8, w - 0.3, 0.7).translate(0, y + 2.5, z + w / 2), stones[(k++ * 7) % 4], { tex: 'bareRock' }));
    }
  }
  b.push(T(block(16, 2.2, 38, 0.6).translate(0, h - 1.1, 0), 0xc4baa6, { tex: 'concrete' }));
  // Two posts with lamps, so it is found in poor light.
  for (const z of [-17.5, 17.5]) {
    b.push(T(block(3, 13, 3, 0.4).translate(-5, h + 6, z), 0xc4baa6, { tex: 'concrete' }));
    b.push(T(new THREE.SphereGeometry(1.5, 10, 8).translate(-5, h + 14, z), 0xffe28a, LAMP));
  }
  root.add(part(join(b), 0xffffff));
  return finish(root, { receive: true });
}

/** The pallet a load waits on: planks, and a striped edge. */
export function buildPallet(half: number, deep: number): THREE.Group {
  const root = new THREE.Group();
  const b: THREE.BufferGeometry[] = [];
  const n = Math.round((half * 2 + 10) / 5);
  for (let k = 0; k < n; k++) b.push(T(block(4.4, 0.9, deep * 2 + 8, 0.2).translate(-half - 2.6 + k * 5, 0.2, 0), k % 2 ? 0x9b7a50 : 0xab8a5e));
  root.add(part(join(b), 0xffffff));
  return finish(root, { receive: true, shade: 0.4 });
}

/** Bits of a load that broke. */
export function buildBroken(kind: CargoKind): THREE.Group {
  const root = new THREE.Group();
  const main = { crate: 0xbb8a52, medicine: WHITE, generator: YELLOW, bridge: 0xb98a55 }[kind];
  const list: V3[] = [[-9, 1, 3], [6, 1.4, -8], [11, 0.8, 7], [-3, 1.6, -4], [2, 1, 10], [-12, 0.7, -7], [0, 2.2, 1]];
  const b = list.map(([x, y, z], i) => T(block(9 - (i % 3) * 2, 1.4 + (i % 2), 5 + (i % 4), 0.3).applyMatrix4(place(x, y, z, i * 0.4, i * 1.9, i % 2 ? 0.5 : -0.3)), i % 3 === 2 ? DARK : main));
  b.push(...[hoop(3, 0.4, 16, 6).translate(7, 0.7, 2)].map((g) => T(g, STEEL, METAL)));
  b.push(repeat(T(block(1.5, 0.6, 1.5, 0.2), main), list.map(([x, , z], i) => place(-x * 1.4, 0.4, z * 1.5 - 3, 0, i))));
  root.add(part(join(b), 0xffffff));
  return finish(root, { receive: true, shade: 0.4 });
}
