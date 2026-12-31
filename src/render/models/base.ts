import * as THREE from 'three';
import { rng } from '../../sim/island';
import { ball, banded, block, CHROME, ease, finish, GLASS, hoop, ink, invert, join, LAMP, lathe, loft, METAL, PAINT, part, place, plate, railing, rodGeo, SATIN, shade, surfaced, tinted, torus, tube, v3, V3 } from '../kit';
import { ModelMaterial, toonUnique } from '../toon';
import { buildBarrel, buildCrate } from './coast';

/** The rescue base: helipads and the Rescue Control building with its yard. */

const T = tinted;
const ORANGE = 0xf0642d;
const WHITE = 0xfbf6ea;
const WALL = 0xf1ebdc;
const TEAL = 0x2c7a82;
const NAVY = 0x24365e;
const DARK = 0x2a2d38;

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function textureOf(c: HTMLCanvasElement): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Painted surface of a pad: asphalt slabs, the landing circle, the H, and the wear of many landings. */
function padTexture(isBase: boolean): THREE.CanvasTexture {
  const [c, g] = canvas(1024, 1024);
  const rand = rng(isBase ? 5 : 6);
  g.fillStyle = '#565c69';
  g.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 5000; i++) {
    const v = rand();
    g.fillStyle = v < 0.5 ? `rgba(255,255,255,${rand() * 0.06})` : `rgba(20,20,30,${rand() * 0.09})`;
    g.fillRect(rand() * 1024, rand() * 1024, 2 + rand() * 5, 2 + rand() * 5);
  }
  // Slabs in slightly different greys, with joints between them.
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) {
      g.fillStyle = rand() < 0.5 ? `rgba(255,255,255,${rand() * 0.05})` : `rgba(0,0,0,${rand() * 0.07})`;
      g.fillRect(i * 256, j * 256, 256, 256);
    }
  }
  g.strokeStyle = 'rgba(25,27,36,0.55)';
  g.lineWidth = 4;
  for (let i = 1; i < 4; i++) {
    g.beginPath();
    g.moveTo(i * 256, 0);
    g.lineTo(i * 256, 1024);
    g.moveTo(0, i * 256);
    g.lineTo(1024, i * 256);
    g.stroke();
  }
  const ring = (r: number, w: number, color: string) => {
    g.strokeStyle = color;
    g.lineWidth = w;
    g.beginPath();
    g.arc(512, 512, r, 0, Math.PI * 2);
    g.stroke();
  };
  ring(492, 26, isBase ? '#f0642d' : '#fbf6ea');
  // Hatched edge band.
  g.save();
  g.lineWidth = 26;
  g.setLineDash([64, 64.8]);
  g.strokeStyle = isBase ? '#fbf6ea' : '#ffc52e';
  g.beginPath();
  g.arc(512, 512, 492, 0, Math.PI * 2);
  g.stroke();
  g.restore();
  ring(372, 46, isBase ? '#f0642d' : '#ffc52e');
  ring(343, 7, '#fbf6ea');
  ring(401, 7, '#fbf6ea');
  // The H with a dark keyline.
  const H = (grow: number, color: string) => {
    g.fillStyle = color;
    g.fillRect(352 - grow, 312 - grow, 96 + grow * 2, 400 + grow * 2);
    g.fillRect(576 - grow, 312 - grow, 96 + grow * 2, 400 + grow * 2);
    g.fillRect(400, 464 - grow, 224, 96 + grow * 2);
  };
  H(12, '#2a3246');
  H(0, '#ffffff');
  g.fillStyle = '#fbf6ea';
  g.font = '900 54px "Trebuchet MS", Arial, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const words = isBase ? ['RESCUE', 'CONTROL'] : ['LAND', 'HERE'];
  words.forEach((word, k) => {
    // Lettering bent along the ring.
    const mid = k ? Math.PI / 2 : -Math.PI / 2;
    [...word].forEach((ch, i) => {
      const a = mid + (k ? -1 : 1) * (i - (word.length - 1) / 2) * 0.105;
      g.save();
      g.translate(512 + Math.cos(a) * 442, 512 + Math.sin(a) * 442);
      g.rotate(a + (k ? -Math.PI / 2 : Math.PI / 2));
      g.fillText(ch, 0, 0);
      g.restore();
    });
  });
  // Skid scuffs across the middle, and soot.
  g.lineCap = 'round';
  for (let i = 0; i < 26; i++) {
    const x = 400 + (rand() - 0.5) * 60 + (i % 2) * 210;
    const y = 400 + rand() * 230;
    g.strokeStyle = `rgba(30,30,38,${0.06 + rand() * 0.12})`;
    g.lineWidth = 5 + rand() * 8;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + (rand() - 0.5) * 40, y + 60 + rand() * 120);
    g.stroke();
  }
  for (let i = 0; i < 900; i++) {
    g.fillStyle = `rgba(86,92,105,${rand() * 0.5})`;
    const a = rand() * Math.PI * 2;
    const r = 120 + rand() * 300;
    g.fillRect(512 + Math.cos(a) * r, 512 + Math.sin(a) * r, 2 + rand() * 6, 2 + rand() * 6);
  }
  return textureOf(c);
}

