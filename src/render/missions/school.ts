import * as THREE from 'three';
import type { Game } from '../../sim/game';
import { MarksScript, SCHOOL, SlalomScript } from '../../sim/missions/school';
import { drapedDisc, painted, paintMaterial, wear } from '../drape';
import { finish, join, part, tinted, tube, V3, block, hoop } from '../kit';
import { toonUnique } from '../toon';
import type { Frame, MissionView } from './view';

const NEXT = new THREE.Color(0xffd23f);
const DONE = new THREE.Color(0x4fd080);
const LATER = new THREE.Color(0xf0642d);
/** Radius of the tube of an arch. */
const TUBE = 5;

/** Lesson 1: an inflatable arch over each gate, as high as the copter may pass. */
export class SlalomView implements MissionView {
  readonly root = new THREE.Group();
  private readonly arches: { root: THREE.Group; paint: THREE.MeshToonMaterial; sign: THREE.Mesh }[];

  constructor(game: Game, script: SlalomScript) {
    this.arches = script.gates.map((g, i) => {
      const a = buildArch(i + 1);
      a.root.position.set(g.x, 0, g.z);
      a.root.rotation.y = -g.angle;
      // The number faces the way one comes from.
      const from = i ? script.gates[i - 1] : game.copter;
      const front = (g.x - from.x) * -Math.sin(g.angle) + (g.z - from.z) * Math.cos(g.angle);
      if (front > 0) a.root.rotation.y += Math.PI;
      this.root.add(a.root);
      return a;
    });
  }

  update(f: Frame): void {
    const script = f.game.script as SlalomScript;
    script.gates.forEach((g, i) => {
      const a = this.arches[i];
      const next = i === script.next;
      a.paint.color.copy(i < script.next ? DONE : next ? NEXT : LATER);
      if (next) a.paint.color.multiplyScalar(0.86 + 0.14 * Math.sin(f.time * 6));
      a.root.position.y = f.game.island.swellAt(g.x, g.z, f.tick) * 0.6 + Math.sin(f.time * 1.3 + i) * 0.8;
      // Full of air, it sways.
      a.root.rotation.x = Math.sin(f.time * 0.9 + i * 2) * 0.03;
      const s = next ? 1 + 0.02 * Math.sin(f.time * 6) : 1;
      a.root.scale.set(1, s, 1);
    });
  }
}

function buildArch(n: number): { root: THREE.Group; paint: THREE.MeshToonMaterial; sign: THREE.Mesh } {
  const root = new THREE.Group();
  const half = SCHOOL.gateHalf;
  const top = SCHOOL.gateHigh + TUBE + 14;
  const path: V3[] = [];
  for (let i = 0; i <= 24; i++) {
    // A softened square: straight legs and a rounded top.
    const a = Math.PI * (1 - i / 24);
    const soft = (v: number) => Math.sign(v) * Math.abs(v) ** 0.55;
    path.push([soft(Math.cos(a)) * half, 4 + soft(Math.sin(a)) * (top - 4), 0]);
  }
  const paint = toonUnique(LATER, { gloss: 0.3, tex: 'canvas' });
  const arch = new THREE.Mesh(tube(path, TUBE, 72, 14), paint);
  arch.castShadow = true;
  root.add(arch);
  // White bands where the lengths of cloth are sewn together, floats at the feet.
  const curve = new THREE.CatmullRomCurve3(path.map((p) => new THREE.Vector3(...p)));
  const bands: THREE.BufferGeometry[] = [];
  const up = new THREE.Vector3(0, 1, 0);
  for (let k = 1; k < 12; k++) {
    const t = curve.getTangentAt(k / 12);
    const p = curve.getPointAt(k / 12);
    const m = new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(up, t)).setPosition(p);
    bands.push(tinted(new THREE.CylinderGeometry(TUBE + 0.5, TUBE + 0.5, 3.4, 18, 1), 0xffffff, { tex: 'canvas' }).applyMatrix4(m));
  }
  for (const x of [-half, half]) bands.push(tinted(hoop(8.5, 3.2, 24, 10).translate(x, 2.5, 0), 0xffffff, { gloss: 0.2 }), tinted(block(4, 5, 4, 1).translate(x, 4, 0), 0x2a2d38));
  root.add(finish(new THREE.Group().add(part(join(bands), 0xffffff)), { shade: 0 }));
  const face = painted(256, (c, s) => {
    c.fillStyle = '#ffffff';
    c.beginPath();
    c.roundRect(4, 44, s - 8, s - 88, 26);
    c.fill();
    c.lineWidth = 12;
    c.strokeStyle = '#0a1a36';
    c.stroke();
    c.fillStyle = '#0a1a36';
    c.font = "italic 700 170px 'Barlow Condensed', 'Arial Narrow', sans-serif";
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(String(n), s / 2 - 6, s / 2 + 10);
  });
  const mat = new THREE.MeshBasicMaterial({ map: face, color: 0xeef2f6, transparent: true });
  mat.userData.own = true;
  mat.addEventListener('dispose', () => face.dispose());
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(36, 36), mat);
  sign.position.set(0, top - 1, -TUBE - 1.2);
  sign.rotation.y = Math.PI;
  root.add(sign);
  return { root, paint, sign };
}

