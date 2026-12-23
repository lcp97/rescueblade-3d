import * as THREE from 'three';
import { rng } from '../../sim/island';
import { ball, block, CHROME, finish, hoop, ink, join, LAMP, lathe, METAL, PAINT, part, place, plate, rodGeo, SATIN, smooth, tinted, torus, truss, tube, V3 } from '../kit';
import { buildFigure, Figure, loadFigure } from '../figure';
import { buildPerson, Person } from '../people';
import { ModelMaterial, toonUnique } from '../toon';
import { buildBarrel, buildCrate, buildSeagull } from './coast';
import { buildPalm } from './nature';
import { buildChest, buildFuelCan, buildToolbox } from './props';

/**
 * The hangar where the helicopter gets its skins, built like a stage set: open
 * towards the camera (+z), with the big door in the back wall looking out on
 * the beach. Floor at y = 0; the helicopter stands on the turntable at the origin.
 */

const T = tinted;
const ORANGE = 0xf0642d;
const WHITE = 0xfbf6ea;
const TEAL = 0x2f7f8c;
const NAVY = 0x24365e;
const DARK = 0x2a2d38;
const STEEL = 0xaeb6c2;
const RED = 0xd8302a;
const YELLOW = 0xffc83d;

const BACK = -92;
const RIGHT = 128;
const LEFT = -330;
const FRONT = 250;
const TOP = 132;
/** The doorway: from x to x, and how high. */
const DOOR = { x0: -84, x1: 36, h: 76 };

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function picture(c: HTMLCanvasElement): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Sealed concrete with joints, the painted bay round the turntable, tyre marks, and paint of every colour that missed. */
function floorPicture(): THREE.CanvasTexture {
  const W = 1536;
  const H = 1152;
  const [c, g] = canvas(W, H);
  const rand = rng(77);
  const s = W / (RIGHT - LEFT);
  const at = (x: number, z: number): [number, number] => [(x - LEFT) * s, ((z - BACK) / (FRONT - BACK)) * H];
  const sy = H / (FRONT - BACK);
  g.fillStyle = '#8d99a8';
  g.fillRect(0, 0, W, H);
  for (let i = 0; i < 4200; i++) {
    g.fillStyle = rand() < 0.5 ? `rgba(255,255,255,${rand() * 0.07})` : `rgba(20,26,44,${rand() * 0.07})`;
    const r = 2 + rand() * 9;
    g.fillRect(rand() * W, rand() * H, r, r * 0.7);
  }
  for (let i = 0; i < 12; i++) for (let j = 0; j < 9; j++) {
    g.fillStyle = rand() < 0.5 ? `rgba(255,255,255,${rand() * 0.06})` : `rgba(10,20,40,${rand() * 0.06})`;
    g.fillRect((i * W) / 12, (j * H) / 9, W / 12, H / 9);
  }
  g.strokeStyle = 'rgba(40,50,70,0.4)';
  g.lineWidth = 3;
  for (let i = 1; i < 12; i++) g.strokeRect((i * W) / 12, -9, 0.01, H + 20);
  for (let j = 1; j < 9; j++) g.strokeRect(-9, (j * H) / 9, W + 20, 0.01);
  const [cx, cy] = at(0, 0);
  const ring = (r: number, w: number, color: string, dash: number[] = []) => {
    g.beginPath();
    g.setLineDash(dash);
    g.lineWidth = w;
    g.strokeStyle = color;
    g.ellipse(cx, cy, r * s, r * sy, 0, 0, Math.PI * 2);
    g.stroke();
    g.setLineDash([]);
  };
  ring(71, 26, '#ffc83d');
  ring(71, 26, '#2a2d38', [30, 30]);
  ring(76, 5, '#fbf6ea');
  // The way in from the door, between two lines.
  g.fillStyle = '#fbf6ea';
  for (const x of [-60, 14]) {
    const [px, y0] = at(x, BACK);
    const [, y1] = at(x, -44);
    g.fillRect(px - 5, y0, 10, y1 - y0);
  }
  // Tyre marks, oil, and drips of paint.
  g.lineCap = 'round';
  for (let i = 0; i < 9; i++) {
    const [x, y] = at(-60 + rand() * 90, BACK);
    g.strokeStyle = `rgba(28,30,40,${0.08 + rand() * 0.1})`;
    g.lineWidth = 12;
    g.beginPath();
    g.moveTo(x, y);
    g.bezierCurveTo(x + rand() * 60 - 30, y + 120, x - 240 * rand(), y + 260, x - 330 * rand(), y + 520);
    g.stroke();
  }
  const splash = (x: number, z: number, r: number, color: string, alpha: number) => {
    const [px, py] = at(x, z);
    g.globalAlpha = alpha;
    g.fillStyle = color;
    g.beginPath();
    for (let k = 0; k <= 22; k++) {
      const a = (k / 22) * Math.PI * 2;
      const q = r * (0.75 + 0.35 * Math.sin(k * 2.7 + x) + rand() * 0.12);
      g.lineTo(px + Math.cos(a) * q * s, py + Math.sin(a) * q * sy);
    }
    g.fill();
    for (let k = 0; k < 7; k++) {
      const a = rand() * 6.3;
      const d = r * (1.3 + rand() * 1.2);
      g.beginPath();
      g.ellipse(px + Math.cos(a) * d * s, py + Math.sin(a) * d * sy, r * 0.16 * s, r * 0.16 * sy, 0, 0, 7);
      g.fill();
    }
    g.globalAlpha = 1;
  };
  for (let i = 0; i < 7; i++) splash(LEFT + 60 + rand() * 380, 70 + rand() * 130, 4 + rand() * 7, '#30333f', 0.28);
  const tones = ['#f0642d', '#2f73e0', '#ffc83d', '#35a86a', '#fbf6ea', '#b04be0', '#ff5aa8'];
  for (let i = 0; i < 30; i++) {
    // All the way round, so that neighbours differ in colour.
    const a = ((i + rand()) / 30) * Math.PI * 2;
    const r = 82 + rand() * 40;
    splash(Math.cos(a) * r, Math.sin(a) * r * 0.9, 0.9 + rand() * 2, tones[i % tones.length], 0.85);
  }
  return picture(c);
}