export interface PadModel {
  root: THREE.Group;
  lights: THREE.Mesh[];
  /** Windsock pivot at the top of its pole (base pad only): yaw it into the wind, droop it when calm. */
  sock: THREE.Object3D | null;
}

/** Helipad: a painted deck on a concrete drum with a safety net and edge lights. Top at y = 0. */
export function buildHelipad(radius: number, isBase: boolean): PadModel {
  const root = new THREE.Group();
  const drum = lathe([[radius + 6, -14], [radius + 5, -6.6], [radius + 4.4, -6], [radius + 1.6, -5.4], [radius + 1.4, -1.6], [radius + 2.2, -1.2], [radius + 2.2, -0.2], [radius + 1.6, 0.2], [radius - 1, 0.25]], 64, 25);
  shade(drum, (p, _n, o) => o.set(p.y > -1.3 ? 0xdfdccf : 0xb9b5a8).multiplyScalar(0.94 + 0.06 * Math.sin(Math.atan2(p.x, p.z) * 32)));
  root.add(ink(part(drum, 0xffffff, { tex: 'concrete' }), 1));
  const top = new THREE.Mesh(new THREE.CircleGeometry(radius - 0.6, 64), new ModelMaterial({ map: padTexture(isBase) }, { tex: 'asphalt' }));
  top.rotation.x = -Math.PI / 2;
  top.position.y = 0.3;
  top.receiveShadow = true;
  const lights: THREE.Mesh[] = [];
  const bits: THREE.BufferGeometry[] = [];
  const n = 10;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const x = Math.cos(a) * (radius + 2);
    const z = Math.sin(a) * (radius + 2);
    const l = new THREE.Mesh(new THREE.SphereGeometry(2, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), toonUnique(0xffd23f));
    l.position.set(x, 1.1, z);
    root.add(l);
    lights.push(l);
    bits.push(T(lathe([[3, -0.4], [3, 0.5], [2.5, 1.1], [0, 1.1]], 14).translate(x, 0, z), DARK, METAL));
  }
  // Safety net leaning out from the edge: frame tubes with a mesh of cord.
  const m = 40;
  const P = (k: number, t: number): V3 => {
    const a = ((k + 0.5) / m) * Math.PI * 2;
    const r = radius + 4.6 + t * 5.6;
    return [Math.cos(a) * r, -3.2 + t * 2.4, Math.sin(a) * r];
  };
  const net: THREE.BufferGeometry[] = [];
  for (let k = 0; k < m; k++) {
    net.push(T(rodGeo(P(k, -0.5), P(k, 1), 0.32, 5), 0xf0b92a));
    net.push(T(rodGeo(P(k, 1), P(k + 1, 1), 0.36, 5), 0xf0b92a));
    for (const t of [0.33, 0.66]) net.push(T(rodGeo(P(k, t), P(k + 1, t), 0.13, 3), 0x4a5160));
    net.push(T(rodGeo(P(k, 0), P(k + 1, 1), 0.13, 3), 0x4a5160), T(rodGeo(P(k + 1, 0), P(k, 1), 0.13, 3), 0x4a5160));
  }
  let sock: THREE.Group | null = null;
  if (isBase) {
    // Steps up to the deck.
    for (let k = 0; k < 4; k++) bits.push(T(block(3.2, 1.8, 13, 0.3).translate(-radius - 5.4 - k * 2.8, -1.4 - k * 1.7, 0), 0xcfcabb, { tex: 'concrete' }));
    bits.push(T(lathe([[3, -6], [3, -3.4], [1.4, -2.6], [0.85, 0], [0.6, 30.4], [0, 30.6]], 12).translate(radius + 10, 0, 0), WHITE, PAINT));
    for (const y of [9, 16, 23]) bits.push(T(new THREE.CylinderGeometry(0.88, 0.88, 3, 12).translate(radius + 10, y, 0), ORANGE, PAINT));
    bits.push(T(ball(1.1, 10, 8).translate(radius + 10, 32.4, 0), 0xff4a3a, LAMP));
    // Windsock along +x from its pivot: hoop, tapering cloth with ripples.
    sock = new THREE.Group();
    sock.position.set(radius + 10, 31, 0);
    const cloth: THREE.BufferGeometry[] = [];
    const ring = (i: number) => {
      const t = i / 15;
      const r = 3.9 * (1 - 0.52 * t) * (1 + 0.035 * Math.sin(i * 2.1));
      return Array.from({ length: 16 }, (_, j) => v3(1 + t * 17, Math.cos((j / 16) * Math.PI * 2) * r - t * t * 0.8, Math.sin((j / 16) * Math.PI * 2) * r + 0.35 * Math.sin(i * 0.9) * t));
    };
    for (let b = 0; b < 5; b++) cloth.push(T(loft([0, 1, 2, 3].map((k) => ring(b * 3 + k)), { flip: true }), b % 2 ? WHITE : ORANGE, { tex: 'canvas' }));
    sock.add(part(join(cloth), 0xffffff, { side: THREE.DoubleSide } as object));
    const frame = [T(torus(3.95, 0.24, 20, 5).rotateY(Math.PI / 2).translate(1, 0, 0), DARK, METAL), T(rodGeo([0, -3.9, 0], [0, 3.9, 0], 0.3, 6), DARK, METAL)];
    for (const y of [-3.9, 3.9]) frame.push(T(rodGeo([0, y, 0], [1, y, 0], 0.24, 5), DARK, METAL));
    sock.add(part(join(frame), 0xffffff));
    root.add(sock);
  }
  root.add(part(join([...bits, ...net]), 0xffffff));
  finish(root, { joints: sock ? [sock] : [], skip: lights, receive: true, shade: 0.5, cell: 2.4 });
  // Too small for a shadow anybody would miss, and each is a mesh of its own.
  for (const l of lights) l.castShadow = false;
  root.add(top);
  return { root, lights, sock };
}

