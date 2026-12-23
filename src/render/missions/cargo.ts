import * as THREE from 'three';
import { WINCH } from '../../sim/constants';
import type { Game, GameEvent } from '../../sim/game';
import { bridgeLines, CargoScript, LOADS } from '../../sim/missions/cargo';
import { drapedDisc, drapedStrip, painted, paintMaterial, wear } from '../drape';
import type { Effects } from '../effects';
import { buildBroken, buildLoad, buildPallet, buildPier } from '../models/cargo';
import type { Frame, MissionView } from './view';

/** The air lift: loads on their pallets, on the cable and on their marks, and the bridge that misses a section. */
export class CargoView implements MissionView {
  readonly root = new THREE.Group();
  private readonly loads: THREE.Group[];
  private readonly broken: THREE.Group[];
  private readonly marks: THREE.Mesh[];
  private readonly lit: THREE.Texture;
  private readonly swing = { x: 0, z: 0 };
  private stream: THREE.Texture | null = null;

  constructor(game: Game, script: CargoScript, private readonly fx: Effects) {
    const isl = game.island;
    this.lit = markTexture();
    const paint = paintMaterial(this.lit);
    this.marks = script.sites.map((s, i) => {
      const { kind } = script.loads[i];
      if (kind === 'bridge') this.bridge(game, script, i);
      const m = new THREE.Mesh(drapedDisc(isl, s.x, s.z, kind === 'bridge' ? 0.01 : LOADS[kind].half + 24, (s.angle * Math.PI) / 180), paint);
      m.renderOrder = 1;
      m.receiveShadow = true;
      this.root.add(m);
      return m;
    });
    script.depots.forEach((d, i) => {
      const { kind } = script.loads[i];
      const p = buildPallet(LOADS[kind].half, kind === 'bridge' ? 13 : LOADS[kind].half * 0.8);
      p.position.set(d.x, d.y + 0.2, d.z);
      p.rotation.y = (-d.angle * Math.PI) / 180;
      this.root.add(p);
    });
    this.loads = script.loads.map((l) => {
      const m = buildLoad(l.kind);
      m.rotation.order = 'YXZ';
      this.root.add(m);
      return m;
    });
    this.broken = script.loads.map((l) => {
      const m = buildBroken(l.kind);
      m.visible = false;
      this.root.add(m);
      return m;
    });
  }

  /** Two piers, the road up to them and the stream between. */
  private bridge(game: Game, script: CargoScript, i: number): void {
    const isl = game.island;
    const s = script.sites[i];
    const a = (s.angle * Math.PI) / 180;
    const c = Math.cos(a);
    const n = Math.sin(a);
    for (const side of [-1, 1]) {
      const pier = buildPier(16);
      const along = side * (LOADS.bridge.half - 4);
      pier.position.set(s.x + c * along, s.y - 16, s.z + n * along);
      pier.rotation.y = -a + (side > 0 ? Math.PI : 0);
      this.root.add(pier);
    }
    const road = paintMaterial(roadTexture());
    const water = paintMaterial((this.stream = streamTexture()));
    const { stream, roads } = bridgeLines(s);
    for (const line of roads) this.lay(drapedStrip(isl, line, 30, 0.9, 44), road);
    for (const side of [-1, 1]) {
      const at = (d: number): [number, number] => [s.x + side * c * d, s.z + side * n * d];
      // A ramp of packed earth from the road up to the pier.
      this.root.add(ramp(at(50), at(96), 28, s.y + 7, isl.terrainHeight(...at(96)) + 0.6));
    }
    this.lay(drapedStrip(isl, stream, (t) => 46 + 8 * Math.sin(t * 17), 0.5, 70), water);
  }

  private lay(geo: THREE.BufferGeometry, mat: THREE.Material): void {
    const m = new THREE.Mesh(geo, mat);
    m.receiveShadow = true;
    m.renderOrder = 1;
    this.root.add(m);
  }