/** What lies outside the door: sky, sea, the beach and a hill, painted like the levels look. */
function outsidePicture(): THREE.CanvasTexture {
  const [c, g] = canvas(1024, 512);
  const rand = rng(12);
  const sky = g.createLinearGradient(0, 0, 0, 300);
  sky.addColorStop(0, '#3f9fe6');
  sky.addColorStop(1, '#d3f0fa');
  g.fillStyle = sky;
  g.fillRect(0, 0, 1024, 512);
  const cloud = (x: number, y: number, k: number) => {
    for (const [dx, dy, r, color] of [[0, 8, 34, '#dcebf6'], [40, 10, 28, '#dcebf6'], [-38, 12, 26, '#dcebf6'], [0, 0, 32, '#ffffff'], [36, 4, 25, '#ffffff'], [-34, 6, 23, '#ffffff'], [16, -14, 24, '#ffffff']] as const) {
      g.fillStyle = color;
      g.beginPath();
      g.arc(x + dx * k, y + dy * k, r * k, 0, 7);
      g.fill();
    }
  };
  cloud(330, 120, 1.1);
  cloud(610, 70, 0.8);
  cloud(860, 150, 1.3);
  cloud(130, 80, 0.7);
  const sea = g.createLinearGradient(0, 290, 0, 420);
  sea.addColorStop(0, '#1f7fae');
  sea.addColorStop(1, '#4fd0cf');
  g.fillStyle = sea;
  g.fillRect(0, 292, 1024, 140);
  g.fillStyle = '#5f9c4a';
  g.beginPath();
  g.moveTo(560, 296);
  g.bezierCurveTo(640, 210, 700, 236, 760, 200);
  g.bezierCurveTo(850, 160, 900, 250, 1024, 240);
  g.lineTo(1024, 300);
  g.lineTo(560, 300);
  g.fill();
  g.fillStyle = 'rgba(255,255,255,0.55)';
  for (let i = 0; i < 60; i++) {
    const y = 300 + rand() * 100;
    g.fillRect(rand() * 1024, y, 10 + (y - 290) * 0.5 * rand(), 2);
  }
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.moveTo(0, 408);
  for (let x = 0; x <= 1024; x += 16) g.lineTo(x, 408 + Math.sin(x * 0.03) * 5);
  g.lineTo(1024, 430);
  g.lineTo(0, 430);
  g.fill();
  g.fillStyle = '#f2dba0';
  g.beginPath();
  g.moveTo(0, 418);
  for (let x = 0; x <= 1024; x += 16) g.lineTo(x, 418 + Math.sin(x * 0.03 + 0.4) * 5);
  g.lineTo(1024, 512);
  g.lineTo(0, 512);
  g.fill();
  return picture(c);
}

/** The board over the door. */
function signPicture(): THREE.CanvasTexture {
  const [c, g] = canvas(1024, 192);
  g.fillStyle = '#24365e';
  g.fillRect(0, 0, 1024, 192);
  g.fillStyle = '#f0642d';
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(150, 0);
  g.lineTo(90, 192);
  g.lineTo(0, 192);
  g.moveTo(1024, 192);
  g.lineTo(874, 192);
  g.lineTo(934, 0);
  g.lineTo(1024, 0);
  g.fill();
  g.strokeStyle = '#fbf6ea';
  g.lineWidth = 10;
  g.strokeRect(14, 14, 996, 164);
  g.fillStyle = '#fbf6ea';
  g.font = '700 italic 118px "Barlow Condensed", "Arial Narrow", Arial, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('RESCUE WORKSHOP', 512, 102, 740);
  return picture(c);
}

/** Pinned by the bench: the culprit of every strike. */
function posterPicture(): THREE.CanvasTexture {
  const [c, g] = canvas(192, 256);
  g.fillStyle = '#f3e3bd';
  g.fillRect(0, 0, 192, 256);
  g.fillStyle = '#5a3a1c';
  g.textAlign = 'center';
  g.font = '900 38px Georgia, serif';
  g.fillText('WANTED', 96, 44, 170);
  g.fillStyle = '#9fd4ea';
  g.fillRect(26, 60, 140, 120);
  // A gull with a very guilty look.
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.ellipse(96, 172, 44, 40, 0, Math.PI, 0);
  g.arc(96, 118, 33, 0, 7);
  g.fill();
  g.fillStyle = '#f5a623';
  g.beginPath();
  g.moveTo(84, 122);
  g.lineTo(108, 122);
  g.lineTo(96, 146);
  g.fill();
  g.fillStyle = '#17181d';
  for (const s of [-1, 1]) {
    g.beginPath();
    g.arc(96 + s * 14, 110, 5, 0, 7);
    g.fill();
    g.save();
    g.translate(96 + s * 14, 100);
    g.rotate(s * 0.4);
    g.fillRect(-10, -2, 20, 5);
    g.restore();
  }
  g.fillStyle = '#5a3a1c';
  g.font = '700 22px Georgia, serif';
  g.fillText('REWARD', 96, 208);
  g.font = '900 30px Georgia, serif';
  g.fillText('1000', 96, 240);
  return picture(c);
}