function signTexture(): THREE.CanvasTexture {
  const [c, g] = canvas(1024, 256);
  g.fillStyle = '#24365e';
  g.fillRect(0, 0, 1024, 256);
  g.fillStyle = '#f0642d';
  g.fillRect(0, 0, 250, 256);
  g.strokeStyle = '#fbf6ea';
  g.lineWidth = 12;
  g.strokeRect(10, 10, 1004, 236);
  // Lifebuoy badge with a cross.
  g.lineWidth = 34;
  g.beginPath();
  g.arc(130, 128, 72, 0, Math.PI * 2);
  g.stroke();
  g.fillStyle = '#fbf6ea';
  g.fillRect(114, 88, 32, 80);
  g.fillRect(90, 112, 80, 32);
  g.font = '900 104px "Trebuchet MS", Arial, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('RESCUE', 635, 78, 720);
  g.fillText('CONTROL', 635, 182, 720);
  return textureOf(c);
}

/** A wall of the building in its own frame: x along the wall, y up, z out of it. */
interface Wall {
  m: THREE.Matrix4;
  half: number;
}

/** Glazed opening: frame, recessed glass, mullions and sill. Origin at its middle, on the wall plane. */
function glazing(w: number, h: number, cols: number, lit = false): THREE.BufferGeometry[] {
  const out = [
    T(block(w + 1.6, h + 1.6, 1.2, 0.3), WHITE),
    T(block(w, h, 1.5, 0.05), lit ? 0xffdf9a : 0x3a7291, lit ? { gloss: 0.5, glow: 0.35 } : GLASS),
    T(block(w + 2.6, 0.9, 2.4, 0.25).translate(0, -h / 2 - 1, 0.4), 0xd3cdbd),
  ];
  for (let k = 1; k < cols; k++) out.push(T(block(0.5, h, 1.9, 0.1).translate(-w / 2 + (w * k) / cols, 0, 0), WHITE));
  return out;
}

