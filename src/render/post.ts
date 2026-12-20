import * as THREE from 'three';
import { CSM } from 'three/addons/csm/CSM.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

/**
 * High quality only: contact shading (ambient occlusion), a soft glow on
 * lights and flames, and a light colour grade.
 */
export class PostFx {
  private readonly composer: EffectComposer;
  private readonly gtao: GTAOPass;
  private readonly bloom: UnrealBloomPass;

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    const target = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(renderer, target);
    this.composer.addPass(new RenderPass(scene, camera));

    this.gtao = new GTAOPass(scene, camera, size.x, size.y);
    this.gtao.blendIntensity = 0.7;
    this.gtao.updateGtaoMaterial({ radius: 14, distanceExponent: 1.4, thickness: 6, scale: 1, samples: 12, distanceFallOff: 1 });
    this.gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
    // Glass, smoke, beams and the rotor disc cast no contact shade.
    const gtao = this.gtao as unknown as { _overrideVisibility: () => void; _visibilityCache: THREE.Object3D[] };
    const hideMore = gtao._overrideVisibility.bind(this.gtao);
    gtao._overrideVisibility = () => {
      hideMore();
      scene.traverse((o) => {
        if (!(o instanceof THREE.Mesh) || !o.visible) return;
        const m = o.material as THREE.Material;
        if (Array.isArray(m) || m.transparent || !m.depthWrite || o.userData.noOutline) {
          o.visible = false;
          gtao._visibilityCache.push(o);
        }
      });
    };
    this.composer.addPass(this.gtao);

    this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.22, 0.45, 0.93);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new ShaderPass(GRADE));
    this.composer.addPass(new OutputPass());
  }

  setSize(w: number, h: number, pixelRatio: number): void {
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(w, h);
  }

  render(): void {
    this.composer.render();
  }

  dispose(): void {
    this.gtao.dispose();
    this.bloom.dispose();
    this.composer.dispose();
  }
}

/** A touch more colour in the greys, warmer highlights and a faint vignette. */
const GRADE = {
  uniforms: { tDiffuse: { value: null } },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    varying vec2 vUv;
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      float l = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
      // Vibrance: lifts dull colours more than vivid ones.
      float sat = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));
      c.rgb = mix(vec3(l), c.rgb, 1.0 + 0.18 * (1.0 - sat));
      c.rgb *= mix(vec3(1.0), vec3(1.03, 1.0, 0.96), smoothstep(0.4, 1.0, l));
      vec2 d = vUv - 0.5;
      c.rgb *= 1.0 - 0.18 * smoothstep(0.25, 0.75, dot(d, d) * 2.0);
      gl_FragColor = c;
    }`,
};

type Hook = THREE.Material['onBeforeCompile'];

/**
 * High quality only: cascaded shadow maps, so trees and buildings keep their
 * shadows all the way to the fog, sharp near the copter and softer far away.
 * The sun stays in the scene (the storm drives it) but hidden; the cascades
 * copy its colour and strength every frame.
 */
export class Cascades {
  private readonly csm: CSM;
  private readonly hooks = new Map<THREE.Material, Hook>();

  constructor(private readonly scene: THREE.Scene, camera: THREE.PerspectiveCamera, private readonly sun: THREE.DirectionalLight) {
    this.csm = new CSM({
      camera,
      parent: scene,
      cascades: 3,
      maxFar: 3200,
      mode: 'practical',
      shadowMapSize: 2048,
      shadowBias: -0.0006,
      lightDirection: new THREE.Vector3(-500, -900, -300).normalize(),
      lightIntensity: sun.intensity,
      lightNear: 1,
      lightFar: 5000,
      lightMargin: 400,
    });
    this.csm.fade = true;
    this.csm.updateFrustums();
    for (const l of this.csm.lights) l.shadow.normalBias = 0.6;
    sun.visible = false;
    this.scan();
  }

  /** Every lit material needs the cascade code, or each cascade would light it again. */
  scan(): void {
    this.scene.traverse((o) => {
      const mats = (o as THREE.Mesh).material;
      if (!mats) return;
      for (const m of Array.isArray(mats) ? mats : [mats]) {
        if (this.hooks.has(m)) continue;
        if (!(m instanceof THREE.MeshToonMaterial || m instanceof THREE.MeshLambertMaterial || m instanceof THREE.MeshStandardMaterial || m instanceof THREE.MeshPhongMaterial)) continue;
        const before = m.onBeforeCompile;
        this.hooks.set(m, before);
        this.csm.setupMaterial(m);
        const csmHook = m.onBeforeCompile;
        m.onBeforeCompile = function (shader, renderer) {
          before.call(this, shader, renderer);
          csmHook.call(this, shader, renderer);
        };
        m.needsUpdate = true;
      }
    });
  }

  /** After the camera's aspect or field of view changed. */
  resize(): void {
    this.csm.updateFrustums();
  }

  update(): void {
    for (const l of this.csm.lights) {
      l.color.copy(this.sun.color);
      l.intensity = this.sun.intensity;
    }
    this.scan();
    this.csm.update();
  }

  /** Back to the single sun. */
  dispose(): void {
    this.csm.remove();
    for (const l of this.csm.lights) l.shadow.map?.dispose();
    this.csm.dispose();
    for (const [m, hook] of this.hooks) {
      m.onBeforeCompile = hook;
      m.needsUpdate = true;
    }
    this.hooks.clear();
    this.sun.visible = true;
  }
}