function flat(map: THREE.Texture, w: number, h: number, lit = false): THREE.Mesh {
  const mat = lit ? new THREE.MeshToonMaterial({ map }) : new THREE.MeshBasicMaterial({ map });
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
}

/** Spanners, a hammer and screwdrivers hung on a pegboard, in rows. Centre at the origin, facing +z. */
function pegboard(w: number, h: number): THREE.BufferGeometry[] {
  const b = [T(block(w, h, 1, 0.3), 0xd9b483, { tex: 'wood' }), T(block(w + 2, 1.4, 1.8, 0.3).translate(0, h / 2, 0), NAVY), T(block(w + 2, 1.4, 1.8, 0.3).translate(0, -h / 2, 0), NAVY)];
  const spanner = (x: number, y: number, l: number) => {
    b.push(T(block(1.1, l, 0.7, 0.25).translate(x, y, 1.2), STEEL, METAL));
    b.push(T(new THREE.TorusGeometry(1.25, 0.5, 6, 12, Math.PI * 1.5).rotateZ(-Math.PI * 0.25).translate(x, y + l / 2 + 1, 1.2), STEEL, METAL));
    b.push(T(torus(0.95, 0.42, 12, 6).translate(x, y - l / 2 - 0.8, 1.2), STEEL, METAL));
  };
  const n = Math.floor(w / 26);
  for (let i = 0; i < 5; i++) spanner(-w / 2 + 5 + i * 4.4, h * 0.2 - i * 0.55, 9 - i * 1.1);
  for (let i = 0; i < 5; i++) {
    const x = -w / 2 + 5 + i * 4;
    b.push(T(block(1.6, 4.2, 1.6, 0.6).translate(x, -h * 0.2, 1.5), [RED, YELLOW, 0x2f73e0, 0x35a86a, ORANGE][i], PAINT), T(rodGeo([x, -h * 0.2 - 2, 1.5], [x, -h * 0.2 - 6.4, 1.5], 0.3, 6), STEEL, METAL));
  }
  if (n > 0) {
    // Hammer, saw and a coil of cable.
    const x = w / 2 - 14;
    b.push(T(rodGeo([x, h * 0.32, 1.4], [x, -h * 0.05, 1.4], 0.7, 8), 0xb9793f, { tex: 'wood' }), T(block(6, 2.6, 2.2, 0.5).translate(x, h * 0.32, 1.6), DARK, METAL));
    b.push(T(torus(4, 0.7, 24, 8).translate(x + 8, h * 0.18, 1.6), ORANGE), T(torus(3.2, 0.6, 24, 8).translate(x + 8, h * 0.18, 2.2), 0xff8a52));
    b.push(T(plate([[-5, 0], [6, 1.6], [6, 3.4], [-5, 3.6]], 0.3, 0.05).translate(x + 3, -h * 0.34, 1.4), STEEL, METAL), T(block(3.4, 4.4, 1.2, 0.6).translate(x - 3.4, -h * 0.3, 1.5), RED, PAINT));
  }
  return b;
}

/** Bench with drawers, a vice, a lamp and what lies about on one. `w` along x, back against z = 0. */
function bench(w: number): THREE.BufferGeometry[] {
  const b = [T(block(w, 2.2, 21, 0.5).translate(0, 18.4, 11), 0xb9793f, { tex: 'wood' }), T(block(w - 2, 1.4, 17, 0.3).translate(0, 5, 11), 0x9a6430, { tex: 'wood' })];
  for (const x of [-w / 2 + 2, w / 2 - 2]) for (const z of [2.5, 19.5]) b.push(T(block(2.4, 17.4, 2.4, 0.3).translate(x, 8.7, z), TEAL, SATIN));
  b.push(T(block(18, 11.6, 17, 0.4).translate(w / 2 - 12.5, 11.5, 11), TEAL, SATIN));
  for (let k = 0; k < 3; k++) b.push(T(block(16.6, 3.3, 0.7, 0.2).translate(w / 2 - 12.5, 7.8 + k * 3.7, 19.8), 0x3f97a4, SATIN), T(block(5, 0.8, 1, 0.3).translate(w / 2 - 12.5, 8.2 + k * 3.7, 20.4), STEEL, METAL));
  // Vice, a mug, a radio with its aerial, rags.
  const v = -w / 2 + 9;
  b.push(T(block(5, 2, 7, 0.5).translate(v, 20.4, 15), 0x3566a8, PAINT), T(block(4.4, 4.4, 2.2, 0.5).translate(v, 23, 13.4), 0x3566a8, PAINT), T(block(4.4, 4.4, 2.2, 0.5).translate(v, 23, 18.6), 0x3566a8, PAINT), T(rodGeo([v, 21.8, 12], [v, 21.8, 24], 0.7, 8), STEEL, METAL), T(rodGeo([v - 3, 21.8, 23.4], [v + 3, 21.8, 23.4], 0.36, 6), STEEL, METAL));
  b.push(T(lathe([[0, 19.5], [1.5, 19.5], [1.6, 22.8], [1.35, 22.8], [1.3, 20.2], [0, 20.2]], 16), WHITE, { gloss: 0.4 }), T(torus(0.95, 0.26, 12, 6).translate(1.9, 21.2, 0), WHITE, { gloss: 0.4 }));
  b.push(T(block(11, 6.4, 4, 0.8).translate(8, 22.7, 5), RED, PAINT), T(new THREE.CylinderGeometry(2.1, 2.1, 0.5, 18).rotateX(Math.PI / 2).translate(5.2, 22.4, 7), DARK), T(block(4, 1.4, 0.5, 0.2).translate(10.2, 24, 7), 0xfff0b8, LAMP), T(rodGeo([12.6, 25.6, 4.4], [17, 34, 3], 0.18, 5), STEEL, METAL));
  return b;
}