/** Rescue four-wheel-drive parked in the yard, nose along +x, wheels on y = 0. */
export function buildTruck(): THREE.Group {
  const root = new THREE.Group();
  const side: [number, number][] = [[-14, 4], [14, 4], [14.6, 5.2], [14.2, 9], [13, 10], [6.2, 10.8], [2.4, 17.2], [1.4, 17.8], [-12.6, 17.8], [-13.8, 17], [-14.2, 10]];
  const shell = plate(side, 13, 0.9, 1);
  root.add(ink(part(shell, ORANGE, PAINT), 0.45));
  const b: THREE.BufferGeometry[] = [];
  b.push(T(block(28.6, 2, 13.3, 0.4).translate(0, 8.4, 0), WHITE, PAINT), T(block(28.7, 0.7, 13.4, 0.2).translate(0, 7, 0), NAVY, PAINT));
  for (const s of [-1, 1]) {
    const z = s * 6.4;
    b.push(T(plate([[1.8, 11.2], [5, 11.2], [2, 16.2], [1.8, 16.2]], 0.7, 0.1).translate(0, 0, z), 0x3a7291, GLASS));
    for (const [x, w] of [[-1.6, 5.4], [-8.8, 6.6]]) b.push(T(block(w, 4.6, 0.7, 0.3).translate(x, 13.8, z), 0x3a7291, GLASS));
    for (const x of [1.4, -4.8, -13]) b.push(T(block(0.22, 10.4, 0.3, 0.05).translate(x, 10.2, s * 6.62), 0x8f3414));
    for (const x of [-0.4, -6]) b.push(T(block(1.8, 0.5, 0.5, 0.2).translate(x, 10.4, s * 6.7), DARK, METAL));
    b.push(T(block(1, 1.4, 1.8, 0.3).translate(3.6, 11.6, s * 7.4), DARK));
    for (const x of [-9, 8.6]) {
      // Wheel arches, tyres and hubs.
      b.push(T(torus(3.9, 0.8, 16, 6, Math.PI).translate(x, 3.6, s * 6.3), DARK));
      b.push(T(lathe([[1.6, -1.5], [3, -1.5], [3.5, -1], [3.5, 1], [3, 1.5], [1.6, 1.5]], 20).rotateX(Math.PI / 2).translate(x, 3.5, s * 5.9), 0x23252c));
      b.push(T(lathe([[1.9, 0.9], [1.7, 1.4], [0.8, 1.2], [0.6, 1.7], [0, 1.8]], 14).rotateX((s * Math.PI) / 2).translate(x, 3.5, s * 5.9), 0xd5dae2, CHROME));
    }
  }
  b.push(T(plate([[6, 11.2], [6.5, 11.4], [2.9, 17], [2.4, 16.8]], 11, 0.1), 0x3a7291, GLASS));
  b.push(T(block(0.7, 3.6, 7.6, 0.2).translate(14.5, 7, 0), DARK, METAL), T(block(2, 1.8, 13.6, 0.6).translate(14.8, 4.6, 0), 0xd5dae2, CHROME), T(block(1.6, 1.8, 13.4, 0.5).translate(-14.6, 4.6, 0), 0xd5dae2, CHROME));
  for (const s of [-1, 1]) b.push(T(new THREE.CylinderGeometry(1.2, 1.2, 0.6, 14).rotateZ(Math.PI / 2).translate(14.8, 7.6, s * 5), 0xfff6d0, { gloss: 0.6, glow: 0.4 }), T(block(0.5, 2, 1.4, 0.2).translate(-14.4, 8.2, s * 5.4), 0xd8262b, { gloss: 0.6 }));
  // Roof rack with a light bar and a surfboard-like stretcher.
  b.push(T(block(2, 1.4, 9, 0.5).translate(-0.6, 18.6, 0), 0x3fa0ff, { gloss: 0.6, glow: 0.5 }), T(block(2.1, 1.5, 2, 0.3).translate(-0.6, 18.6, 0), WHITE));
  for (const x of [-4, -8, -12]) b.push(T(rodGeo([x, 18.6, -6], [x, 18.6, 6], 0.25, 5), DARK, METAL));
  for (const z of [-6, 6]) b.push(T(rodGeo([-3, 18.8, z], [-13, 18.8, z], 0.25, 5), DARK, METAL));
  b.push(T(new THREE.CapsuleGeometry(1.6, 8.4, 5, 12).rotateZ(Math.PI / 2).scale(1, 0.4, 1).translate(-8, 19.4, 2), 0xffd23f, PAINT));
  b.push(T(lathe([[1.4, -1], [2.7, -1], [3.1, -0.6], [3.1, 0.6], [2.7, 1], [1.4, 1]], 18).rotateZ(Math.PI / 2).translate(-15.4, 9.6, 0), 0x23252c));
  root.add(part(join(b), 0xffffff));
  return root;
}

