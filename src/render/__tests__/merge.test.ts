import { existsSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, test } from 'vitest';
import { part, surfaced } from '../kit';
import { terrainIndex } from '../world';
import { mergeInCells, mergeInLods, mergeRigid, toPart } from '../merge';
import { LAYERS, layerIndex, packTiles, SURFACES, surfaceId } from '../surfaces';
import { toon, toonUnique } from '../toon';

const meshes = (o: THREE.Object3D) => {
  const list: THREE.Mesh[] = [];
  o.traverse((n) => {
    if (n instanceof THREE.Mesh && (n.material as THREE.Material).visible) list.push(n);
  });
  return list;
};
const triangles = (o: THREE.Object3D) => meshes(o).reduce((t, m) => t + m.geometry.index!.count / 3, 0);

describe('mergeRigid', () => {
  test('parts of different colours become one mesh with the colours in the vertices', () => {
    const root = new THREE.Group();
    const a = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), toon(0xff0000));
    const b = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), toon(0x0000ff));
    b.position.x = 5;
    root.add(a, b);
    mergeRigid(root);
    const out = meshes(root);
    expect(out).toHaveLength(1);
    expect(triangles(root)).toBe(24);
    const color = out[0].geometry.attributes.color;
    expect([color.getX(0), color.getZ(0)]).toEqual([1, 0]);
    // A box has 24 corners, stored once each: the second box starts there.
    expect([color.getX(24), color.getZ(24)]).toEqual([0, 1]);
    // The second box kept its place.
    out[0].geometry.computeBoundingBox();
    expect(out[0].geometry.boundingBox!.max.x).toBeCloseTo(5.5);
  });

  test('what hangs under a joint is merged in the joint and still moves with it', () => {
    const root = new THREE.Group();
    const arm = new THREE.Group();
    arm.position.y = 10;
    root.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), toon(0xffffff)));
    arm.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), toon(0xffffff)), new THREE.Mesh(new THREE.SphereGeometry(1, 6, 4), toon(0x00ff00)));
    root.add(arm);
    mergeRigid(root, [arm]);
    expect(meshes(root)).toHaveLength(2);
    expect(arm.children).toHaveLength(1);
    const g = (arm.children[0] as THREE.Mesh).geometry;
    g.computeBoundingBox();
    // In the arm's own space: not moved up by the arm's position.
    expect(g.boundingBox!.max.y).toBeCloseTo(1);
  });

  test('skipped nodes, changing colours, transparent and hidden parts are left alone', () => {
    const root = new THREE.Group();
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(1, 6, 4), toonUnique(0xffff00));
    const glass = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.5 }));
    const mark = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), toon(0x111111));
    mark.visible = false;
    const light = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xff0000 }));
    root.add(lamp, glass, mark, light, new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), toon(0x00ff00)));
    mergeRigid(root, [], [light]);
    expect(root.children).toContain(lamp);
    expect(root.children).toContain(glass);
    expect(root.children).toContain(mark);
    expect(root.children).toContain(light);
    expect(root.children).toHaveLength(5);
  });

  test('a mirrored part keeps facing outwards', () => {
    const root = new THREE.Group();
    const m = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), toon(0xffffff));
    m.scale.x = -1;
    m.position.x = 10;
    root.add(m);
    mergeRigid(root);
    const g = (root.children[0] as THREE.Mesh).geometry;
    const p = g.attributes.position;
    const index = g.index!;
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const c = new THREE.Vector3();
    const centre = new THREE.Vector3(10, 0, 0);
    for (let i = 0; i < index.count; i += 3) {
      a.fromBufferAttribute(p, index.getX(i));
      b.fromBufferAttribute(p, index.getX(i + 1));
      c.fromBufferAttribute(p, index.getX(i + 2));
      const normal = b.clone().sub(a).cross(c.clone().sub(a));
      expect(normal.dot(a.clone().sub(centre))).toBeGreaterThan(0);
    }
  });

  test('gloss and glow go into the vertices, so shiny and matt parts share one mesh', () => {
    const root = new THREE.Group();
    root.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), toon(0xffffff, { gloss: 1 })), new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), toon(0xffffff, { glow: 1 })));
    mergeRigid(root);
    const out = meshes(root);
    expect(out).toHaveLength(1);
    const surf = out[0].geometry.attributes.surf;
    expect([surf.getX(0), surf.getY(0)]).toEqual([1, 0]);
    expect([surf.getX(24), surf.getY(24)]).toEqual([0, 1]);
  });

  test('outline hulls merge apart from the painted parts', () => {
    const root = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), toon(0xff0000));
    const hull = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.2, 1.2), new THREE.MeshBasicMaterial({ color: 0, side: THREE.BackSide }));
    hull.userData.noOutline = true;
    body.add(hull);
    body.castShadow = true;
    root.add(body);
    mergeRigid(root);
    const out = meshes(root);
    expect(out).toHaveLength(2);
    expect(out.filter((m) => m.userData.noOutline)).toHaveLength(1);
    expect(out.filter((m) => m.castShadow)).toHaveLength(1);
  });
});

