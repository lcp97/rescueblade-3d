import * as THREE from 'three';

/**
 * Electricity: jagged channels drawn as ribbons that always face the camera,
 * with a white-hot core inside a coloured glow. Lightning and the arcs of the
 * transformers are both made with it.
 */

const MAX_POINTS = 900;

const VERTEX = /* glsl */ `
  attribute vec3 along;
  attribute vec4 rib;
  uniform float uPixel;
  varying float vSide;
  varying float vBright;
  varying float vAlong;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vec3 d = (modelViewMatrix * vec4(along, 0.0)).xyz;
    vec3 side = cross(d, mv.xyz);
    side /= max(length(side), 1e-4);
    // Never thinner than the screen can show.
    float w = max(rib.y, -mv.z * uPixel * 3.5 * rib.z);
    mv.xyz += side * rib.x * w;
    vSide = rib.x;
    vBright = rib.z;
    vAlong = rib.w;
    gl_Position = projectionMatrix * mv;
  }`;

const FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform float uAlpha;
  uniform float uGrow;
  varying float vSide;
  varying float vBright;
  varying float vAlong;
  void main() {
    if (vAlong > uGrow) discard;
    // Antialiasing can read vSide a little past the edge, where pow() below has no answer.
    float x = min(1.0, abs(vSide));
    float core = smoothstep(0.2, 0.09, x);
    float glow = pow(1.0 - x, 3.0) * 0.55;
    // The tip of a growing channel is the brightest.
    float tip = uGrow < 1.0 ? smoothstep(uGrow - 0.12, uGrow, vAlong) : 0.0;
    vec3 c = mix(uColor, vec3(1.35), core) * (core + glow) * (1.0 + tip);
    gl_FragColor = vec4(c * uAlpha * vBright, 1.0);
    #include <colorspace_fragment>
  }`;

/** A broken line from a to b: every half is thrown off to the side, less and less. */
export function jag(a: THREE.Vector3, b: THREE.Vector3, rough: number, levels: number, rand: () => number = Math.random): THREE.Vector3[] {
  let pts = [a.clone(), b.clone()];
  let off = a.distanceTo(b) * rough;
  for (let l = 0; l < levels; l++) {
    const next: THREE.Vector3[] = [pts[0]];
    for (let i = 1; i < pts.length; i++) {
      const m = pts[i - 1].clone().lerp(pts[i], 0.4 + rand() * 0.2);
      m.x += (rand() - 0.5) * off;
      m.y += (rand() - 0.5) * off * 0.6;
      m.z += (rand() - 0.5) * off;
      next.push(m, pts[i]);
    }
    pts = next;
    off *= 0.54;
  }
  return pts;
}

export class Bolt {
  readonly mesh: THREE.Mesh;
  private readonly material: THREE.ShaderMaterial;
  private readonly pos = new Float32Array(MAX_POINTS * 6);
  private readonly dir = new Float32Array(MAX_POINTS * 6);
  private readonly rib = new Float32Array(MAX_POINTS * 8);
  private readonly index = new Uint16Array(MAX_POINTS * 6);
  private points = 0;
  private quads = 0;

  constructor(color: THREE.ColorRepresentation) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('along', new THREE.BufferAttribute(this.dir, 3));
    g.setAttribute('rib', new THREE.BufferAttribute(this.rib, 4));
    g.setIndex(new THREE.BufferAttribute(this.index, 1));
    g.setDrawRange(0, 0);
    this.material = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(color) }, uAlpha: { value: 1 }, uGrow: { value: 1 }, uPixel: { value: 0.0015 } },
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(g, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
    this.mesh.userData.noOutline = true;
    this.mesh.visible = false;
  }

  clear(): void {
    this.points = this.quads = 0;
  }

  /**
   * Adds a channel. `width` is that of the glow, at the start and at the end;
   * `from` and `to` say when it shows as the bolt grows (0 the root, 1 the end).
   */
  add(pts: THREE.Vector3[], width: [number, number], bright = 1, from = 0, to = 1): void {
    const n = pts.length;
    if (n < 2 || this.points + n > MAX_POINTS) return;
    for (let i = 0; i < n; i++) {
      const a = pts[Math.max(0, i - 1)];
      const b = pts[Math.min(n - 1, i + 1)];
      const p = pts[i];
      const t = i / (n - 1);
      for (let s = 0; s < 2; s++) {
        const v = (this.points + i) * 2 + s;
        this.pos.set([p.x, p.y, p.z], v * 3);
        this.dir.set([b.x - a.x, b.y - a.y, b.z - a.z], v * 3);
        this.rib.set([s ? 1 : -1, width[0] + (width[1] - width[0]) * t, bright, from + (to - from) * t], v * 4);
      }
      if (i > 0) {
        const v = (this.points + i - 1) * 2;
        this.index.set([v, v + 1, v + 2, v + 1, v + 3, v + 2], this.quads * 6);
        this.quads++;
      }
    }
    this.points += n;
  }

  /** Sends what was added to the GPU. */
  commit(): void {
    const g = this.mesh.geometry;
    for (const name of ['position', 'along', 'rib']) (g.attributes[name] as THREE.BufferAttribute).needsUpdate = true;
    g.index!.needsUpdate = true;
    g.setDrawRange(0, this.quads * 6);
  }

  show(alpha: number, grow = 1): void {
    this.mesh.visible = alpha > 0.01 && this.quads > 0;
    this.material.uniforms.uAlpha.value = alpha;
    this.material.uniforms.uGrow.value = grow;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}

/** A lightning stroke from the clouds at `top` down to `foot`, with its branches. */
export function lightning(bolt: Bolt, top: THREE.Vector3, foot: THREE.Vector3, width: number): void {
  bolt.clear();
  const main = jag(top, foot, 0.2, 6);
  bolt.add(main, [width, width * 0.7]);
  const height = top.distanceTo(foot);
  const down = foot.clone().sub(top).normalize();
  const branches = 7;
  for (let k = 0; k < branches; k++) {
    // Branches leave the channel on the way down and lean outwards.
    const at = 0.1 + (0.68 * (k + Math.random() * 0.8)) / branches;
    const p = main[Math.floor(at * (main.length - 1))];
    const a = Math.random() * Math.PI * 2;
    const reach = height * (0.16 + Math.random() * 0.24) * (1.1 - at * 0.6);
    const dir = down.clone().multiplyScalar(0.75).add(new THREE.Vector3(Math.cos(a), 0, Math.sin(a)).multiplyScalar(0.65 + Math.random() * 0.5)).normalize();
    const twig = jag(p, p.clone().addScaledVector(dir, reach), 0.24, 4);
    bolt.add(twig, [width * 0.5, width * 0.12], 0.6, at, Math.min(1, at + reach / height));
    const q = twig[6 + Math.floor(Math.random() * 5)];
    const b = a + (Math.random() - 0.5) * 2.4;
    const dir2 = down.clone().multiplyScalar(0.8).add(new THREE.Vector3(Math.cos(b), 0, Math.sin(b))).normalize();
    bolt.add(jag(q, q.clone().addScaledVector(dir2, reach * 0.45), 0.26, 3), [width * 0.28, width * 0.08], 0.4, at + 0.1, Math.min(1, at + 0.2));
  }
  bolt.commit();
}
