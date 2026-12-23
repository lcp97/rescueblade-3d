import * as THREE from 'three';
import { rng, type Island } from '../../sim/island';
import { stiffShape } from '../creature';
import type { Effects } from '../effects';
import { part } from '../kit';
import { buildCoral, kelpGeo, reefFishGeo } from '../models';
import { HAZE } from '../sky';
import { type ModelMaterial, toon } from '../toon';
import { KING_CHANCE, SHOALS } from '../traits';
import { own } from './view';
import type { Frame } from './view';

/** How the kelp leans and the fish wriggle: added to the vertex shader of a shared-looking toon material. */
function moving(kind: 'kelp' | 'fish', like: ModelMaterial = toon(0xffffff, { painted: true, tex: 'skin', side: kind === 'kelp' ? THREE.DoubleSide : THREE.FrontSide })): THREE.Material {
  const m = own(like.clone());
  const inner = m.onBeforeCompile.bind(m) as (shader: THREE.WebGLProgramParametersWithUniforms) => void;
  m.onBeforeCompile = (shader: THREE.WebGLProgramParametersWithUniforms) => {
    inner(shader);
    shader.uniforms.uHazeTime = HAZE.uHazeTime;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform float uHazeTime;').replace(
      '#include <begin_vertex>',
      kind === 'kelp'
        ? `#include <begin_vertex>
           {
             vec2 at = instanceMatrix[3].xz;
             float up = max(0.0, transformed.y);
             float t = uHazeTime * 0.9 + at.x * 0.01 + at.y * 0.013;
             transformed.x += sin(t + up * 0.035) * up * 0.11 + up * 0.05;
             transformed.z += cos(t * 0.8 + up * 0.03) * up * 0.08;
           }`
        : `#include <begin_vertex>
           transformed.z += sin(uHazeTime * 11.0 + instanceMatrix[3].x * 0.4 + transformed.x * 0.9) * (0.25 - transformed.x * 0.09);`,
    );
  };
  m.customProgramCacheKey = () => `${m.type}|undersea|${kind}|${!!like.map}`;
  return m;
}

/** Nearer than NEAR px the corals and the kelp are drawn in full, up to FAR as plain ones; the water hides the rest. */
const NEAR = 260;
const FAR = 1000;

/** One kind of coral or kelp: where each one stands, and the meshes that draw those in view. */
class Bed {
  private readonly at: THREE.Sphere[];

  constructor(private readonly places: THREE.Matrix4[], private readonly near: THREE.InstancedMesh[], private readonly far: THREE.InstancedMesh[]) {
    this.at = places.map((m) => new THREE.Sphere(new THREE.Vector3(m.elements[12], m.elements[13] + 25, m.elements[14]), 70));
    for (const mesh of [...near, ...far]) mesh.frustumCulled = false;
  }

  update(eye: THREE.Vector3, view: THREE.Frustum): void {
    let n = 0;
    let f = 0;
    this.at.forEach((s, i) => {
      const d = s.center.distanceTo(eye);
      if (d > FAR || !view.intersectsSphere(s)) return;
      if (d < NEAR) {
        for (const mesh of this.near) mesh.setMatrixAt(n, this.places[i]);
        n++;
      } else {
        for (const mesh of this.far) mesh.setMatrixAt(f, this.places[i]);
        f++;
      }
    });
    for (const [list, count] of [[this.near, n], [this.far, f]] as const)
      for (const mesh of list) {
        mesh.count = count;
        mesh.visible = count > 0;
        mesh.instanceMatrix.needsUpdate = true;
      }
  }
}

interface Shoal {
  mesh: THREE.InstancedMesh;
  fish: { r: number; y: number; a: number; s: number }[];
  /** Middle and radius of its rounds, speed and phase. */
  x: number;
  z: number;
  y: number;
  round: number;
  speed: number;
  phase: number;
}

/** Corals, kelp and shoals on the sea bed, the light that falls from above, and the surface seen from below. */
export class Undersea {
  readonly root = new THREE.Group();
  private readonly surface: THREE.Mesh;
  private readonly rays: THREE.Mesh[] = [];
  private readonly shoals: Shoal[] = [];
  private readonly beds: Bed[] = [];
  private readonly view = new THREE.Frustum();
  private readonly specks: THREE.Points;
  private readonly m = new THREE.Matrix4();
  private readonly dir = new THREE.Vector3();
  private readonly q = new THREE.Quaternion();
  private readonly p = new THREE.Vector3();
  private readonly s = new THREE.Vector3();