describe('mergeInCells', () => {
  test('parts are grouped by map cell, each with its own culling sphere', () => {
    const parts = [0, 10, 500, 510].map((x) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), toon(0x00ff00));
      return { ...toPart(m, new THREE.Matrix4().makeTranslation(x, 0, 0)), x, z: 0 };
    });
    const group = mergeInCells(parts, 300, 5);
    expect(group.children).toHaveLength(2);
    const spheres = group.children.map((c) => (c as THREE.Mesh).geometry.boundingSphere!);
    expect(spheres.map((s) => Math.round(s.center.x)).sort((a, b) => a - b)).toEqual([5, 505]);
    expect(spheres[0].radius).toBeLessThan(20);
  });
});

describe('mergeInLods', () => {
  test('each cell has its near and its far meshes, still in map coordinates', () => {
    const at = (size: number) =>
      [10, 500].map((x) => ({ ...toPart(new THREE.Mesh(new THREE.BoxGeometry(size, size, size), toon(0x00ff00)), new THREE.Matrix4().makeTranslation(x, 0, 0)), x, z: 0 }));
    const lods = mergeInLods(at(4), at(2), 300, 850);
    expect(lods).toHaveLength(2);
    const box = new THREE.Box3();
    for (const [i, x] of [10, 500].entries()) {
      const [near, far] = lods[i].levels;
      expect([near.distance, far.distance]).toEqual([0, 850]);
      lods[i].updateMatrixWorld(true);
      expect(box.setFromObject(near.object).getCenter(new THREE.Vector3()).x).toBeCloseTo(x);
      expect(box.getSize(new THREE.Vector3()).x).toBeCloseTo(4);
      expect(box.setFromObject(far.object).getSize(new THREE.Vector3()).x).toBeCloseTo(2);
    }
  });

  test('the simple shapes throw the shadows, seen by the sun and never by the camera', () => {
    const at = (size: number) =>
      [10, 310].map((x) => {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(size, size, size), toon(0x00ff00));
        mesh.castShadow = true;
        return { ...toPart(mesh, new THREE.Matrix4().makeTranslation(x, 0, 0)), x, z: 0 };
      });
    const root = new THREE.Group().add(...mergeInLods(at(4), at(2), 300, 850));
    root.updateMatrixWorld(true);
    const casting = meshes(root).filter((m) => m.castShadow);
    // One for both cells, made of the far shapes.
    expect(casting).toHaveLength(1);
    expect(casting[0].geometry.index!.count / 3).toBe(24);
    const seen = (cam: THREE.Camera) => {
      cam.position.set(10, 0, 100);
      cam.updateMatrixWorld();
      return casting[0].intersectsFrustum(new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)));
    };
    expect(seen(new THREE.PerspectiveCamera(60, 1, 1, 1000))).toBe(false);
    expect(seen(new THREE.OrthographicCamera(-50, 50, 50, -50, 1, 1000))).toBe(true);
  });
});