/** A tin of paint: the band round it and the drip over the rim are its colour. */
function tin(r = 3, h = 6): { body: THREE.BufferGeometry; paint: THREE.BufferGeometry } {
  return {
    body: join([T(lathe([[0, 0], [r, 0], [r + 0.2, 0.25], [r, 0.5], [r, h - 0.5], [r + 0.25, h - 0.2], [r + 0.1, h], [r - 0.35, h], [r - 0.35, h - 0.7], [0, h - 0.7]], 20), 0xd2d8e0, METAL)]),
    paint: join([
      lathe([[r + 0.06, h * 0.2], [r + 0.1, h * 0.22], [r + 0.1, h * 0.72], [r + 0.06, h * 0.74]], 20),
      new THREE.CylinderGeometry(r - 0.4, r - 0.4, 0.3, 18).translate(0, h - 0.5, 0),
      ball(0.55, 8, 6, [1, 2.2, 0.6]).translate(0.6, h * 0.8, r + 0.05),
      ball(0.45, 8, 6, [1, 1.5, 0.6]).translate(-0.7, h * 0.87, r + 0.02),
    ]),
  };
}

export interface WorkshopModel {
  root: THREE.Group;
  /** Turns with the helicopter on it; its top is at `deck`. */
  turntable: THREE.Group;
  deck: number;
  /** Paint in the tins on the trolley and in the spray gun: they take the colours of the skin. */
  tins: ModelMaterial[];
  fan: THREE.Object3D;
  /** Hour and minute hand of the wall clock. */
  hands: [THREE.Object3D, THREE.Object3D];
  gull: { root: THREE.Group; wings: THREE.Object3D[] };
  /** Light that comes down from the lamps. */
  beams: THREE.Mesh[];
}

