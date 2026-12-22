import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Bolt, jag, lightning } from '../bolt';
import { Particles, Style } from '../particles';

const DOT: Style = { sprite: 0, life: [1, 1], size: [1, 2], color: [0xffffff, 0x000000], alpha: 1 };

function setup() {
  const scene = new THREE.Scene();
  const p = new Particles(scene, { sun: new THREE.DirectionalLight(), hemi: new THREE.HemisphereLight() });
  const camera = new THREE.PerspectiveCamera(60, 1, 1, 5000);
  camera.position.set(0, 0, 100);
  camera.updateMatrixWorld();
  const geometry = (scene.children[0] as THREE.Mesh).geometry as THREE.InstancedBufferGeometry;
  const place = (i: number) => (geometry.attributes.iPlace as THREE.InterleavedBufferAttribute).getZ(i);
  return { p, camera, geometry, place };
}

describe('particles', () => {
  it('draws them far to near and leaves out those behind the camera or not born yet', () => {
    const { p, camera, geometry, place } = setup();
    for (const z of [0, -400, 50, -100]) p.emit(DOT, 0, 0, z);
    p.emit(DOT, 0, 0, 300);
    p.emit(DOT, 0, 0, 0, 0, 0, 0, { delay: 0.5 });
    p.update(0.01, camera);
    expect(geometry.instanceCount).toBe(4);
    expect([0, 1, 2, 3].map(place)).toEqual([-400, -100, 0, 50]);
  });

  it('forgets them at the end of their life, also over long frames', () => {
    const { p, camera, geometry } = setup();
    for (let i = 0; i < 50; i++) p.emit(DOT, i, 0, 0);
    for (let t = 0; t < 1.2; t += 0.2) p.update(0.2, camera);
    expect(geometry.instanceCount).toBe(0);
  });

  it('shows a flame for one frame, whatever its length', () => {
    const { p, camera, geometry } = setup();
    p.begin();
    p.emit(DOT, 0, 0, 0);
    p.flame(0, 0, 0, 0, 80, 0, 10, 1);
    p.update(0.5, camera);
    expect(geometry.instanceCount).toBe(2);
    p.begin();
    p.update(0.1, camera);
    expect(geometry.instanceCount).toBe(1);
  });

  it('never holds more than the quality allows', () => {
    const { p, camera, geometry } = setup();
    for (let i = 0; i < 9000; i++) p.emit(DOT, 0, 0, 0);
    p.update(0.01, camera);
    expect(geometry.instanceCount).toBe(3200);
  });

  it('stops, bounces or drops what reaches the floor', () => {
    const { p, camera, geometry } = setup();
    p.emit({ ...DOT, gravity: 100 }, 0, 1, 0, 0, -50, 0, { floor: 0 });
    p.emit({ ...DOT, gravity: 100, floor: 'stop' }, 5, 1, 0, 0, -50, 0, { floor: 0 });
    p.emit({ ...DOT, gravity: 100, floor: 0.5 }, 9, 1, 0, 0, -50, 0, { floor: 0 });
    p.update(0.05, camera);
    expect(geometry.instanceCount).toBe(2);
    const a = geometry.attributes.iPlace as THREE.InterleavedBufferAttribute;
    for (let i = 0; i < 2; i++) expect(a.getY(i)).toBeGreaterThanOrEqual(0);
  });
});

describe('bolts', () => {
  it('runs from one end to the other', () => {
    const a = new THREE.Vector3(0, 100, 0);
    const b = new THREE.Vector3(10, 0, 5);
    const pts = jag(a, b, 0.2, 5);
    expect(pts).toHaveLength(33);
    expect(pts[0].equals(a) && pts[32].equals(b)).toBe(true);
  });

  it('keeps a stroke with all its branches within its buffers', () => {
    const bolt = new Bolt(0xffffff);
    for (let i = 0; i < 20; i++) lightning(bolt, new THREE.Vector3(50, 620, 0), new THREE.Vector3(), 15);
    const g = bolt.mesh.geometry;
    expect(g.drawRange.count).toBeGreaterThan(1200);
    const p = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < g.drawRange.count; i++) expect(Number.isFinite(p.getX(g.index!.getX(i)))).toBe(true);
  });
});
