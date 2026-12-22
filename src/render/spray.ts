import * as THREE from 'three';

const NOISE = /* glsl */ `
  float sprayHash(vec3 p) {
    p = fract(p * 0.3183099 + vec3(0.11, 0.17, 0.13));
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }
  float sprayNoise(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(sprayHash(i), sprayHash(i + vec3(1, 0, 0)), f.x), mix(sprayHash(i + vec3(0, 1, 0)), sprayHash(i + vec3(1, 1, 0)), f.x), f.y),
      mix(mix(sprayHash(i + vec3(0, 0, 1)), sprayHash(i + vec3(1, 0, 1)), f.x), mix(sprayHash(i + vec3(0, 1, 1)), sprayHash(i + vec3(1, 1, 1)), f.x), f.y),
      f.z);
  }
  float sprayCloud(vec3 p) {
    return sprayNoise(p) * 0.55 + sprayNoise(p * 2.1 + 7.3) * 0.29 + sprayNoise(p * 4.3 + 3.1) * 0.16;
  }
`;

/** Where one coat of paint ends on the helicopter: shared by all its materials. */
export class CoatEdge {
  readonly uniforms = {
    /** The edge, on the helicopter's own x. */
    uEdge: { value: 0 },
    /** 1 shows the paint ahead of the edge, -1 what is behind it, 0 everything. */
    uSide: { value: 0 },
    /** From the camera's space to the helicopter's own. */
    uToHull: { value: new THREE.Matrix4() },
  };

  /** Everything on show, or one side of the edge. */
  set(side: -1 | 0 | 1, x = 0): void {
    this.uniforms.uSide.value = side;
    this.uniforms.uEdge.value = x;
  }

  follow(hull: THREE.Object3D, camera: THREE.Camera): void {
    this.uniforms.uToHull.value.copy(hull.matrixWorld).invert().multiply(camera.matrixWorld);
  }