export function buildWorkshop(): WorkshopModel {
  const root = new THREE.Group();
  const set = new THREE.Group();
  root.add(set);
  const w = RIGHT - LEFT;
  const mid = (RIGHT + LEFT) / 2;
  const put = (o: THREE.Object3D, x: number, y: number, z: number, ry = 0, s = 1) => {
    o.position.set(x, y, z);
    o.rotation.y = ry;
    o.scale.setScalar(s);
    root.add(o);
    o.traverse((m) => {
      if (m instanceof THREE.Mesh && !m.userData.noOutline) m.castShadow = m.receiveShadow = true;
    });
    return o;
  };

  // -- The hall --------------------------------------------------------------
  const floor = flat(floorPicture(), w, FRONT - BACK, true);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(mid, 0, (FRONT + BACK) / 2);
  floor.receiveShadow = true;
  root.add(floor);

  const walls: THREE.BufferGeometry[] = [];
  /** A stretch of wall in two colours with the orange band between them; `m` puts it in its place. */
  const wall = (len: number, m: THREE.Matrix4, from = 0) => {
    if (from < 34) {
      walls.push(T(block(len, 34 - from, 6, 0.2, 12).translate(0, (34 + from) / 2, -3), TEAL, { tex: 'paintedBrick' }).applyMatrix4(m));
      walls.push(T(block(len, 3.4, 6.8, 0.4).translate(0, 35.4, -2.8), ORANGE, SATIN).applyMatrix4(m));
      walls.push(T(block(len, 1.2, 6.6, 0.3).translate(0, 38.2, -2.8), WHITE, SATIN).applyMatrix4(m));
    }
    const y0 = Math.max(from, 38.6);
    walls.push(T(block(len, TOP - y0, 5.6, 0.2, 14).translate(0, (TOP + y0) / 2, -3), 0xe9e2cf, { tex: 'corrugated' }).applyMatrix4(m));
  };
  wall(DOOR.x0 - LEFT, place((DOOR.x0 + LEFT) / 2, 0, BACK));
  wall(RIGHT - DOOR.x1, place((DOOR.x1 + RIGHT) / 2, 0, BACK));
  wall(DOOR.x1 - DOOR.x0, place((DOOR.x0 + DOOR.x1) / 2, 0, BACK), DOOR.h);
  wall(FRONT - BACK, place(RIGHT, 0, (FRONT + BACK) / 2, 0, -Math.PI / 2));
  wall(FRONT - BACK, place(LEFT, 0, (FRONT + BACK) / 2, 0, Math.PI / 2));
  walls.push(T(block(w, 3, FRONT - BACK, 0.2, 40).translate(mid, TOP + 1.5, (FRONT + BACK) / 2), 0x6d7f96, { tex: 'corrugated' }));
  // Posts of the frame, and the door's striped edge.
  for (const x of [LEFT + 8, -250, -170, DOOR.x0 - 7, DOOR.x1 + 7, RIGHT - 5]) {
    walls.push(T(block(1.6, TOP, 7, 0.2).translate(x, TOP / 2, BACK + 3.4), NAVY, SATIN));
    for (const z of [0, 6.8]) walls.push(T(block(7, TOP, 1.2, 0.2).translate(x, TOP / 2, BACK + z), NAVY, SATIN));
  }
  for (const [x, s] of [[DOOR.x0, 1], [DOOR.x1, -1]] as const) {
    for (let k = 0; k < 9.5; k++) walls.push(T(block(3.4, 8, 9, 0.2).translate(x + s * 1.2, 4 + k * 8, BACK - 1), k % 2 ? DARK : YELLOW, SATIN));
  }
  // The rolled-up door over the opening, its last slats still showing.
  const doorW = DOOR.x1 - DOOR.x0;
  const doorX = (DOOR.x0 + DOOR.x1) / 2;
  walls.push(T(new THREE.CylinderGeometry(6, 6, doorW + 6, 20).rotateZ(Math.PI / 2).translate(doorX, DOOR.h + 1, BACK + 5), 0x8f9bab, { gloss: 0.3, tex: 'corrugated' }));
  for (let k = 0; k < 3; k++) walls.push(T(block(doorW, 3.1, 1.6, 0.6).translate(doorX, DOOR.h - 5 - k * 3.2, BACK), k === 2 ? RED : 0xa7b2c1, METAL));
  const hall = part(join(walls), 0xffffff);
  hall.receiveShadow = true;
  root.add(hall);

  const outside = flat(outsidePicture(), 420, 210);
  outside.position.set(-20, 38, BACK - 130);
  root.add(outside);
  const apron = part(block(460, 1, 140, 0.1), 0xf0d79c, { tex: 'none' }, -20, -0.9, BACK - 70);
  root.add(apron, part(block(74, 0.6, 60, 0.1), 0x9aa5b2, { tex: 'concrete' }, -23, -0.4, BACK - 30));
  for (const [x, z, s, seed] of [[-74, -44, 1, 3], [16, -66, 1.15, 5], [-120, -80, 1.1, 8], [70, -50, 0.9, 11]]) {
    const palm = buildPalm(seed);
    palm.position.set(x, 0, BACK + z);
    palm.scale.setScalar(s);
    root.add(palm);
  }

  // Roof trusses, with strip lights and a crane rail under them.
  for (const z of [-60, 10, 80, 150]) {
    const beam = truss([LEFT, TOP - 7, z], [RIGHT, TOP - 7, z], 10, 10, 40, 0.8, ORANGE, 0xd0521f);
    root.add(beam);
  }

  // -- Furniture against the walls --------------------------------------------
  set.add(part(join(bench(74).map((g) => g.applyMatrix4(place(DOOR.x1 + 52, 0, BACK + 3)))), 0xffffff));
  set.add(part(join(pegboard(66, 30).map((g) => g.applyMatrix4(place(DOOR.x1 + 52, 47, BACK + 1.2)))), 0xffffff));
  set.add(part(join(bench(96).map((g) => g.applyMatrix4(place(-150, 0, BACK + 3)))), 0xffffff));
  set.add(part(join(pegboard(84, 30).map((g) => g.applyMatrix4(place(-150, 47, BACK + 1.2)))), 0xffffff));

  // Shelves on the right: crates, tins, a spare tyre, a helmet.
  const sh: THREE.BufferGeometry[] = [];
  for (const y of [2, 22, 42, 62]) sh.push(T(block(16, 1.6, 74, 0.3).translate(RIGHT - 10, y, -40), 0x9a6430, { tex: 'wood' }));
  for (const z of [-76, -40, -4]) for (const x of [RIGHT - 17, RIGHT - 3]) sh.push(T(block(1.8, 66, 1.8, 0.2).translate(x, 33, z), NAVY, SATIN));
  const tones = [ORANGE, 0x2f73e0, YELLOW, 0x35a86a, RED, WHITE, 0xb04be0, 0xff5aa8, 0x23252c, 0x5fd0e0];
  tones.forEach((c, i) => {
    const { body, paint } = tin(3, 6.4);
    const at = place(RIGHT - 11 + (i % 3) * 1.2, i < 6 ? 42.8 : 22.8, -72 + (i % 6) * 8, 0, -1.4 + i);
    sh.push(body.applyMatrix4(at), T(paint, c, { gloss: 0.4 }).applyMatrix4(at));
  });
  sh.push(T(torus(6.4, 2.6, 28, 12).rotateY(1.2).translate(RIGHT - 10, 50.6 + 1, -14), 0x30333f), T(block(11, 9, 14, 0.6).translate(RIGHT - 10, 27.4, -14), 0xc79a63, { tex: 'none' }), T(block(11.2, 1.2, 14.2, 0.2).translate(RIGHT - 10, 28, -14), 0xe6cf9c));
  sh.push(T(block(12, 12, 22, 0.8).translate(RIGHT - 10, 9, -60), TEAL, SATIN), T(block(12, 14, 20, 0.8).translate(RIGHT - 10, 10, -20), ORANGE, SATIN));
  set.add(part(join(sh), 0xffffff));

  // Tool chest on castors, with a drawer left open.
  const ch: THREE.BufferGeometry[] = [T(block(26, 23, 15, 1).translate(0, 15, 0), RED, PAINT), T(block(27, 1.6, 16, 0.6).translate(0, 27, 0), DARK)];
  for (let k = 0; k < 5; k++) {
    const out = k === 3 ? 6 : 0;
    ch.push(T(block(23, 3.5, 1, 0.3).translate(0, 6.6 + k * 4.2, 7.8 + out), 0xe8483c, PAINT), T(block(17, 0.8, 1.1, 0.3).translate(0, 7.6 + k * 4.2, 8.6 + out), STEEL, CHROME));
    if (out) ch.push(T(block(22, 2.6, out, 0.2).translate(0, 6.4 + k * 4.2, 7.6 + out / 2), 0x8a1f1b));
  }
  for (const x of [-10, 10]) for (const z of [-5, 5]) ch.push(T(torus(1.3, 0.75, 14, 8).rotateY(Math.PI / 2).translate(x, 2, z), DARK));
  ch.push(T(block(1, 1, 9, 0.3).rotateY(0.5).translate(-6, 28.2, 2), STEEL, METAL), T(new THREE.CylinderGeometry(1.4, 1.4, 5, 12).translate(6, 30.2, -2), 0x5fd0e0, PAINT));
  put(finish(new THREE.Group().add(ink(part(join(ch), 0xffffff), 0.4)), { shade: 0.5, cell: 1.4, receive: true }), 78, 0, -40, -0.5);

  // Compressor by the door, its red hose lying in loops.
  const co: THREE.BufferGeometry[] = [
    T(new THREE.CapsuleGeometry(6.4, 17, 8, 20).rotateZ(Math.PI / 2).translate(0, 11, 0), 0x2f73e0, PAINT),
    T(block(9, 7, 8, 1).translate(-3, 20.4, 0), DARK, SATIN),
    T(new THREE.CylinderGeometry(3.6, 3.6, 3, 18).rotateX(Math.PI / 2).translate(6, 20.8, 0), STEEL, METAL),
    T(torus(3.4, 0.6, 18, 6).translate(6, 20.8, 1.8), DARK),
    T(new THREE.CylinderGeometry(1.5, 1.5, 0.8, 14).rotateX(Math.PI / 2).translate(8, 15.6, 6.4), WHITE, { glow: 0.3 }),
    T(rodGeo([-13, 14, 0], [-21, 23, 0], 0.7, 8), STEEL, METAL),
  ];
  for (const s of [-1, 1]) co.push(T(torus(3.4, 1.1, 20, 8).translate(-9, 3.6, s * 6.6), DARK), T(rodGeo([9, 6, s * 4], [9, 0.4, s * 5], 0.8, 6), STEEL, METAL));
  put(finish(new THREE.Group().add(ink(part(join(co), 0xffffff), 0.4)), { shade: 0.5, cell: 1.4, receive: true }), -66, 0, -58, 0.5);

  // Things everybody knows from the islands.
  put(buildBarrel(0x2f73e0), 46, 0, -78);
  put(buildBarrel(RED), 57, 0, -72);
  put(buildCrate(15), -100, 7.5, -66, 0.3);
  put(buildCrate(11), -98, 20.5, -67, 0.8);
  put(buildFuelCan(), -84, 0, -60, 0.7, 1.1);
  put(buildToolbox(), 34, 0, 62, -0.5, 1.05);
  put(buildChest(), 104, 0, 4, -1.1, 1.15);
  put(buildCrate(13), 112, 6.5, 26, 0.2);

  // Trolley with the paint of the day.
  const tins: ModelMaterial[] = [];
  const cart = new THREE.Group();
  const cb: THREE.BufferGeometry[] = [T(block(27, 1.2, 14, 0.4).translate(0, 15, 0), STEEL, METAL), T(block(27, 1.2, 14, 0.4).translate(0, 5, 0), STEEL, METAL)];
  for (const x of [-12.4, 12.4]) for (const z of [-6, 6]) cb.push(T(rodGeo([x, 2.4, z], [x, 17, z], 0.6, 8), NAVY, SATIN), T(ball(1.6, 10, 8).translate(x, 1.6, z), DARK));
  cb.push(T(tube([[12.4, 17, -6], [15.4, 19.4, -6], [15.4, 19.4, 6], [12.4, 17, 6]], 0.6, 16, 8), NAVY, SATIN));
  for (const [i, x, y, z, k] of [[0, -8.4, 15.6, 1, 1.15], [1, 0, 15.6, -1.4, 1.15], [2, 8.4, 15.6, 1.6, 1.15], [3, -5, 5.6, 0, 1], [4, 4.6, 5.6, 0.6, 1]]) {
    const { body, paint } = tin(3, 6);
    const m = place(x, y, z, 0, i * 0.7 - 0.5, 0, k);
    cb.push(body.applyMatrix4(m));
    const mat = toonUnique(WHITE, { gloss: 0.4 });
    tins.push(mat);
    cart.add(new THREE.Mesh(paint.applyMatrix4(m), mat));
  }
  // A brush across one of them.
  cb.push(T(rodGeo([4, 23, 5], [12, 23.4, 1], 0.5, 6), 0xb9793f, { tex: 'wood' }), T(block(2.6, 1.2, 2, 0.4).rotateY(0.5).translate(3, 23, 5.6), 0x4a3620));
  cart.add(part(join(cb), 0xffffff));
  put(cart, 60, 0, 36, -0.45);

  set.traverse((m) => {
    if (m instanceof THREE.Mesh) m.castShadow = m.receiveShadow = true;
  });

  // -- Turntable --------------------------------------------------------------
  const deck = 4;
  const drum = part(lathe([[66, 0], [66, 1.4], [65, 2], [62, 2.2], [62, 0]], 72, 20), DARK, SATIN);
  drum.receiveShadow = true;
  root.add(drum);
  const turntable = new THREE.Group();
  const tb: THREE.BufferGeometry[] = [T(lathe([[0, deck], [46, deck], [57, deck - 0.02], [58, deck], [60.4, deck], [61, deck - 0.5], [61, 1]], 72, 20), 0x5d6b7e, { tex: 'metal', gloss: 0.12 })];
  for (let k = 0; k < 24; k++) {
    // Painted dashes round the rim, and rivets.
    const a = (k / 24) * Math.PI * 2;
    tb.push(T(block(9, 0.3, 2, 0.1).rotateY(-a - Math.PI / 2).translate(Math.cos(a) * 57, deck + 0.05, Math.sin(a) * 57), k % 2 ? WHITE : ORANGE, SATIN));
  }
  for (const [r, t] of [[20, 0.5], [40, 0.4]]) tb.push(T(hoop(r, t, 60).translate(0, deck, 0), 0x46525f, METAL));
  for (const x of [-7.6, 7.6]) tb.push(T(block(6, 0.24, 34, 0.1).translate(x, deck + 0.04, 0), WHITE, SATIN));
  tb.push(T(block(10, 0.24, 6, 0.1).translate(0, deck + 0.04, 0), WHITE, SATIN));
  const table = part(join(tb), 0xffffff);
  table.receiveShadow = true;
  turntable.add(table);
  root.add(turntable);

  // -- On the walls ----------------------------------------------------------
  const sign = flat(signPicture(), 112, 21);
  sign.position.set(doorX, DOOR.h + 18, BACK + 13.4);
  root.add(part(block(116, 24, 3, 0.6), DARK, SATIN, doorX, DOOR.h + 18, BACK + 11.6), sign);
  const bulbs: THREE.BufferGeometry[] = [];
  for (let k = 0; k <= 14; k++) for (const s of [-1, 1]) bulbs.push(ball(0.8, 8, 6).translate(doorX - 56 + k * 8, DOOR.h + 18 + s * 11.6, BACK + 13.4));
  root.add(part(join(bulbs), 0xfff0b0, LAMP));
  const poster = flat(posterPicture(), 15, 20, true);
  poster.position.set(DOOR.x1 + 21, 76, BACK + 0.6);
  poster.rotation.z = 0.05;
  root.add(poster);

  // Clock with the real time.
  const face = new THREE.Group();
  const cl: THREE.BufferGeometry[] = [T(new THREE.CylinderGeometry(9, 9, 1.6, 36).rotateX(Math.PI / 2), WHITE, { tex: 'none' }), T(torus(9, 0.9, 40, 8).translate(0, 0, 0.6), RED, PAINT)];
  for (let k = 0; k < 12; k++) cl.push(T(block(0.7, k % 3 ? 1.2 : 2.2, 0.3, 0.1).translate(0, 7, 1).applyMatrix4(place(0, 0, 0, 0, 0, (k / 12) * Math.PI * 2)), DARK));
  face.add(part(join(cl), 0xffffff));
  const hand = (l: number, r: number, z: number) => {
    const h = part(block(r, l, 0.3, 0.1).translate(0, l / 2 - 1, 0), DARK);
    h.position.z = z;
    face.add(h);
    return h;
  };
  const hands: [THREE.Object3D, THREE.Object3D] = [hand(5, 1, 1.2), hand(7.6, 0.7, 1.6)];
  face.position.set(DOOR.x1 + 52, 80, BACK + 1.6);
  root.add(face);

  // Rotor blades in reserve and a life ring, up on the wall.
  const spare: THREE.BufferGeometry[] = [];
  for (const [y, c] of [[104, WHITE], [98, WHITE]] as const) spare.push(T(block(56, 3, 0.8, 0.35).translate(DOOR.x1 + 56, y, BACK + 3), 0x3a3f4c, SATIN), T(block(7, 3.1, 0.9, 0.35).translate(DOOR.x1 + 80, y, BACK + 3), c === WHITE ? YELLOW : RED, SATIN));
  for (const x of [DOOR.x1 + 38, DOOR.x1 + 72]) spare.push(T(block(1.6, 15, 4, 0.3).translate(x, 100, BACK + 2), NAVY));
  root.add(part(join(spare), 0xffffff));

  // -- Overhead ---------------------------------------------------------------
  const shades: THREE.BufferGeometry[] = [];
  const glows: THREE.BufferGeometry[] = [];
  const beams: THREE.Mesh[] = [];
  const ray = new THREE.MeshBasicMaterial({ color: 0xffe9b0, transparent: true, opacity: 0.05, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, vertexColors: true });
  for (const [x, z] of [[-98, 4], [62, 4], [-190, 0]]) {
    const at = place(x, TOP - 34, z);
    shades.push(T(lathe(smooth([[1.6, 11], [2.6, 10.4], [4, 7], [11.4, 1.4], [12, 0]], 14), 28, 60), TEAL, PAINT).applyMatrix4(at), T(lathe([[11.4, 0.2], [3.6, 6.6], [0, 7]], 28), WHITE).applyMatrix4(at), T(rodGeo([0, 11, 0], [0, 26, 0], 0.4, 6), DARK).applyMatrix4(at));
    glows.push(ball(4, 14, 10, [1, 1.1, 1]).translate(0, 3.4, 0).applyMatrix4(at));
    const cone = new THREE.CylinderGeometry(11, 40, TOP - 36, 32, 1, true);
    const col = new Float32Array(cone.attributes.position.count * 3);
    for (let i = 0; i < cone.attributes.position.count; i++) col.fill(cone.attributes.position.getY(i) > 0 ? 1 : 0, i * 3, i * 3 + 3);
    cone.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const beam = new THREE.Mesh(cone, ray);
    beam.position.set(x, (TOP - 34) / 2, z);
    beam.renderOrder = 5;
    beam.raycast = () => {};
    beams.push(beam);
    root.add(beam);
  }
  root.add(part(join(shades), 0xffffff), part(join(glows), 0xfff4cc, LAMP));

  const fan = new THREE.Group();
  const fb: THREE.BufferGeometry[] = [T(new THREE.CylinderGeometry(3, 3.6, 4, 16), DARK, SATIN), T(rodGeo([0, 2, 0], [0, 16, 0], 0.7, 8), DARK)];
  for (let k = 0; k < 4; k++) fb.push(T(block(25, 0.5, 6, 0.2).rotateX(0.22).translate(16, 0, 0), 0xb9793f, { tex: 'wood' }).applyMatrix4(place(0, 0, 0, 0, (k * Math.PI) / 2)));
  fan.add(part(join(fb), 0xffffff));
  fan.position.set(-4, TOP - 18, -40);
  root.add(fan);

  // A gull that has let itself in, on the end of the bench.
  const gull = buildSeagull();
  gull.wings.forEach((g, i) => (g.rotation.x = i ? -1.2 : 1.2));
  put(gull.root, DOOR.x1 + 20, 24.4, BACK + 12, -0.9, 0.9);

  return { root, turntable, deck, tins, fan, hands, gull, beams };
}

