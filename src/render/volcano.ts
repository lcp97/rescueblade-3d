import * as THREE from 'three';
import type { Game } from '../sim/game';

/**
 * Level 9: the lava pool glowing in the crater, the smoke column rising
 * from it and embers thrown up now and then (VOLCAN backdrop, remake).
 */

const SMOKE = 48;
const EMBERS = 30;

export class VolcanoLayer {
  private group = new THREE.Group();
  private lava: THREE.Mesh | null = null;
  private glow: THREE.PointLight | null = null;
  private smoke: { mesh: THREE.Mesh; vel: THREE.Vector3; age: number; life: number }[] = [];
  private embers: { mesh: THREE.Mesh; vel: THREE.Vector3; age: number }[] = [];
  private next = 0;
  private puffGeo = new THREE.IcosahedronGeometry(1, 1);
  private emberGeo = new THREE.SphereGeometry(1.2, 6, 4);

  constructor(private readonly scene: THREE.Scene) {
    scene.add(this.group);
  }

  build(game: Game): void {
    this.scene.remove(this.group);
    this.group.traverse((n) => {
      const m = n as THREE.Mesh;
      if (m.geometry && m.geometry !== this.puffGeo && m.geometry !== this.emberGeo) m.geometry.dispose();
    });
    this.group = new THREE.Group();
    this.scene.add(this.group);
    this.lava = null;
    this.glow = null;
    this.smoke = [];
    this.embers = [];
    if (!game.level.volcano) return;
    const pool = game.island.lavaPool();
    // Lava: a bright crust with darker cooling patches, drawn as a disc filling the crater floor.
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d')!;
    const grad = g.createRadialGradient(64, 64, 4, 64, 64, 64);
    grad.addColorStop(0, '#fff3a0');
    grad.addColorStop(0.45, '#ff9a1f');
    grad.addColorStop(1, '#c2290f');
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
    for (let k = 0; k < 26; k++) {
      g.fillStyle = `rgba(70, 20, 10, ${0.25 + (k % 4) * 0.1})`;
      g.beginPath();
      g.arc((k * 47) % 128, (k * 83) % 128, 4 + (k % 5) * 3, 0, Math.PI * 2);
      g.fill();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.lava = new THREE.Mesh(new THREE.CircleGeometry(pool.radius * 1.35, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: tex, fog: false }));
    this.lava.position.y = pool.y;
    this.lava.userData.noOutline = true;
    this.group.add(this.lava);
    this.glow = new THREE.PointLight(0xff6a1f, 3, 700, 1.2);
    this.glow.position.set(0, pool.y + 40, 0);
    this.group.add(this.glow);
    for (let i = 0; i < SMOKE; i++) {
      const m = new THREE.Mesh(this.puffGeo, new THREE.MeshLambertMaterial({ color: 0x3a3236, transparent: true, opacity: 0, depthWrite: false }));
      m.visible = false;
      m.userData.noOutline = true;
      this.group.add(m);
      this.smoke.push({ mesh: m, vel: new THREE.Vector3(), age: 0, life: 1 });
    }
    for (let i = 0; i < EMBERS; i++) {
      const m = new THREE.Mesh(this.emberGeo, new THREE.MeshBasicMaterial({ color: 0xffb02e }));
      m.visible = false;
      this.group.add(m);
      this.embers.push({ mesh: m, vel: new THREE.Vector3(), age: 0 });
    }
  }

  update(game: Game, time: number, dt: number): void {
    if (!this.lava || !game.level.volcano) return;
    const pool = game.island.lavaPool();
    this.lava.rotation.y = time * 0.02;
    this.lava.position.y = pool.y + Math.sin(time * 0.7) * 0.8;
    if (this.glow) this.glow.intensity = 2.6 + Math.sin(time * 3.1) * 0.4 + Math.sin(time * 7.3) * 0.2;
    // A puff of smoke leaves the crater every few frames and rises, drifting with the wind.
    this.next -= dt;
    if (this.next <= 0) {
      this.next = 0.12;
      const p = this.smoke.find((s) => !s.mesh.visible);
      if (p) {
        const a = Math.random() * Math.PI * 2;
        const r = Math.random() * pool.radius * 0.7;
        p.mesh.visible = true;
        p.age = 0;
        p.life = 5 + Math.random() * 3;
        p.mesh.position.set(Math.cos(a) * r, pool.y + 10, Math.sin(a) * r);
        p.vel.set((Math.random() - 0.5) * 8, 28 + Math.random() * 12, (Math.random() - 0.5) * 8);
      }
      if (Math.random() < 0.35) {
        const e = this.embers.find((s) => !s.mesh.visible);
        if (e) {
          const a = Math.random() * Math.PI * 2;
          e.mesh.visible = true;
          e.age = 0;
          e.mesh.position.set(Math.cos(a) * 20, pool.y + 4, Math.sin(a) * 20);
          e.vel.set(Math.cos(a) * (20 + Math.random() * 30), 70 + Math.random() * 60, Math.sin(a) * (20 + Math.random() * 30));
        }
      }
    }
    const wind = game.wind;
    for (const p of this.smoke) {
      if (!p.mesh.visible) continue;
      p.age += dt;
      const f = p.age / p.life;
      if (f >= 1) {
        p.mesh.visible = false;
        continue;
      }
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.position.x += wind.x * 400 * dt;
      p.mesh.position.z += wind.z * 400 * dt;
      p.mesh.scale.setScalar(14 + f * 70);
      (p.mesh.material as THREE.MeshLambertMaterial).opacity = 0.7 * Math.min(1, f * 6) * (1 - f);
    }
    for (const e of this.embers) {
      if (!e.mesh.visible) continue;
      e.age += dt;
      e.vel.y -= 90 * dt;
      e.mesh.position.addScaledVector(e.vel, dt);
      if (e.mesh.position.y < game.island.terrainHeight(e.mesh.position.x, e.mesh.position.z) || e.age > 4) e.mesh.visible = false;
    }
  }
}