  /**
   * Makes a material end at the edge the way sprayed paint does: uneven and
   * soft, with a sheen where it is still wet. Two coats on
   * the same edge fit together without a gap.
   */
  apply(material: THREE.Material): void {
    // Any plane gives the shader the position we need: this one cuts nothing.
    material.clippingPlanes = [new THREE.Plane(new THREE.Vector3(0, 1, 0), 1e5)];
    const compile = material.onBeforeCompile.bind(material);
    const key = material.customProgramCacheKey.bind(material);
    material.customProgramCacheKey = () => `${key()}|coat`;
    material.onBeforeCompile = (shader, renderer) => {
      compile(shader, renderer);
      Object.assign(shader.uniforms, this.uniforms);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\nuniform float uEdge;\nuniform float uSide;\nuniform mat4 uToHull;\n${NOISE}`)
        .replace(
          '#include <clipping_planes_fragment>',
          `#include <clipping_planes_fragment>
          float wet = 0.0;
          if (uSide != 0.0) {
            vec3 hp = (uToHull * vec4(-vClipPosition, 1.0)).xyz;
            float ahead = hp.x - uEdge;
            if (abs(ahead) < 16.0) {
              // Uneven, with a few specks, and thinning out grain by grain: both coats get the same grain.
              float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
              ahead += (sprayCloud(hp * 0.2) - 0.5) * 12.0 + (sprayNoise(hp * 1.9) - 0.5) * 3.0 + (grain - 0.5) * 11.0;
            }
            if (ahead * uSide < 0.0 || (ahead == 0.0 && uSide < 0.0)) discard;
            wet = uSide > 0.0 ? exp(-ahead * 0.09) : 0.0;
          }`,
        )
        .replace('#include <tonemapping_fragment>', 'gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(1.0), wet * 0.3);\n#include <tonemapping_fragment>');
    };
  }
}

const WISPS = 44;

/** Paint in the air: a cone of mist from the gun, and the haze it leaves round the helicopter. */
export class Spray {
  readonly root = new THREE.Group();
  private readonly jet: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly haze: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private readonly wisps = Array.from({ length: WISPS }, () => ({ at: new THREE.Vector3(), vel: new THREE.Vector3(), size: 1, age: 1, life: 1, thick: 0 }));
  private next = 0;
  private time = 0;
  private on = false;

  constructor() {
    const common = { transparent: true, depthWrite: false, side: THREE.DoubleSide } as const;
    const flat = new THREE.PlaneGeometry(1, 2, 14, 2).translate(0.5, 0, 0);
    this.jet = new THREE.Mesh(
      flat,
      new THREE.ShaderMaterial({
        ...common,
        uniforms: { uFrom: { value: new THREE.Vector3() }, uTo: { value: new THREE.Vector3() }, uColor: { value: new THREE.Color() }, uTime: { value: 0 }, uFlow: { value: 0 }, uWidth: { value: 8 } },
        vertexShader: /* glsl */ `
          uniform vec3 uFrom;
          uniform vec3 uTo;
          uniform float uWidth;
          varying vec2 vAt;
          void main() {
            vAt = position.xy;
            vec3 a = (viewMatrix * vec4(uFrom, 1.0)).xyz;
            vec3 b = (viewMatrix * vec4(uTo, 1.0)).xyz;
            vec3 p = mix(a, b, position.x);
            vec3 side = normalize(cross(b - a, p));
            p += side * position.y * mix(0.5, uWidth, pow(position.x, 0.85));
            gl_Position = projectionMatrix * vec4(p, 1.0);
          }`,
        fragmentShader: /* glsl */ `
          uniform vec3 uColor;
          uniform float uTime;
          uniform float uFlow;
          varying vec2 vAt;
          ${NOISE}
          void main() {
            float x = vAt.x;
            float y = vAt.y;
            // Long threads of mist that run away from the nozzle and slow down as they spread.
            float run = sqrt(x) * 5.0 - uTime * 11.0;
            float n = sprayCloud(vec3(run, y * 2.6, uTime * 1.5));
            float body = exp(-y * y * 4.5) - 0.011;
            float a = body * mix(1.0, 0.68, x) * mix(1.0, smoothstep(0.2, 0.75, n) * 1.25, smoothstep(0.0, 0.35, x));
            a *= smoothstep(0.0, 0.02, x) * (1.0 - smoothstep(0.84, 1.0, x)) * uFlow;
            if (a < 0.004) discard;
            gl_FragColor = vec4(mix(uColor, vec3(1.0), 0.25 * (1.0 - x)), min(a, 1.0));
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }),
    );