  update(f: Frame): void {
    const script = f.game.script as CargoScript;
    if (this.stream) this.stream.offset.y = -f.time * 0.35;
    const pulse = 0.72 + 0.28 * Math.sin(f.time * 4);
    script.loads.forEach((state, i) => {
      const l = f.motion.of(state);
      const m = this.loads[i];
      m.visible = l.state !== 'lost';
      this.broken[i].visible = l.state === 'lost' && l.y > 0.5;
      if (this.broken[i].visible) this.broken[i].position.set(l.x, l.y, l.z);
      m.position.set(l.x, l.y, l.z);
      let tx = 0;
      let tz = 0;
      if (l.state === 'cable' && !l.down) {
        // It hangs in line with the cable.
        const dx = f.at.x - f.man.x;
        const dy = Math.max(30, f.at.y - f.man.y);
        const dz = f.at.z - f.man.z;
        tx = Math.atan2(dx, dy);
        tz = Math.atan2(dz, dy);
        m.position.set(f.man.x, f.man.y - WINCH.feet - LOADS[l.kind].height, f.man.z);
      }
      if (l.state === 'cable') {
        const k = 1 - Math.exp(-f.dt * 9);
        this.swing.x += (tx - this.swing.x) * k;
        this.swing.z += (tz - this.swing.z) * k;
        m.rotation.set(0, 0, 0);
        m.quaternion.setFromEuler(new THREE.Euler(this.swing.z, 0, -this.swing.x)).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), (-l.angle * Math.PI) / 180));
      } else m.rotation.set(0, (-l.angle * Math.PI) / 180, 0);
      (this.marks[i].material as THREE.MeshLambertMaterial).opacity = pulse;
      this.marks[i].visible = l.state !== 'placed';
    });
  }

  event(e: GameEvent, game: Game): void {
    if (e.type === 'cargoLost') {
      if (e.wet) this.fx.splash(e.x, 0, e.z, 2.4);
      else this.fx.thud('sand', e.x, e.y, e.z, 2);
    } else if (e.type === 'cargoPlaced') {
      const y = (game.script as CargoScript).sites[e.index].y;
      this.fx.thud('sand', e.x, y, e.z, 1.2);
      this.fx.sparks(e.x, y + 26, e.z, 22, 90, y, 0xffe28a);
    } else if (e.type === 'cargoBump' && e.hard) {
      const l = (game.script as CargoScript).loads[e.index];
      this.fx.thud('sand', l.x, l.y, l.z, 1);
    }
  }
}

/** An earth ramp: from the height of the road up to the top of the pier. */
function ramp(near: [number, number], far: [number, number], width: number, top: number, foot: number): THREE.Mesh {
  const dx = far[0] - near[0];
  const dz = far[1] - near[1];
  const l = Math.hypot(dx, dz);
  const nx = (-dz / l) * (width / 2);
  const nz = (dx / l) * (width / 2);
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const N = 8;
  const earth = new THREE.Color(0xc2a06c);
  const grass = new THREE.Color(0x6fae48);
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const y = top + (foot - top) * (t * t * (3 - 2 * t));
    const x = near[0] + dx * t;
    const z = near[1] + dz * t;
    for (const [k, drop, c] of [[-1.9, 24, grass], [-1.1, 1.5, grass], [-0.9, 0, earth], [0.9, 0, earth], [1.1, 1.5, grass], [1.9, 24, grass]] as const) {
      pos.push(x + nx * k, y - drop, z + nz * k);
      col.push(c.r, c.g, c.b);
    }
    if (i < N) for (let j = 0; j < 5; j++) idx.push(i * 6 + j, i * 6 + j + 1, (i + 1) * 6 + j, i * 6 + j + 1, (i + 1) * 6 + j + 1, (i + 1) * 6 + j);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  if (g.attributes.normal.getY(2) < 0) {
    for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
    g.setIndex(idx);
    g.computeVertexNormals();
  }
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  mat.userData.own = true;
  const m = new THREE.Mesh(g, mat);
  m.receiveShadow = m.castShadow = true;
  return m;
}