describe('painted surfaces', () => {
  const surfaceAt = (g: THREE.BufferGeometry, i: number) => Math.round(g.attributes.surf.getZ(i) * 255);
  const grainAt = (g: THREE.BufferGeometry, i: number) => new THREE.Vector4().fromBufferAttribute(g.attributes.tangent as THREE.BufferAttribute, i);

  test('parts of different surfaces share a mesh and each keeps its own', () => {
    const root = new THREE.Group();
    root.add(part(new THREE.BoxGeometry(4, 4, 4), 0x885522, { tex: 'wood' }), part(new THREE.BoxGeometry(4, 4, 4), 0xaa4433, { tex: 'brick' }));
    mergeRigid(root);
    const out = meshes(root);
    expect(out).toHaveLength(1);
    expect(surfaceAt(out[0].geometry, 0)).toBe(surfaceId('wood'));
    expect(surfaceAt(out[0].geometry, 24)).toBe(surfaceId('brick'));
  });

  test('a surface stamped on a shape wins over the one of its material', () => {
    const root = new THREE.Group();
    root.add(part(surfaced(new THREE.BoxGeometry(4, 4, 4), 'bark'), 0x885522, { tex: 'paint' }), part(new THREE.BoxGeometry(4, 4, 4), 0xffffff, { tex: 'paint' }));
    mergeRigid(root);
    expect(surfaceAt(meshes(root)[0].geometry, 0)).toBe(surfaceId('bark'));
    expect(surfaceAt(meshes(root)[0].geometry, 24)).toBe(surfaceId('paint'));
  });

  test('the grain of a plank follows its long side, and turns with it', () => {
    const root = new THREE.Group();
    const plank = part(new THREE.BoxGeometry(20, 1, 3), 0x885522, { tex: 'wood' });
    plank.rotation.z = Math.PI / 2;
    root.add(plank, part(new THREE.BoxGeometry(20, 1, 3), 0x885522, { tex: 'wood' }));
    mergeRigid(root);
    const g = meshes(root)[0].geometry;
    expect(Math.abs(grainAt(g, 0).y)).toBeCloseTo(1, 1);
    expect(Math.abs(grainAt(g, 24).x)).toBeCloseTo(1, 1);
  });

  test('walls remember how far they were turned', () => {
    const root = new THREE.Group();
    const wall = part(new THREE.BoxGeometry(10, 10, 10), 0xffffff, { tex: 'brick' });
    wall.rotation.y = Math.PI / 4;
    root.add(wall, part(new THREE.BoxGeometry(10, 10, 10), 0xffffff, { tex: 'brick' }));
    mergeRigid(root);
    const g = meshes(root)[0].geometry;
    expect(grainAt(g, 0).w * Math.PI).toBeCloseTo(Math.PI / 4, 1);
    expect(grainAt(g, 24).w).toBeCloseTo(0, 2);
  });

  test('every layer has its texture, and the ids fit in a byte', () => {
    for (const name of LAYERS) expect(existsSync(`public/textures/${name}.webp`), name).toBe(true);
    expect(Object.keys(SURFACES).length).toBeLessThan(255);
    for (const [name, s] of Object.entries(SURFACES)) expect(layerIndex(s.layer), name).toBeGreaterThanOrEqual(0);
  });

  test('the four tiles of an image go into the four channels, upside down', () => {
    // 4 x 4 image, 2 px tiles: the red channel holds the number of the pixel.
    const src = new Uint8ClampedArray(64).map((_, i) => (i % 4 ? 0 : i / 4));
    const out = new Uint8Array(16);
    packTiles(src, 2, out, 0);
    // First texel: bottom left of tone, relief x, relief y, mask.
    expect([...out.slice(0, 4)]).toEqual([4, 12, 14, 6]);
    expect([...out.slice(8, 12)]).toEqual([0, 8, 10, 2]);
  });
});

describe('terrainIndex', () => {
  /** Area, on the map, of the triangles, and the grid points used along the edge. */
  const measure = (step: number) => {
    const row = 9;
    const idx = terrainIndex(row, 0, 0, 8, 8, step);
    let area = 0;
    let least = Infinity;
    const edge = new Set<number>();
    for (let k = 0; k < idx.length; k += 3) {
      const [a, b, c] = [idx[k], idx[k + 1], idx[k + 2]].map((v) => [v % row, Math.floor(v / row)]);
      const s = ((c[0] - a[0]) * (b[1] - a[1]) - (b[0] - a[0]) * (c[1] - a[1])) / 2;
      least = Math.min(least, s);
      area += s;
      for (const [x, z] of [a, b, c]) if (x === 0 || z === 0 || x === 8 || z === 8) edge.add(z * row + x);
    }
    return { area, least, edge: edge.size, n: idx.length / 3 };
  };

  test('covers the tile at every step, all facing up, with every point of the edge', () => {
    for (const step of [1, 2, 4]) {
      const m = measure(step);
      expect(m.area).toBe(64);
      expect(m.least).toBeGreaterThan(0);
      expect(m.edge).toBe(32);
    }
  });

  test('uses far fewer triangles further away', () => {
    expect(measure(4).n).toBeLessThan(measure(1).n / 2.5);
  });
});