export interface Mechanic extends Person {
  gun: THREE.Object3D;
  spanner: THREE.Object3D;
  /** Where the paint leaves the gun, in the gun's own coordinates. */
  nozzle: THREE.Vector3;
}

/** Open-ended spanner, its shaft along +z, held in the middle. */
function spannerShape(): THREE.BufferGeometry {
  const jaw = new THREE.Shape();
  const r = 0.72;
  // Round head with a slot for the nut, turned a little to the side.
  const slot = 0.3;
  const a = Math.asin(slot / r);
  jaw.absarc(0, 0, r, Math.PI / 2 + a, Math.PI / 2 - a + Math.PI * 2);
  jaw.lineTo(slot, 0.02);
  jaw.lineTo(0, -0.16);
  jaw.lineTo(-slot, 0.02);
  jaw.closePath();
  const head = new THREE.ExtrudeGeometry(jaw, { depth: 0.2, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 1, curveSegments: 14 }).translate(0, 0, -0.1);
  return join([
    block(0.36, 4.4, 0.2, 0.08),
    block(0.18, 3.2, 0.26, 0.05),
    head.rotateZ(-0.26).translate(0, 2.65, 0),
    new THREE.TorusGeometry(0.46, 0.2, 8, 18).scale(1, 1, 0.75).translate(0, -2.5, 0),
  ]).rotateX(Math.PI / 2);
}