/** The mark on the ground: a yellow ring with four arrows pointing in, and a cross in the middle. */
function markTexture(): THREE.Texture {
  return painted(512, (c, s) => {
    const m = s / 2;
    c.translate(m, m);
    c.fillStyle = 'rgba(20, 28, 48, 0.28)';
    c.beginPath();
    c.arc(0, 0, m * 0.94, 0, Math.PI * 2);
    c.fill();
    c.lineWidth = m * 0.1;
    c.strokeStyle = '#ffffff';
    c.beginPath();
    c.arc(0, 0, m * 0.9, 0, Math.PI * 2);
    c.stroke();
    c.strokeStyle = '#ffc21a';
    c.lineWidth = m * 0.055;
    c.stroke();
    for (let k = 0; k < 4; k++) {
      c.rotate(Math.PI / 2);
      c.fillStyle = '#ffc21a';
      c.beginPath();
      c.moveTo(0, -m * 0.36);
      c.lineTo(m * 0.17, -m * 0.62);
      c.lineTo(m * 0.07, -m * 0.62);
      c.lineTo(m * 0.07, -m * 0.8);
      c.lineTo(-m * 0.07, -m * 0.8);
      c.lineTo(-m * 0.07, -m * 0.62);
      c.lineTo(-m * 0.17, -m * 0.62);
      c.closePath();
      c.fill();
    }
    c.fillStyle = '#ffffff';
    c.fillRect(-m * 0.2, -m * 0.035, m * 0.4, m * 0.07);
    c.fillRect(-m * 0.035, -m * 0.2, m * 0.07, m * 0.4);
    c.setTransform(1, 0, 0, 1, 0, 0);
    wear(c, s, 420, 7);
  });
}

/** Trodden earth with two wheel tracks and ragged edges, repeated along the road. */
function roadTexture(): THREE.Texture {
  const t = painted(256, (c, s) => {
    for (let y = 0; y < s; y += 2) {
      const e = 14 + 6 * Math.sin((y / s) * Math.PI * 4) + 4 * Math.sin((y / s) * Math.PI * 10 + 1);
      const g = c.createLinearGradient(e, 0, s - e, 0);
      g.addColorStop(0, 'rgba(196, 164, 112, 0)');
      g.addColorStop(0.1, 'rgba(196, 164, 112, 0.9)');
      g.addColorStop(0.27, 'rgba(158, 124, 80, 1)');
      g.addColorStop(0.36, 'rgba(202, 172, 122, 1)');
      g.addColorStop(0.64, 'rgba(202, 172, 122, 1)');
      g.addColorStop(0.73, 'rgba(158, 124, 80, 1)');
      g.addColorStop(0.9, 'rgba(196, 164, 112, 0.9)');
      g.addColorStop(1, 'rgba(196, 164, 112, 0)');
      c.fillStyle = g;
      c.fillRect(e, y, s - 2 * e, 2);
    }
    for (let i = 0; i < 260; i++) {
      c.fillStyle = i % 2 ? 'rgba(120, 92, 58, 0.35)' : 'rgba(232, 208, 164, 0.4)';
      c.beginPath();
      c.arc(30 + ((i * 97) % 196), (i * 61) % 256, 1 + (i % 4), 0, Math.PI * 2);
      c.fill();
    }
  });
  t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** Running water between muddy banks: long light ripples that wrap round, so it can flow. */
function streamTexture(): THREE.Texture {
  const t = painted(256, (c, s) => {
    const g = c.createLinearGradient(0, 0, s, 0);
    for (const [at, color] of [[0, 'rgba(150, 120, 74, 0)'], [0.07, 'rgba(150, 120, 74, 0.95)'], [0.13, 'rgba(120, 98, 62, 1)'], [0.17, 'rgba(98, 176, 178, 1)'], [0.32, 'rgba(38, 140, 176, 1)'], [0.68, 'rgba(38, 140, 176, 1)'], [0.83, 'rgba(98, 176, 178, 1)'], [0.87, 'rgba(120, 98, 62, 1)'], [0.93, 'rgba(150, 120, 74, 0.95)'], [1, 'rgba(150, 120, 74, 0)']] as const) g.addColorStop(at, color);
    c.fillStyle = g;
    c.fillRect(0, 0, s, s);
    c.lineCap = 'round';
    for (let i = 0; i < 46; i++) {
      const x = 52 + ((i * 53) % 152);
      const y = (i * 97) % s;
      const l = 16 + ((i * 29) % 34);
      c.strokeStyle = i % 3 ? 'rgba(170, 228, 236, 0.55)' : 'rgba(255, 255, 255, 0.75)';
      c.lineWidth = 1.5 + (i % 3);
      for (const o of [0, -s]) {
        c.beginPath();
        c.moveTo(x, y + o);
        c.quadraticCurveTo(x + (i % 2 ? 7 : -7), y + o + l / 2, x, y + o + l);
        c.stroke();
      }
    }
  });
  t.wrapT = THREE.RepeatWrapping;
  return t;
}
