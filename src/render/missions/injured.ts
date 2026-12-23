import * as THREE from 'three';
import type { Game } from '../../sim/game';
import { painted } from '../drape';
import type { Frame, MissionView } from './view';

/** A badge with a red cross over whoever is hurt, with a ring that runs out with the time left. */
export class InjuredView implements MissionView {
  readonly root = new THREE.Group();
  private readonly badges: { sprite: THREE.Sprite; tex: THREE.CanvasTexture; shown: number }[];

  constructor(game: Game) {
    this.badges = game.survivors.map(() => {
      const tex = painted(128, () => {});
      const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, fog: false });
      mat.userData.own = true;
      mat.addEventListener('dispose', () => tex.dispose());
      const sprite = new THREE.Sprite(mat);
      sprite.renderOrder = 20;
      sprite.visible = false;
      this.root.add(sprite);
      return { sprite, tex, shown: -1 };
    });
  }

  update(f: Frame): void {
    f.game.survivors.forEach((state, i) => {
      const b = this.badges[i];
      const s = f.motion.of(state);
      const inj = state.injury;
      b.sprite.visible = !!inj && (state.state === 'waiting' || state.state === 'cable');
      if (!inj || !b.sprite.visible) return;
      const step = Math.ceil((inj.left / inj.total) * 40);
      if (step !== b.shown) {
        b.shown = step;
        draw(b.tex.image as HTMLCanvasElement, step / 40);
        b.tex.needsUpdate = true;
      }
      const d = f.camera.position.distanceTo(b.sprite.position);
      const urgent = inj.left > 0 && inj.left < 45 * 30 ? 1 + 0.16 * Math.sin(f.time * 9) : 1;
      // Readable from far away, and never bigger than he is from close by.
      b.sprite.scale.setScalar(Math.min(60, Math.max(15, d * 0.036)) * urgent);
      const y = state.state === 'cable' ? f.man.y - 6 : s.y;
      const [x, z] = state.state === 'cable' ? [f.man.x, f.man.z] : [s.x, s.z];
      b.sprite.position.set(x, y + 38 + b.sprite.scale.y * 0.4 + Math.sin(f.time * 2 + i) * 1.5, z);
    });
  }
}

function draw(canvas: HTMLCanvasElement, left: number): void {
  const c = canvas.getContext('2d')!;
  const m = canvas.width / 2;
  c.clearRect(0, 0, m * 2, m * 2);
  const out = left <= 0;
  c.fillStyle = '#0a1a36';
  c.beginPath();
  c.arc(m, m, m * 0.97, 0, Math.PI * 2);
  c.fill();
  c.lineWidth = m * 0.17;
  c.strokeStyle = '#3a4a68';
  c.beginPath();
  c.arc(m, m, m * 0.83, 0, Math.PI * 2);
  c.stroke();
  c.strokeStyle = left > 0.5 ? '#5fdc93' : left > 0.25 ? '#ffc83d' : '#ff5a48';
  c.beginPath();
  c.arc(m, m, m * 0.83, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * left);
  c.stroke();
  c.fillStyle = out ? '#b4c3dc' : '#ffffff';
  c.beginPath();
  c.arc(m, m, m * 0.7, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = out ? '#5a6a86' : '#e0201c';
  c.fillRect(m * 0.52, m * 0.83, m * 0.96, m * 0.34);
  c.fillRect(m * 0.83, m * 0.52, m * 0.34, m * 0.96);
}