  constructor(private readonly island: Island, height: number, private readonly fx: Effects, keepOff: { x: number; z: number; r: number }[]) {
    const rand = rng(414);
    const free = (x: number, z: number, r: number) =>
      island.helipads.every((p) => Math.hypot(x - p.x, z - p.z) > p.radius + 14 + r) && keepOff.every((k) => Math.hypot(x - k.x, z - k.z) > k.r + r) && island.scenery.every((s) => Math.hypot(x - s.x, z - s.z) > 9 * s.scale + r * 0.5);
    const spot = (r: number): [number, number] | null => {
      for (let i = 0; i < 12; i++) {
        const a = rand() * Math.PI * 2;
        const d = Math.sqrt(rand()) * island.playRadius * 1.02;
        const x = Math.cos(a) * d;
        const z = Math.sin(a) * d;
        if (free(x, z, r)) return [x, z];
      }
      return null;
    };
    // Corals in gardens: each kind is one instanced mesh.
    const places: THREE.Matrix4[][] = Array.from({ length: 10 }, () => []);
    for (let g = 0; g < 66; g++) {
      const c = spot(16);
      if (!c) continue;
      const n = 3 + Math.floor(rand() * 5);
      for (let i = 0; i < n; i++) {
        const a = rand() * 6.283;
        const d = rand() * 58;
        const x = c[0] + Math.cos(a) * d;
        const z = c[1] + Math.sin(a) * d;
        if (!free(x, z, 14)) continue;
        const s = 0.8 + rand() * 0.9;
        places[Math.floor(rand() * 10)].push(new THREE.Matrix4().compose(new THREE.Vector3(x, island.terrainHeight(x, z) - 1, z), new THREE.Quaternion().setFromAxisAngle(UP, rand() * 6.283), new THREE.Vector3(s, s * (0.85 + rand() * 0.3), s)));
      }
    }
    places.forEach((list, k) => {
      if (!list.length) return;
      const meshes = (far: boolean) =>
        buildCoral(k + 1, far).children.flatMap((child) => {
          const src = child as THREE.Mesh;
          // The outline is too thin to see on the far ones.
          if (far && !src.castShadow) return [];
          src.updateMatrix();
          const mesh = new THREE.InstancedMesh(src.geometry.clone().applyMatrix4(src.matrix), src.material, list.length);
          mesh.castShadow = src.castShadow && !far;
          mesh.receiveShadow = true;
          this.root.add(mesh);
          return [mesh];
        });
      this.beds.push(new Bed(list, meshes(false), meshes(true)));
    });
    // Kelp in stands.
    const kelp = moving('kelp');
    const stems: THREE.Matrix4[][] = [[], [], []];
    for (let g = 0; g < 36; g++) {
      const c = spot(20);
      if (!c) continue;
      for (let i = 0; i < 6 + rand() * 7; i++) {
        const x = c[0] + (rand() - 0.5) * 80;
        const z = c[1] + (rand() - 0.5) * 80;
        if (!free(x, z, 10)) continue;
        const s = 0.8 + rand() * 0.7;
        stems[Math.floor(rand() * 3)].push(new THREE.Matrix4().compose(new THREE.Vector3(x, island.terrainHeight(x, z) - 1, z), new THREE.Quaternion().setFromAxisAngle(UP, rand() * 6.283), new THREE.Vector3(s, s, s)));
      }
    }
    stems.forEach((list, k) => {
      if (!list.length) return;
      const mesh = (far: boolean) => {
        const m = new THREE.InstancedMesh(part(kelpGeo(62 + k * 16, k + 1, far), 0xffffff).geometry, kelp, list.length);
        m.castShadow = !far;
        this.root.add(m);
        return [m];
      };
      this.beds.push(new Bed(list, mesh(false), mesh(true)));
    });
    // Shoals going round.
    const painted = stiffShape('reeffish', SHOALS[0])?.material;
    const swim = moving('fish', painted ?? undefined);
    // Which kinds are about today, two shoals of most.
    const first = Math.floor(Math.random() * SHOALS.length);
    ([[0xffb52e, 0xffffff], [0x3f8fe8, 0xffe04a], [0xff6a5a, 0xffffff], [0xd6e4ec, 0x4a6a9a]] as const).forEach(([color, band], k) => {
      for (let g = 0; g < 2; g++) {
        const n = 26;
        const kind = SHOALS[(first + k * 2 + g) % SHOALS.length];
        const mesh = new THREE.InstancedMesh(stiffShape('reeffish', kind)?.geometry ?? part(reefFishGeo(color, band), 0xffffff).geometry, swim, n);
        mesh.frustumCulled = false;
        const a = rand() * 6.283;
        const d = island.playRadius * (0.15 + rand() * 0.7);
        this.shoals.push({
          mesh,
          fish: Array.from({ length: n }, () => ({ r: (rand() - 0.5) * 34, y: (rand() - 0.5) * 22, a: rand() * 0.5, s: 0.9 + rand() * 0.9 })),
          x: Math.cos(a) * d,
          z: Math.sin(a) * d,
          y: 36 + rand() * 90,
          round: 70 + rand() * 90,
          speed: (22 + k * 5) * (g ? -1 : 1),
          phase: rand() * 6.283,
        });
        this.root.add(mesh);
      }
    });
    // Seldom, the king of the reef swims at the head of one of them.
    const king = Math.random() < KING_CHANCE && stiffShape('reeffish', 'king');
    if (king) {
      const court = this.shoals[Math.floor(Math.random() * this.shoals.length)];
      const mesh = new THREE.InstancedMesh(king.geometry, swim, 1);
      mesh.frustumCulled = false;
      this.shoals.push({ ...court, mesh, fish: [{ r: 0, y: 4, a: -0.12, s: 2.6 }] });
      this.root.add(mesh);
    }

    this.surface = new THREE.Mesh(
      new THREE.CircleGeometry(3200, 48).rotateX(Math.PI / 2),
      own(new THREE.ShaderMaterial({
        uniforms: { uHazeTime: HAZE.uHazeTime, uHaze: HAZE.uHaze },
        vertexShader: 'varying vec3 vW; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
        fragmentShader: `uniform float uHazeTime; uniform vec3 uHaze; varying vec3 vW;
          ${CAUSTIC}
          void main() {
            float d = length(vW.xz - cameraPosition.xz);
            float near = exp(-d * 0.0016);
            float c = caustic(vW.xz * 0.0052, uHazeTime * 0.7) + 0.5 * caustic(vW.zx * 0.0113 + 0.4, uHazeTime * 0.9);
            // Far off there is only an even shimmer: the net would flicker.
            c = mix(0.35, c, exp(-d * 0.0035));
            // The sun through it, straight up and a little to the side.
            float sun = exp(-length(vW.xz - cameraPosition.xz - vec2(110.0, 70.0)) * 0.007);
            vec3 col = mix(vec3(0.05, 0.38, 0.55), vec3(0.42, 0.86, 0.94), clamp(c * 0.6, 0.0, 1.0)) + sun * vec3(0.7, 0.75, 0.6);
            gl_FragColor = vec4(mix(uHaze, col, near), 1.0);
            #include <colorspace_fragment>
          }`,
        // Drawn over the sky and left out of the depths, or the ambient shade would find edges in it.
        transparent: true,
        depthWrite: false,
      })),
    );
    this.surface.position.y = height;
    this.surface.frustumCulled = false;
    this.surface.renderOrder = 1;
    this.root.add(this.surface);

    // Shafts of light, moved along with the camera.
    const shaft = own(new THREE.ShaderMaterial({
      uniforms: { uHazeTime: HAZE.uHazeTime },
      vertexShader: 'varying vec2 vUv; varying float vD; varying float vS; void main() { vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vS = modelMatrix[3].x + modelMatrix[3].z; vD = length(w.xyz - cameraPosition); gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `uniform float uHazeTime; varying vec2 vUv; varying float vD; varying float vS;
        void main() {
          float across = sin(vUv.x * 3.14159);
          float flicker = 0.55 + 0.45 * sin(uHazeTime * 0.7 + vS * 0.05) * sin(uHazeTime * 0.43 + vS * 0.021);
          float a = across * across * smoothstep(0.0, 0.55, vUv.y) * flicker * 0.16 * smoothstep(40.0, 240.0, vD) * exp(-vD * 0.0011);
          gl_FragColor = vec4(vec3(0.62, 0.93, 1.0), a);
          #include <colorspace_fragment>
        }`,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    }));
    const quad = new THREE.PlaneGeometry(1, height + 40);
    for (let i = 0; i < 16; i++) {
      const m = new THREE.Mesh(quad, shaft);
      m.scale.x = 34 + rand() * 60;
      m.userData.at = [rand() * RAYS, rand() * RAYS];
      m.renderOrder = 8;
      this.rays.push(m);
      this.root.add(m);
    }
    // Specks adrift in the water, wrapped round the camera.
    const spots = new Float32Array(900);
    for (let i = 0; i < spots.length; i++) spots[i] = rand() * 420;
    const geo = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(spots, 3));
    this.specks = new THREE.Points(geo, own(new THREE.ShaderMaterial({
      uniforms: { uHazeTime: HAZE.uHazeTime },
      vertexShader: `uniform float uHazeTime; varying float vA;
        void main() {
          vec3 p = position + vec3(uHazeTime * 5.0, sin(uHazeTime * 0.4 + position.x) * 4.0 - uHazeTime * 2.0, uHazeTime * 3.0);
          p = cameraPosition + mod(p - cameraPosition, 420.0) - 210.0;
          vec4 mv = viewMatrix * vec4(p, 1.0);
          vA = smoothstep(210.0, 90.0, length(mv.xyz)) * smoothstep(12.0, 40.0, length(mv.xyz));
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp(700.0 / -mv.z, 1.0, 5.0);
        }`,
      fragmentShader: 'varying float vA; void main() { float r = length(gl_PointCoord - 0.5); gl_FragColor = vec4(0.8, 0.95, 1.0, smoothstep(0.5, 0.1, r) * vA * 0.5); }',
      transparent: true,
      depthWrite: false,
    })));
    this.specks.frustumCulled = false;
    this.root.add(this.specks);
  }

  update(f: Frame): void {
    const cam = f.camera.position;
    f.camera.updateMatrixWorld();
    this.view.setFromProjectionMatrix(this.m.multiplyMatrices(f.camera.projectionMatrix, f.camera.matrixWorldInverse));
    for (const bed of this.beds) bed.update(cam, this.view);
    this.surface.position.x = cam.x;
    this.surface.position.z = cam.z;
    for (const r of this.rays) {
      const [ax, az] = r.userData.at as [number, number];
      const wrap = (v: number, c: number) => c + ((((v - c) % RAYS) + RAYS) % RAYS) - RAYS / 2;
      r.position.set(wrap(ax, cam.x), this.surface.position.y / 2, wrap(az, cam.z));
      // Turned to the camera about its length, which leans with the sun.
      r.rotation.set(0, Math.atan2(cam.x - r.position.x, cam.z - r.position.z), 0);
      r.rotateZ(0.22);
    }
    const { dir, m, q, p, s } = this;
    for (const o of this.shoals) {
      const way = Math.sign(o.speed);
      o.fish.forEach((h, i) => {
        const a = o.phase + (f.time * o.speed) / o.round - h.a * way;
        const r = o.round + h.r;
        // They scatter from the submarine.
        p.set(o.x + Math.cos(a) * r, o.y + h.y + Math.sin(f.time * 0.6 + o.phase) * 14 + Math.sin(f.time * 1.7 + i) * 2, o.z + Math.sin(a) * r);
        dir.copy(p).sub(f.at);
        const d = dir.length();
        if (d < 80) p.addScaledVector(dir.normalize(), (80 - d) * 0.8);
        p.y = Math.max(p.y, this.island.terrainHeight(p.x, p.z) + 7);
        q.setFromAxisAngle(UP, -(a + (way * Math.PI) / 2));
        o.mesh.setMatrixAt(i, m.compose(p, q, s.setScalar(h.s)));
      });
      o.mesh.instanceMatrix.needsUpdate = true;
    }
    // Strings of bubbles from the sea bed here and there.
    if (Math.random() < f.dt * 5) {
      const k = Math.floor(f.time * 0.4) % 9;
      const x = Math.round(cam.x / 160) * 160 + Math.cos(k * 2.4) * (90 + k * 26);
      const z = Math.round(cam.z / 160) * 160 + Math.sin(k * 2.4) * (90 + k * 26);
      this.fx.bubbles(x, this.island.terrainHeight(x, z) + 1, z, 3, 1, 3);
    }
  }
}

const UP = new THREE.Vector3(0, 1, 0);
/** The shafts of light repeat over a square this wide. */
const RAYS = 1300;

/** The net of light that ripples throw: bright lines round dark cells, 0 to about 1.2. It repeats every whole number. */
export const CAUSTIC = /* glsl */ `
  float caustic(vec2 uv, float t) {
    vec2 p = mod(uv * 6.2831853, 6.2831853) - 250.0;
    vec2 i = p;
    float c = 1.0;
    for (int n = 0; n < 4; n++) {
      float s = t * (1.0 - 3.5 / float(n + 1));
      i = p + vec2(cos(s - i.x) + sin(s + i.y), sin(s - i.y) + cos(s + i.x));
      c += 1.0 / length(vec2(p.x / (sin(i.x + s) * 200.0), p.y / (cos(i.y + s) * 200.0)));
    }
    c = 1.17 - pow(c / 4.0, 1.4);
    return min(1.2, pow(abs(c), 8.0));
  }`;