/** Lesson 2: a target painted where to land, a mast with a flag beside it, and the marks left by those who did. */
export class MarksView implements MissionView {
  readonly root = new THREE.Group();
  private readonly discs: { ring: THREE.Mesh; glow: THREE.Mesh | null }[];

  constructor(game: Game, script: MarksScript) {
    const target = paintMaterial(targetTexture());
    const done = paintMaterial(doneTexture());
    this.discs = script.marks.map((m, i) => {
      const last = i === script.marks.length - 1;
      const ring = new THREE.Mesh(drapedDisc(game.island, m.x, m.z, last ? 22 : SCHOOL.markRadius, 0, last ? 1 : 0.8), last ? done : target);
      ring.receiveShadow = true;
      ring.renderOrder = 1;
      ring.visible = !last;
      this.root.add(ring);
      let glow: THREE.Mesh | null = null;
      if (!last) {
        glow = new THREE.Mesh(drapedDisc(game.island, m.x, m.z, 14, 0, 1), done);
        glow.renderOrder = 2;
        this.root.add(glow);
        for (const a of [0.6, 2.7, 4.8]) this.root.add(flag(game, m.x + Math.cos(a) * 68, m.z + Math.sin(a) * 68));
      }
      return { ring, glow };
    });
  }

  update(f: Frame): void {
    const script = f.game.script as MarksScript;
    script.marks.forEach((m, i) => {
      const d = this.discs[i];
      if (d.glow) d.glow.visible = m.off >= 0;
    });
  }
}

function flag(game: Game, x: number, z: number): THREE.Object3D {
  const g = new THREE.Group();
  g.add(
    part(
      join([
        tinted(new THREE.CylinderGeometry(0.5, 0.7, 26, 8).translate(0, 13, 0), 0xffffff, { gloss: 0.2 }),
        tinted(new THREE.ConeGeometry(5, 15, 3, 1).scale(1, 1, 0.12).rotateZ(-Math.PI / 2).translate(7.5, 21, 0), 0xf0642d, { tex: 'canvas' }),
        tinted(new THREE.SphereGeometry(1.1, 10, 8).translate(0, 26.5, 0), 0xffd23f, { gloss: 0.6 }),
      ]),
      0xffffff,
    ),
  );
  finish(g, { shade: 0 });
  g.position.set(x, game.island.terrainHeight(x, z) - 1, z);
  g.rotation.y = x;
  return g;
}

/** Rings from the outside in, white and orange, with the middle marked by a cross. */
function targetTexture(): THREE.Texture {
  return painted(1024, (c, s) => {
    const m = s / 2;
    c.translate(m, m);
    const disc = (r: number, style: string) => {
      c.fillStyle = style;
      c.beginPath();
      c.arc(0, 0, m * r, 0, Math.PI * 2);
      c.fill();
    };
    const hole = (r: number) => {
      c.globalCompositeOperation = 'destination-out';
      disc(r, '#000');
      c.globalCompositeOperation = 'source-over';
    };
    disc(0.98, '#ffffff');
    hole(0.9);
    disc(0.7, '#f0642d');
    hole(0.6);
    disc(0.4, '#ffffff');
    disc(0.36, '#f0642d');
    disc(0.19, '#ffffff');
    c.fillStyle = '#0a1a36';
    c.fillRect(-m * 0.13, -m * 0.016, m * 0.26, m * 0.032);
    c.fillRect(-m * 0.016, -m * 0.13, m * 0.032, m * 0.26);
    c.fillStyle = '#ffffff';
    for (let k = 0; k < 12; k++) {
      c.rotate(Math.PI / 6);
      c.fillRect(-m * 0.012, -m * 0.86, m * 0.024, m * 0.12);
    }
    c.setTransform(1, 0, 0, 1, 0, 0);
    wear(c, s, 900, 3);
  });
}

function doneTexture(): THREE.Texture {
  return painted(256, (c, s) => {
    c.fillStyle = '#4fd080';
    c.beginPath();
    c.arc(s / 2, s / 2, s * 0.47, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = '#ffffff';
    c.lineWidth = s * 0.11;
    c.lineCap = c.lineJoin = 'round';
    c.beginPath();
    c.moveTo(s * 0.28, s * 0.52);
    c.lineTo(s * 0.44, s * 0.68);
    c.lineTo(s * 0.74, s * 0.34);
    c.stroke();
  });
}