    const quad = new THREE.PlaneGeometry(2, 2);
    const g = new THREE.InstancedBufferGeometry();
    g.index = quad.index;
    g.setAttribute('position', quad.attributes.position);
    for (const [name, size] of [['iPlace', 4], ['iLook', 4]] as const) {
      g.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(WISPS * size), size).setUsage(THREE.DynamicDrawUsage));
    }
    g.setAttribute('iColor', new THREE.InstancedBufferAttribute(new Float32Array(WISPS * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.instanceCount = WISPS;
    this.haze = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        ...common,
        vertexShader: /* glsl */ `
          attribute vec4 iPlace; // xyz, half size
          attribute vec4 iLook; // opacity, seed, age in seconds
          attribute vec3 iColor;
          varying vec2 vAt;
          varying vec4 vLook;
          varying vec3 vColor;
          void main() {
            vAt = position.xy;
            vLook = iLook;
            vColor = iColor;
            vec4 p = viewMatrix * vec4(iPlace.xyz, 1.0);
            p.xy += position.xy * iPlace.w;
            gl_Position = projectionMatrix * p;
            // Tested nearer than it is, so that it wraps the hull instead of being sliced by it.
            vec4 near = projectionMatrix * vec4(p.xy, p.z + iPlace.w * 0.8, 1.0);
            gl_Position.z = near.z / near.w * gl_Position.w;
          }`,
        fragmentShader: /* glsl */ `
          varying vec2 vAt;
          varying vec4 vLook;
          varying vec3 vColor;
          ${NOISE}
          void main() {
            float r = length(vAt);
            if (r > 1.0) discard;
            float n = sprayCloud(vec3(vAt * 1.7 + vLook.y, vLook.y * 3.0 + vLook.z * 0.9));
            float a = (1.0 - r) * (1.0 - r) * smoothstep(0.22, 0.8, n + (1.0 - r) * 0.25) * 1.9 * vLook.x;
            if (a < 0.004) discard;
            gl_FragColor = vec4(vColor * (0.93 + 0.1 * vAt.y), min(a, 1.0));
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }),
    );
    for (const m of [this.jet, this.haze]) {
      m.frustumCulled = false;
      this.root.add(m);
    }
    this.jet.renderOrder = 6;
    this.haze.renderOrder = 5;
    this.clear();
  }

  /** The gun is open: from the nozzle to where the paint lands, this wide there. */
  aim(from: THREE.Vector3, to: THREE.Vector3, width: number, color: number): void {
    const u = this.jet.material.uniforms;
    u.uFrom.value.copy(from);
    u.uTo.value.copy(to);
    u.uWidth.value = width;
    mist(u.uColor.value, color);
    this.on = true;
  }

  /** A wisp of haze that drifts off and thins out. */
  wisp(at: THREE.Vector3, vel: THREE.Vector3, size: number, life: number, thick: number, color: number): void {
    const i = this.next;
    this.next = (i + 1) % WISPS;
    const w = this.wisps[i];
    w.at.copy(at);
    w.vel.copy(vel);
    Object.assign(w, { size, life, thick, age: 0 });
    const g = this.haze.geometry;
    const c = mist(new THREE.Color(), color);
    (g.attributes.iColor as THREE.InstancedBufferAttribute).setXYZ(i, c.r, c.g, c.b).needsUpdate = true;
    (g.attributes.iLook as THREE.InstancedBufferAttribute).setY(i, Math.random() * 40);
  }

  /** Call after `aim`: without it the gun closes. */
  update(dt: number): void {
    this.time += dt;
    const u = this.jet.material.uniforms;
    u.uTime.value = this.time;
    u.uFlow.value += ((this.on ? 1 : 0) - u.uFlow.value) * (1 - Math.exp(-dt * (this.on ? 22 : 14)));
    this.jet.visible = u.uFlow.value > 0.02;
    this.on = false;

    const place = this.haze.geometry.attributes.iPlace as THREE.InstancedBufferAttribute;
    const look = this.haze.geometry.attributes.iLook as THREE.InstancedBufferAttribute;
    let any = false;
    this.wisps.forEach((w, i) => {
      w.age += dt;
      const t = w.age / w.life;
      if (t >= 1) {
        look.setX(i, 0);
        place.setW(i, 0);
        return;
      }
      any = true;
      w.at.addScaledVector(w.vel, dt);
      w.vel.multiplyScalar(Math.exp(-dt * 1.8));
      place.setXYZW(i, w.at.x, w.at.y, w.at.z, w.size * (0.6 + 0.9 * Math.sqrt(t)));
      look.setX(i, w.thick * Math.min(1, t * 7) * (1 - t) ** 1.4);
      look.setZ(i, w.age);
    });
    this.haze.visible = any;
    place.needsUpdate = look.needsUpdate = true;
  }

  clear(): void {
    for (const w of this.wisps) w.age = w.life;
    this.jet.material.uniforms.uFlow.value = 0;
    this.on = false;
    this.update(0);
  }
}

/** Paint in the air looks paler than on the metal. */
function mist(out: THREE.Color, color: number): THREE.Color {
  return out.set(color).lerp(new THREE.Color(0xffffff), 0.28);
}