/** Rescue Control HQ (scenery 1 and 2 of the original map). Footprint 2*hw x 2*hd, origin on the ground. */
export function buildHQ(hw: number, hd: number, height: number): THREE.Group {
  const root = new THREE.Group();
  const roof = height - 30;
  const list: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, m?: THREE.Matrix4) => list.push(m ? g.applyMatrix4(m) : g);

  // Massing: a stone plinth, the main block, floor bands and a parapet.
  root.add(ink(part(block(hw * 2, roof, hd * 2, 2.2, 12).translate(0, roof / 2, 0), WALL, { tex: 'plaster' }), 1));
  add(T(block(hw * 2 + 3, 9, hd * 2 + 3, 0.8, 12).translate(0, 2.5, 0), 0xa9a392, { tex: 'concrete' }));
  add(T(block(hw * 2 + 3.4, 1.4, hd * 2 + 3.4, 0.5, 14).translate(0, 7.6, 0), 0xc9c3b2));
  const floor = (roof - 32) / 2;
  const y1 = 31;
  const y2 = y1 + floor;
  for (const y of [y1, y2]) {
    add(T(block(hw * 2 + 3, 3.2, hd * 2 + 3, 0.7, 14).translate(0, y, 0), TEAL, SATIN));
    add(T(block(hw * 2 + 3.6, 0.9, hd * 2 + 3.6, 0.3, 14).translate(0, y + 2, 0), WHITE));
  }
  add(T(block(hw * 2 + 4, 4.4, hd * 2 + 4, 1, 14).translate(0, roof - 0.6, 0), ORANGE, SATIN));
  add(T(block(hw * 2 + 5, 1.1, hd * 2 + 5, 0.4, 14).translate(0, roof + 2, 0), WHITE));
  // Roof: gravel with a walkway.
  add(T(new THREE.BoxGeometry(hw * 2 + 2, 0.8, hd * 2 + 2).translate(0, roof + 2.4, 0), 0xb7b2a4, { tex: 'gravel' }));
  const top = roof + 2.8;
  add(T(block(hw * 1.1, 0.5, 9, 0.2).translate(hw * 0.38, top + 0.1, 2), 0x8f8b80));

  const walls: Wall[] = [
    { m: place(0, 0, hd, 0, 0), half: hw },
    { m: place(hw, 0, 0, 0, Math.PI / 2), half: hd },
    { m: place(0, 0, -hd, 0, Math.PI), half: hw },
    { m: place(-hw, 0, 0, 0, -Math.PI / 2), half: hd },
  ];
  const rand = rng(12);
  walls.forEach(({ m, half }, w) => {
    const bays = Math.round((half * 2) / 19);
    const bw = (half * 2 - 6) / bays;
    for (let k = 0; k <= bays; k++) add(T(block(2.2, roof - 10, 2.6, 0.5).translate(-half + 3 + bw * k, (roof + 8) / 2 - 1, 0.5), 0xe3dccb, { tex: 'plaster' }), m);
    for (let k = 0; k < bays; k++) {
      const x = -half + 3 + bw * (k + 0.5);
      for (const [f, y] of [[0, y1 + floor / 2 + 1.4], [1, y2 + floor / 2 + 0.4]] as const) {
        // The sign takes the middle bays of the top floor on the front.
        if (w === 0 && f === 1 && k >= 2) continue;
        for (const g of glazing(bw - 5.6, floor - 11, 3, rand() < 0.22)) add(g.translate(x, y, 0.3), m);
        if (f === 0) add(T(plate([[0, 0], [3.4, -1.1], [3.4, -1.7], [0, -0.7]], bw - 3.4, 0.05).rotateY(-Math.PI / 2).translate(x, y + floor / 2 - 3.6, 0.6), TEAL, SATIN), m);
      }
      if (w > 0 && !(w === 1 && k === 1)) for (const g of glazing(bw - 7, 9, 2)) add(g.translate(x, 20, 0.3), m);
    }
  });
  // Front, ground floor: glass entrance under a canopy, and two garage bays.
  const front = walls[0].m;
  const ex = -hw + 25;
  add(T(block(24, 20, 1.6, 0.4).translate(ex, 17, 0.6), WHITE), front);
  for (let k = 0; k < 4; k++) add(T(block(4.8, 17.4, 1.9, 0.1).translate(ex - 8.1 + k * 5.4, 16.8, 0.8), 0x4a8fae, GLASS), front);
  for (const x of [-0.8, 0.8]) add(T(rodGeo([ex + x, 13, 2.4], [ex + x, 19, 2.4], 0.3, 6), 0xd5dae2, CHROME), front);
  add(T(block(30, 1.8, 13, 0.6).translate(ex, 28.2, 6.4), ORANGE, PAINT), front);
  add(T(block(30.6, 0.7, 13.6, 0.25).translate(ex, 27, 6.4), WHITE), front);
  for (const x of [-13, 13]) add(T(rodGeo([ex + x, 4, 11.4], [ex + x, 27, 11.4], 0.75, 10), 0xe4e7ec, METAL), front);
  for (let k = 0; k < 3; k++) add(T(block(30 + k * 2, 2.2, 12 + k * 3, 0.4).translate(ex, 6.6 - k * 1.9, 5 + k * 1.4), k ? 0xc4bead : 0xd3cdbd, { tex: 'concrete' }), front);
  for (const s of [-1, 1]) {
    // Planters with clipped bushes.
    add(T(block(6, 5, 5, 0.6).translate(ex + s * 19.6, 6, 6), 0x8f5a3a), front);
    for (const [dx, dy, r] of [[-1.3, 10.4, 2.5], [1.4, 10.6, 2.6], [0, 12.4, 2.4]]) add(surfaced(shade(ball(r, 10, 8).translate(ex + s * 19.6 + dx, dy, 6), (p, _n, o) => o.set(0x2f7a3a).lerp(new THREE.Color(0x86c84e), ease(8.5, 14, p.y))), 'foliage'), front);
  }
  for (let d = 0; d < 2; d++) {
    const x = hw - 17 - d * 28;
    add(T(block(25, 22.4, 1.6, 0.4).translate(x, 17, 0.6), 0x8d95a3), front);
    add(T(block(21.6, 20.4, 1, 0.1).translate(x, 16, 1.1), 0x23262f), front);
    // Roller doors: slats, the first one left half open.
    const from = d ? 6 : 15.4;
    for (let y = from; y < 25; y += 2.1) add(T(block(21.4, 1.95, 1, 0.3).translate(x, y + 1, 1.7), d ? 0xf3eee0 : 0xe7e1d2, SATIN), front);
    add(T(block(21.6, 1, 1.5, 0.3).translate(x, from, 1.8), 0xffc52e), front);
    add(T(plate([[-1.2, 0], [-0.4, 0], [-0.4, 3.4], [0.6, 3.4], [0.6, 4.2], [-1.2, 4.2]], 0.3, 0.05).translate(x + 9 - 18, 28.4, 1.4), WHITE), front);
    add(T(ball(0.9, 8, 6).translate(x, 29.2, 2), 0xfff0b0, LAMP), front);
    // Hazard stripes on the jambs.
    for (const s of [-1, 1]) for (let k = 0; k < 6; k++) add(T(block(1.7, 1.7, 0.5, 0.1).translate(x + s * 11.7, 7.4 + k * 3.4, 1.5), DARK), front);
  }
  // Side door, wall ladder, drainpipes and air vents.
  add(T(block(8, 14.6, 1.2, 0.3).translate(-hd + 3 + ((hd * 2 - 6) / 4) * 1.5, 14, 0.6), 0x8d95a3), walls[1].m);
  add(T(block(6.4, 13, 1.5, 0.3).translate(-hd + 3 + ((hd * 2 - 6) / 4) * 1.5, 13.4, 0.8), ORANGE, PAINT), walls[1].m);
  for (const [w, x] of [[1, hd - 2.4], [2, hw - 2.4], [3, hd - 2.4], [2, -hw + 2.4]] as const) add(T(rodGeo([x, 2, 2.4], [x, roof - 2, 2.4], 0.8, 8), 0x9aa1ad, METAL), walls[w].m);

  // Control tower: a shaft, a cab with glass leaning out all round, a wide roof.
  const tx = -hw + 28;
  const tz = -2;
  const oct = (r: number, y: number, sx = 1.16) => Array.from({ length: 8 }, (_, j) => v3(tx + Math.sin(((j + 0.5) / 8) * Math.PI * 2) * r * sx, y, tz + Math.cos(((j + 0.5) / 8) * Math.PI * 2) * r));
  const facets = (g: THREE.BufferGeometry) => {
    const f = g.toNonIndexed();
    f.computeVertexNormals();
    return f;
  };
  const cab = top + 7;
  add(T(facets(loft([oct(18, top - 1), oct(16.5, cab)], { caps: true, flip: true })), WALL, { tex: 'plaster' }));
  add(T(facets(loft([oct(20, cab), oct(21, cab + 1), oct(21, cab + 3), oct(19.4, cab + 3.4)], { caps: true, flip: true })), ORANGE, SATIN));
  add(T(facets(loft([oct(18.6, cab + 3.3), oct(21.6, cab + 13)], { flip: true })), 0x4a94b4, GLASS));
  const lo = oct(18.8, cab + 3.3);
  const hi = oct(21.8, cab + 13);
  for (let k = 0; k < 8; k++) {
    add(T(rodGeo(lo[k], hi[k], 0.55, 6), WHITE));
    const q = (k + 1) % 8;
    add(T(rodGeo(lo[k].clone().lerp(lo[q], 0.5), hi[k].clone().lerp(hi[q], 0.5), 0.32, 5), WHITE));
  }
  add(T(facets(loft([oct(22, cab + 12.8), oct(24.4, cab + 13.8), oct(24.4, cab + 15.4), oct(17, cab + 17.2)], { caps: true, flip: true })), WHITE));
  add(T(facets(loft([oct(24.6, cab + 14.2), oct(24.6, cab + 15.1)], { flip: true })), TEAL, SATIN));
  // Catwalk under the glass.
  const ry = cab + 17.2;
  add(T(rodGeo([tx, ry, tz], [tx, ry + 7, tz], 1.1, 10), 0x8d95a3, METAL));
  add(T(new THREE.CapsuleGeometry(1.6, 15, 4, 10).rotateZ(Math.PI / 2).scale(1, 1, 0.7).translate(tx, ry + 8, tz), WHITE, PAINT), place(0, 0, 0));
  add(T(block(17, 1.3, 1.4, 0.4).translate(tx, ry + 8, tz + 1.1), ORANGE, PAINT));
  const mast = (x: number, z: number, y: number, h: number) => {
    add(T(rodGeo([x, y, z], [x, y + h, z], 0.55, 7, 0.3), 0xe4e7ec, METAL));
    for (let k = 0; k < 3; k++) add(T(rodGeo([x - 3 + k * 0.7, y + h * (0.5 + k * 0.16), z], [x + 3 - k * 0.7, y + h * (0.5 + k * 0.16), z], 0.2, 5), 0xe4e7ec));
    add(T(ball(1, 10, 8).translate(x, y + h, z), 0xff4a3a, LAMP));
  };
  mast(tx - 13, tz + 6, ry - 1, 19);
  mast(tx + 12, tz - 7, ry - 1, 14);

  // Roof: satellite dishes, air conditioners, solar panels, tank, access hut, rail.
  const dish = (x: number, z: number, r: number, m: THREE.Matrix4) => {
    add(T(lathe([[2.6, 0], [2.2, 0.8], [0.9, 1.4], [0.9, r * 0.75]], 12).translate(x, top, z), 0x8d95a3, METAL));
    const bowl = Array.from({ length: 7 }, (_, k) => [(r * k) / 6, r * 0.32 * (k / 6) ** 2] as [number, number]);
    const g = join([
      T(invert(lathe(bowl, 26)), WHITE, SATIN),
      T(lathe(bowl.map(([a, y]) => [a, y - 0.35] as [number, number]), 26), 0xc4c9d2),
      T(hoop(r, 0.35, 26, 5).translate(0, r * 0.32, 0), ORANGE),
      T(ball(0.9, 8, 6).translate(0, r * 0.95, 0), ORANGE),
      ...[0, 1, 2].map((k) => T(rodGeo([Math.sin(k * 2.09) * r * 0.9, r * 0.28, Math.cos(k * 2.09) * r * 0.9], [0, r * 0.95, 0], 0.2, 5), 0x8d95a3)),
    ]);
    add(g, place(x, top + r * 0.75, z).multiply(m));
  };
  dish(18, -20, 9.5, place(0, 0, 0, 0.8, 0.5));
  dish(hw - 12, 20, 7.5, place(0, 0, 0, 0.7, -0.6));
  for (const [x, z] of [[4, 24], [4, 11.5], [hw - 14, -4]]) {
    add(T(block(13, 7, 9.4, 0.8).translate(x, top + 4, z), 0xdfe3ea, SATIN));
    add(T(new THREE.CylinderGeometry(3.4, 3.4, 0.6, 20).translate(x - 2.4, top + 7.6, z), DARK));
    for (let k = 0; k < 4; k++) add(T(block(6.4, 0.3, 0.7, 0.1).rotateY(k * 0.785).translate(x - 2.4, top + 8, z), 0x8d95a3));
    for (let k = 0; k < 5; k++) add(T(block(0.4, 4.6, 0.6, 0.05).translate(x + 2.4 + k * 0.9, top + 4, z + 4.7), 0x9aa1ad));
  }
  for (let k = 0; k < 3; k++) {
    const m = place(hw - 20 - k * 13.4, top + 4, hd - 12, 0.5, 0);
    add(T(block(12.4, 0.6, 9, 0.2), 0xc9ced6, METAL), m);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) add(T(block(3.7, 0.4, 4.1, 0.05).translate(-4 + i * 4, 0.35, -2.1 + j * 4.2), 0x234a94, GLASS), m);
  }
  root.add(railing([[-hw, top - 0.4, -hd], [hw, top - 0.4, -hd], [hw, top - 0.4, hd], [-hw, top - 0.4, hd]], { h: 6, gap: 9, bars: 3, r: 0.26, color: 0xe9ecf1, closed: true }));

  // Yard: flagpole, fuel tank on cradles, drums, crates and the rescue truck.
  const fx = hw + 13;
  const fz = hd + 9;
  add(T(lathe([[2.6, 0], [2.6, 4.6], [1.3, 5.4], [0.7, 8], [0.45, 50], [0, 50.2]], 12).translate(fx, 0, fz), 0xeef0f3, METAL));
  add(T(ball(1.2, 10, 8).translate(fx, 50.8, fz), 0xe8b93a, CHROME));
  const px = hw + 22;
  const pz = -hd + 34;
  add(T(new THREE.CapsuleGeometry(8, 22, 8, 22).rotateX(Math.PI / 2).translate(px, 13, pz), WHITE, PAINT));
  for (const z of [-9, 0, 9]) add(T(hoop(8.1, 0.45, 26, 5).rotateX(Math.PI / 2).translate(px, 13, pz + z), z ? 0xc4c9d2 : ORANGE));
  for (const z of [-8, 8]) add(T(plate([[-7, 0], [7, 0], [6.4, 9], [4.6, 6.4], [0, 5], [-4.6, 6.4], [-6.4, 9]], 2.4, 0.2).translate(px, 2, pz + z), 0x8d95a3));
  add(T(tube([[px - 8, 9, pz + 12], [px - 10, 6, pz + 14], [px - 9, 4.4, pz + 18], [px - 5, 4.4, pz + 20]], 0.7, 14, 7), DARK));
  add(T(block(4, 8, 3.4, 0.6).translate(px - 9.4, 7.6, pz + 10), 0xd8262b, PAINT), undefined);
  add(T(block(2.6, 2.4, 3.6, 0.2).translate(px - 9.4, 9.4, pz + 10), 0xeaf2f6, GLASS));
  root.add(part(join(list), 0xffffff));
  const cloth = loft(
    Array.from({ length: 11 }, (_, i) => Array.from({ length: 6 }, (_, j) => v3(fx + 0.6 + i * 1.7, 48.4 - j * 2.3 - i * 0.1, fz + Math.sin(i * 0.75) * 1.3 * (i / 10)))),
    { closed: false },
  );
  // Orange with a white cross, cut along the threads of the cloth.
  const thread = (p: THREE.Vector3) => p.y + (p.x - fx) * 0.06;
  const flag = banded(banded(cloth, thread, [44.4, 41]), (p) => p.x, [fx + 5.4, fx + 8.8], (p, x, o) => {
    const y = thread(p);
    o.set((y < 44.4 && y > 41) || (x > fx + 5.4 && x < fx + 8.8) ? WHITE : ORANGE);
  });
  root.add(part(flag, 0xffffff, { side: THREE.DoubleSide, tex: 'canvas' } as object));

  const drums: [number, number, number, number][] = [[0xd8462b, 0, 0, 0], [0x2f6fd0, 12, 1, 0], [0xf0b429, 6, 10.6, 0]];
  for (const [c, dx, dz] of drums) {
    const b = buildBarrel(c);
    b.position.set(hw + 12 + dx, 3.4, -hd + 4 + dz);
    root.add(b);
  }
  for (const [x, z, s, r, y] of [[-hw - 11, hd - 6, 12, 0.2, 0], [-hw - 12, hd - 20, 10.6, -0.3, 0], [-hw - 11, hd - 7, 8.6, 0.6, 11.6]]) {
    const c = buildCrate(s);
    c.position.set(x, 3.4 + s / 2 + y, z);
    c.rotation.y = r;
    root.add(c);
  }
  const truck = buildTruck();
  truck.position.set(hw - 26, 3.8, hd + 21);
  truck.rotation.y = -0.22;
  root.add(truck);

  finish(root, { receive: true, shade: 0.52, cell: 2.6, floor: 2 });
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(74, 18.5), new ModelMaterial({ map: signTexture() }));
  sign.position.set(hw - 40, y2 + floor / 2 + 0.6, hd + 3);
  sign.userData.noOutline = true;
  sign.receiveShadow = true;
  const board = part(block(76, 20.5, 2.4, 0.4).translate(hw - 40, y2 + floor / 2 + 0.6, hd + 1.7), WHITE);
  board.castShadow = true;
  root.add(board, sign);
  return root;
}