/** Fetches what buildMechanic needs. */
export const loadMechanic = (): Promise<void> => loadFigure('mechanic');

/**
 * The mechanic: orange dungarees, a navy cap and a grey moustache to be proud
 * of; a spanner or the spray gun in the right hand. Modelled in Blender; if the
 * files did not arrive, someone put together from parts stands in.
 */
export function buildMechanic(paint: ModelMaterial): Mechanic {
  const p: Person = buildFigure('mechanic') ?? buildPerson({ skin: 0xf0b98c, top: 0x3f8f96, bottom: ORANGE, shoes: 0x4a3a34, hair: 0xb4b8c2, headgear: 'cap', eyes: 0x3f7fb0, dungarees: ORANGE, moustache: true });
  const hands = (p as Partial<Figure>).hands;
  /** In the fist, which closes round the z axis of the arm. */
  const grip = (o: THREE.Group) => {
    if (hands) {
      o.position.set(-0.4, -1.27, 0);
      hands[1].add(o);
    } else {
      o.position.set(0, -3, 0.4);
      p.elbows[1].add(o);
    }
    return o;
  };
  const spanner = grip(new THREE.Group());
  spanner.add(part(spannerShape(), 0xc9d0da, METAL));
  const gun = grip(new THREE.Group());
  // The arm points at the work: "forward" is down the arm, "up" is +z.
  const rod = (r0: number, r1: number, l: number, y: number, z: number) => new THREE.CylinderGeometry(r0, r1, l, 14).translate(0, y, z);
  gun.add(
    part(
      join([
        T(block(0.42, 0.62, 2, 0.16).rotateX(-0.12).translate(0, 0, -0.1), DARK),
        T(rod(0.42, 0.36, 2.5, -0.55, 1.15), STEEL, CHROME),
        T(rod(0.44, 0.44, 0.3, 0.5, 1.15), DARK),
        T(rod(0.24, 0.42, 0.5, -2, 1.15), YELLOW, METAL),
        T(tube([[0, -0.45, -0.55], [0, -0.75, 0], [0, -0.6, 0.75]], 0.09, 8, 6), STEEL, METAL),
        T(rod(0.3, 0.3, 0.5, 0, 0).rotateX(Math.PI / 2).translate(0, -0.9, 1.65), STEEL, METAL),
        T(rod(0.16, 0.16, 0.5, 0, 0).rotateX(Math.PI / 2).translate(0, 0.1, -1.2), STEEL, METAL),
      ]),
      0xffffff,
    ),
  );
  const cup = new THREE.Mesh(lathe([[0, 1.8], [0.5, 1.8], [0.85, 2.2], [0.85, 3.5], [0.6, 3.75], [0, 3.75]], 18).rotateX(Math.PI / 2).translate(0, -0.9, 0), paint);
  gun.add(cup);
  gun.visible = false;
  p.root.traverse((m) => {
    if (m instanceof THREE.Mesh && !m.userData.noOutline) m.castShadow = true;
  });
  return { ...p, gun, spanner, nozzle: new THREE.Vector3(0, -2.3, 1.15) };
}

/** Air hose from the compressor to the mechanic, lying about on the floor. */
export function buildHose(from: V3, to: V3): THREE.Mesh {
  const pts: V3[] = [from, [from[0] - 4, 1, from[2] + 12], [-84, 0.8, -8], [-104, 0.8, 22], [-86, 0.8, 44], [-70, 0.8, 30], [-78, 0.8, 58], [-54, 0.8, 70], [to[0] - 8, 0.8, to[2] + 8], [to[0] - 5, 1, to[2] + 1]];
  const m = part(tube(pts, 0.75, 120, 8), RED, SATIN);
  m.castShadow = m.receiveShadow = true;
  return m;
}
