import * as THREE from 'three';

/**
 * The helicopter's searchlight, for levels in the dark: a real light on
 * whatever it falls on, and the beam seen in the air. It is part of the scene
 * for as long as such a level lasts, also when switched off: adding or
 * removing a light would have every shader built again.
 */

/** Reach in px, half the angle of the beam in radians, and strength. */
const REACH = 900;
const SPREAD = 0.24;
const STRENGTH = 11;
/** Length of the beam that is drawn. */
const BEAM = 420;

/** Where the lamp hangs, in body coordinates (see copter.ts). */
const LAMP = new THREE.Vector3(13, -14.4, 4.6);

export class Searchlight {
  private readonly light = new THREE.SpotLight(0xfff0cc, 0, REACH, SPREAD, 0.55, 0.15);
  private readonly beam: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  /** What the beam lights up of the sea, whose own dark water hardly answers a light. */
  private readonly pool = new THREE.Mesh(
    new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2),
    new THREE.ShaderMaterial({
      name: 'BeamPool',
      uniforms: { uLevel: { value: 0 } },
      vertexShader: /* glsl */ `
        varying vec2 vAt;
        void main() {
          vAt = position.xz;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform float uLevel;
        varying vec2 vAt;
        void main() {
          float r = length(vAt);
          gl_FragColor = vec4(vec3(0.42, 0.62, 0.56) * (1.0 - smoothstep(0.35, 1.0, r)) * uLevel * 0.55, 1.0);
        }`,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  private readonly aim = new THREE.Vector3();
  private readonly at = new THREE.Vector3();
  private level = 0;
  private started = false;
  /** The level is dark enough for it. */
  dark = false;
  on = true;

  constructor(private readonly scene: THREE.Scene) {
    const r = Math.tan(SPREAD * 0.9) * BEAM;
    // Narrow end at the lamp, opening along +z, which lookAt() turns to the target.
    const geo = new THREE.CylinderGeometry(r, 1.6, BEAM, 40, 1, true).translate(0, BEAM / 2, 0).rotateX(Math.PI / 2);
    this.beam = new THREE.Mesh(
      geo,
      new THREE.ShaderMaterial({
        name: 'Beam',
        uniforms: { uLevel: { value: 0 }, uColor: { value: new THREE.Color(0xffefc8) } },
        vertexShader: /* glsl */ `
          varying float vAlong;
          varying vec3 vN;
          varying vec3 vV;
          void main() {
            vAlong = position.z / ${BEAM.toFixed(1)};
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            vN = normalMatrix * normal;
            vV = -mv.xyz;
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: /* glsl */ `
          uniform float uLevel;
          uniform vec3 uColor;
          varying float vAlong;
          varying vec3 vN;
          varying vec3 vV;
          void main() {
            // Thickest in the middle, gone at the rim and with the distance; not in the eyes of whoever is close.
            float facing = abs(dot(normalize(vN), normalize(vV)));
            float fade = (1.0 - vAlong) * (1.0 - vAlong) * smoothstep(0.0, 0.02, vAlong);
            float near = smoothstep(8.0, 60.0, length(vV));
            gl_FragColor = vec4(uColor * smoothstep(0.0, 0.45, facing) * fade * near * uLevel * 0.3, 1.0);
          }`,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    );
    this.beam.frustumCulled = false;
    this.beam.renderOrder = 12;
    this.pool.renderOrder = 11;
  }

  setLevel(dark: boolean): void {
    if (dark && !this.dark) this.scene.add(this.light, this.light.target, this.beam, this.pool);
    if (!dark && this.dark) this.scene.remove(this.light, this.light.target, this.beam, this.pool);
    this.dark = dark;
    this.on = true;
    this.started = false;
  }

  /** `body`: the copter's tilted body. `target`: what the beam should rest on. `up` is false once the copter is lost. `seaAt`: height of the water, or null on land. */
  update(body: THREE.Object3D, target: THREE.Vector3, up: boolean, dt: number, seaAt: (x: number, z: number) => number | null): void {
    if (!this.dark) return;
    this.level += ((this.on && up ? 1 : 0) - this.level) * (1 - Math.exp(-dt * 12));
    body.updateWorldMatrix(true, false);
    body.localToWorld(this.at.copy(LAMP));
    if (this.started) this.aim.lerp(target, 1 - Math.exp(-dt * 5));
    else this.aim.copy(target);
    this.started = true;
    this.light.position.copy(this.at);
    this.light.target.position.copy(this.aim);
    this.light.intensity = STRENGTH * this.level;
    this.beam.position.copy(this.at);
    this.beam.lookAt(this.aim);
    this.beam.visible = this.level > 0.01;
    this.beam.material.uniforms.uLevel.value = this.level;
    const sea = seaAt(this.aim.x, this.aim.z);
    this.pool.visible = this.beam.visible && sea !== null;
    if (sea === null) return;
    // Longer the more it falls at a slant.
    const far = this.at.distanceTo(this.aim);
    const wide = Math.tan(SPREAD) * far;
    const slant = Math.min(3, far / Math.max(20, this.at.y - sea));
    this.pool.position.set(this.aim.x, sea + 3.5, this.aim.z);
    this.pool.rotation.y = -Math.atan2(this.aim.z - this.at.z, this.aim.x - this.at.x);
    this.pool.scale.set(wide * slant, 1, wide);
    this.pool.material.uniforms.uLevel.value = this.level / slant ** 0.5;
  }
}
