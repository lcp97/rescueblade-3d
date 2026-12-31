import * as THREE from 'three';
import { CSM } from 'three/addons/csm/CSM.js';
import { SUN } from './daylight';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { generateMagicSquareNoise, GTAOShader } from 'three/addons/shaders/GTAOShader.js';

const VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }`;

function pass(name: string, uniforms: Record<string, THREE.IUniform>, fragmentShader: string, defines: Record<string, unknown> = {}): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name,
    uniforms,
    defines,
    vertexShader: VERTEX,
    fragmentShader: `varying vec2 vUv;\n${fragmentShader}`,
    blending: THREE.NoBlending,
    depthTest: false,
    depthWrite: false,
  });
}

/** Contact shading: how far it reaches (stage pixels) and how dark it gets. */
const AO_RADIUS = 14;
const AO_STRENGTH = 0.7;

/** The glow: how bright a light has to be, how strong it glows, and its layers from tight to wide. */
const BLOOM_THRESHOLD = 0.93;
const BLOOM_STRENGTH = 0.22;
const BLOOM_LAYERS = [
  { div: 4, reach: 3, weight: 0.64 },
  { div: 4, reach: 10, weight: 0.62 },
  { div: 8, reach: 14, weight: 0.6 },
  { div: 16, reach: 18, weight: 0.58 },
  { div: 32, reach: 22, weight: 0.56 },
];

/** Gaussian blur along one axis, two texels per tap. */
function blurMaterial(reach: number): THREE.ShaderMaterial {
  const g = Array.from({ length: reach + 1 }, (_, i) => Math.exp((-0.5 * i * i * 9) / (reach * reach)));
  const total = g[0] + 2 * g.slice(1).reduce((a, b) => a + b, 0);
  const taps: string[] = [`c += texture2D(tInput, vUv).rgb * ${(g[0] / total).toFixed(6)};`];
  for (let i = 1; i <= reach; i += 2) {
    const a = g[i];
    const b = g[i + 1] ?? 0;
    const w = ((a + b) / total).toFixed(6);
    const at = (i + b / (a + b)).toFixed(6);
    taps.push(`c += (texture2D(tInput, vUv + uStep * ${at}).rgb + texture2D(tInput, vUv - uStep * ${at}).rgb) * ${w};`);
  }
  return pass(
    'GlowBlur',
    { tInput: { value: null }, uStep: { value: new THREE.Vector2() } },
    `uniform sampler2D tInput;
    uniform vec2 uStep;
    void main() {
      vec3 c = vec3(0.0);
      ${taps.join('\n')}
      gl_FragColor = vec4(c, 1.0);
    }`,
  );
}

/**
 * High quality only: contact shading (ambient occlusion), a soft glow on
 * lights and flames, and a light colour grade.
 *
 * Made to be cheap on big screens. The scene is drawn once, into the only
 * antialiased buffer. The shading is worked out at half resolution from the
 * depth of that one drawing, the glow at a quarter and less, and a single pass
 * at full resolution puts it all together on the canvas. The scene can be drawn
 * smaller than the canvas (setSize, see governor.ts), which stays as it is.
 */
export class PostFx {
  private readonly quad = new FullScreenQuad();
  private readonly target: THREE.WebGLRenderTarget;
  private readonly ao: THREE.WebGLRenderTarget;
  private readonly aoSoft: THREE.WebGLRenderTarget;
  private readonly glow: { a: THREE.WebGLRenderTarget; b: THREE.WebGLRenderTarget; blur: THREE.ShaderMaterial }[];
  private readonly bright: THREE.WebGLRenderTarget;
  private readonly glowSum: THREE.WebGLRenderTarget;
  private readonly noise = generateMagicSquareNoise();
  private readonly aoMat: THREE.ShaderMaterial;
  private readonly softMat: THREE.ShaderMaterial;
  private readonly brightMat: THREE.ShaderMaterial;
  private readonly sumMat: THREE.ShaderMaterial;
  private readonly finalMat: THREE.ShaderMaterial;

  constructor(private readonly renderer: THREE.WebGLRenderer, private readonly scene: THREE.Scene, private readonly camera: THREE.PerspectiveCamera) {
    const half = { type: THREE.HalfFloatType, depthBuffer: false };
    const depth = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType);
    this.target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4, depthTexture: depth });
    this.ao = new THREE.WebGLRenderTarget(1, 1, { ...half, format: THREE.RGFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.aoSoft = this.ao.clone();
    this.bright = new THREE.WebGLRenderTarget(1, 1, half);
    this.glowSum = this.bright.clone();
    this.glow = BLOOM_LAYERS.map((l) => ({ a: this.bright.clone(), b: this.bright.clone(), blur: blurMaterial(l.reach) }));

    // Three.js's shading, reading the surfaces' slant from the depth. Red: light left; green: distance.
    const uniforms = THREE.UniformsUtils.clone(GTAOShader.uniforms) as Record<string, THREE.IUniform>;
    uniforms.tDepth.value = depth;
    uniforms.tNoise.value = this.noise;
    uniforms.cameraNear.value = camera.near;
    uniforms.cameraFar.value = camera.far;
    uniforms.radius.value = AO_RADIUS;
    uniforms.distanceExponent.value = 1.4;
    uniforms.thickness.value = 6;
    uniforms.distanceFallOff.value = 1;
    this.aoMat = new THREE.ShaderMaterial({
      name: 'ContactShade',
      uniforms,
      defines: { ...GTAOShader.defines, SAMPLES: 12, NORMAL_VECTOR_TYPE: 0, FRAGMENT_OUTPUT: 'vec4(mix(1.0, ao, seen), -viewPos.z, 0.0, 1.0)' },
      vertexShader: GTAOShader.vertexShader,
      fragmentShader: GTAOShader.fragmentShader
        .replace(/discard;/g, 'gl_FragColor = vec4(1.0, 12000.0, 0.0, 1.0);')
        .replace(
          'vec3 viewNormal = getViewNormal(vUv);',
          `// Far away it is smaller than a pixel: nothing to see, nothing to work out.
          float seen = smoothstep(1.0, 2.5, radius * cameraProjectionMatrix[1][1] * resolution.y * 0.5 / -viewPos.z);
          if (seen <= 0.0) {
            gl_FragColor = vec4(1.0, -viewPos.z, 0.0, 1.0);
            return;
          }
          vec3 viewNormal = getViewNormal(vUv);`,
        ),
      blending: THREE.NoBlending,
      depthTest: false,
      depthWrite: false,
    });

    // The noise repeats every 5 x 5 texels: averaging as many takes it out, keeping to the same surface.
    this.softMat = pass(
      'ContactSoften',
      { tAo: { value: this.ao.texture } },
      `uniform sampler2D tAo;
      void main() {
        ivec2 p = ivec2(gl_FragCoord.xy);
        ivec2 last = textureSize(tAo, 0) - 1;
        vec2 c = texelFetch(tAo, p, 0).xy;
        float sum = c.x;
        float total = 1.0;
        float keep = 1.0 / (0.6 + c.y * 0.012);
        for (int y = -2; y <= 2; y++) {
          for (int x = -2; x <= 2; x++) {
            if (x == 0 && y == 0) continue;
            vec2 s = texelFetch(tAo, clamp(p + ivec2(x, y), ivec2(0), last), 0).xy;
            float w = max(0.0, 1.0 - abs(s.y - c.y) * keep);
            sum += s.x * w;
            total += w;
          }
        }
        gl_FragColor = vec4(sum / total, c.y, 0.0, 1.0);
      }`,
    );

    this.brightMat = pass(
      'GlowBright',
      { tScene: { value: this.target.texture }, uTexel: { value: new THREE.Vector2() } },
      `uniform sampler2D tScene;
      uniform vec2 uTexel;
      vec3 lit(vec2 at) {
        vec3 c = texture2D(tScene, vUv + at * uTexel).rgb;
        float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
        // False for a pixel that is not a number too: the blur would spread it over the whole screen, in black.
        return l > 0.0 ? c * smoothstep(${BLOOM_THRESHOLD}, ${BLOOM_THRESHOLD + 0.01}, l) : vec3(0.0);
      }
      void main() {
        gl_FragColor = vec4((lit(vec2(-1.0, -1.0)) + lit(vec2(1.0, -1.0)) + lit(vec2(-1.0, 1.0)) + lit(vec2(1.0, 1.0))) * 0.25, 1.0);
      }`,
    );
    this.sumMat = pass(
      'GlowSum',
      Object.fromEntries(this.glow.map((g, i) => [`t${i}`, { value: g.b.texture }])),
      `${this.glow.map((_, i) => `uniform sampler2D t${i};`).join('\n')}
      void main() {
        gl_FragColor = vec4((${BLOOM_LAYERS.map((l, i) => `texture2D(t${i}, vUv).rgb * ${l.weight}`).join(' + ')}) * ${BLOOM_STRENGTH}, 1.0);
      }`,
    );

    this.finalMat = pass(
      'Finish',
      {
        tScene: { value: this.target.texture },
        tDepth: { value: depth },
        tAo: { value: this.aoSoft.texture },
        tGlow: { value: this.glowSum.texture },
        uNear: { value: camera.near },
        uFar: { value: camera.far },
        uSharp: { value: 0 },
      },
      `uniform sampler2D tScene;
      uniform highp sampler2D tDepth;
      uniform sampler2D tAo;
      uniform sampler2D tGlow;
      uniform float uNear;
      uniform float uFar;
      uniform float uSharp;
      /** The half-size shading, from the texels that are on the same surface as this pixel. */
      float contact() {
        float d = texture2D(tDepth, vUv).x;
        if (d >= 1.0) return 1.0;
        float z = uNear * uFar / (uFar - d * (uFar - uNear));
        ivec2 last = textureSize(tAo, 0) - 1;
        vec2 at = vUv * vec2(last + 1) - 0.5;
        ivec2 i = ivec2(floor(at));
        vec2 f = fract(at);
        float sum = 0.0;
        float total = 0.0;
        for (int k = 0; k < 4; k++) {
          ivec2 o = ivec2(k & 1, k >> 1);
          vec2 s = texelFetch(tAo, clamp(i + o, ivec2(0), last), 0).xy;
          vec2 b = mix(1.0 - f, f, vec2(o));
          float w = (b.x * b.y + 0.01) / (0.02 + abs(s.y - z) / z);
          sum += s.x * w;
          total += w;
        }
        return sum / total;
      }
      void main() {
        vec4 drawn = texture2D(tScene, vUv);
        vec3 c = drawn.rgb;
        if (uSharp > 0.0) {
          // Drawn smaller than the screen: bring the edges back, without halos.
          vec2 t = 1.0 / vec2(textureSize(tScene, 0));
          vec3 n = texture2D(tScene, vUv + vec2(0.0, t.y)).rgb;
          vec3 s = texture2D(tScene, vUv - vec2(0.0, t.y)).rgb;
          vec3 e = texture2D(tScene, vUv + vec2(t.x, 0.0)).rgb;
          vec3 w = texture2D(tScene, vUv - vec2(t.x, 0.0)).rgb;
          vec3 sharp = c + (c - (n + s + e + w) * 0.25) * uSharp;
          c = clamp(sharp, min(c, min(min(n, s), min(e, w))), max(c, max(max(n, s), max(e, w))));
        }
        // The sea leaves its alpha at 0: seen at a slant, its waves would shade each other in bands.
        if (drawn.a > 0.01) c *= mix(1.0, contact(), ${AO_STRENGTH} * min(drawn.a, 1.0));
        c += texture2D(tGlow, vUv).rgb;
        // A touch more colour in the greys, warmer highlights and a faint vignette.
        float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
        // Vibrance: lifts dull colours more than vivid ones.
        float sat = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));
        c = mix(vec3(l), c, 1.0 + 0.12 * (1.0 - sat));
        c *= mix(vec3(1.0), vec3(1.03, 1.0, 0.96), smoothstep(0.4, 1.0, l));
        vec2 d = vUv - 0.5;
        c *= 1.0 - 0.18 * smoothstep(0.25, 0.75, dot(d, d) * 2.0);
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
    );
  }

  /** Where the scene is drawn. */
  get sceneTarget(): THREE.WebGLRenderTarget {
    return this.target;
  }

  /**
   * Size of the drawing of the scene, in pixels, and how that compares with the
   * canvas per side. `fine`: the pixels are too small to need as much smoothing.
   */
  setSize(w: number, h: number, scale: number, fine: boolean): void {
    this.finalMat.uniforms.uSharp.value = Math.min(1, (1 - scale) * 2.5);
    const samples = fine ? 2 : 4;
    if (this.target.samples !== samples) {
      this.target.samples = samples;
      this.target.dispose();
    }
    const at = (t: THREE.WebGLRenderTarget, div: number) => t.setSize(Math.max(1, Math.ceil(w / div)), Math.max(1, Math.ceil(h / div)));
    at(this.target, 1);
    at(this.ao, 2);
    at(this.aoSoft, 2);
    at(this.bright, 4);
    at(this.glowSum, 4);
    this.glow.forEach((g, i) => {
      at(g.a, BLOOM_LAYERS[i].div);
      at(g.b, BLOOM_LAYERS[i].div);
    });
    this.brightMat.uniforms.uTexel.value.set(1 / w, 1 / h);
    this.aoMat.uniforms.resolution.value.set(this.ao.width, this.ao.height);
  }

  private draw(mat: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null): void {
    this.quad.material = mat;
    this.renderer.setRenderTarget(to);
    this.quad.render(this.renderer);
  }

  render(): void {
    const r = this.renderer;
    r.setRenderTarget(this.target);
    r.render(this.scene, this.camera);
    // Every pass below covers its whole target: no need to clear it first.
    const clear = r.autoClear;
    r.autoClear = false;
    const u = this.aoMat.uniforms;
    u.cameraProjectionMatrix.value.copy(this.camera.projectionMatrix);
    u.cameraProjectionMatrixInverse.value.copy(this.camera.projectionMatrixInverse);
    this.draw(this.aoMat, this.ao);
    this.draw(this.softMat, this.aoSoft);
    this.draw(this.brightMat, this.bright);
    let from = this.bright;
    for (const { a, b, blur } of this.glow) {
      const { tInput, uStep } = blur.uniforms;
      tInput.value = from.texture;
      uStep.value.set(1 / a.width, 0);
      this.draw(blur, a);
      tInput.value = a.texture;
      uStep.value.set(0, 1 / a.height);
      this.draw(blur, b);
      from = b;
    }
    this.draw(this.sumMat, this.glowSum);
    this.draw(this.finalMat, null);
    r.autoClear = clear;
  }

  dispose(): void {
    this.target.depthTexture?.dispose();
    for (const t of [this.target, this.ao, this.aoSoft, this.bright, this.glowSum, ...this.glow.flatMap((g) => [g.a, g.b])]) t.dispose();
    for (const m of [this.aoMat, this.softMat, this.brightMat, this.sumMat, this.finalMat, ...this.glow.map((g) => g.blur)]) m.dispose();
    this.noise.dispose();
    this.quad.dispose();
  }
}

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
  /** Which of the far cascades (1 or 2) is drawn this frame, and whether all of them are due. */
  private turn = 1;
  private all = true;

  constructor(private readonly scene: THREE.Scene, private readonly camera: THREE.PerspectiveCamera, private readonly sun: THREE.DirectionalLight) {
    this.csm = new CSM({
      camera,
      parent: scene,
      cascades: 3,
      maxFar: 3200,
      mode: 'practical',
      shadowMapSize: 2048,
      shadowBias: -0.0006,
      lightDirection: SUN.clone().negate(),
      lightIntensity: sun.intensity,
      lightNear: 1,
      lightFar: 5000,
      lightMargin: 400,
    });
    this.csm.fade = true;
    this.csm.updateFrustums();
    for (const l of this.csm.lights) {
      l.shadow.normalBias = 0.6;
      l.shadow.autoUpdate = false;
    }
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

  /** After the camera's aspect changed. Room for the widest view, or every change of it would be a new layout. */
  resize(widest: number): void {
    const { camera } = this;
    const fov = camera.fov;
    camera.fov = widest;
    camera.updateProjectionMatrix();
    this.csm.updateFrustums();
    camera.fov = fov;
    camera.updateProjectionMatrix();
    this.all = true;
  }

  /** `cut`: the camera jumped, so every cascade has to be drawn again. */
  update(cut = false): void {
    // Another level, another hour.
    if (this.csm.lightDirection.dot(SUN) > -0.9999) {
      this.csm.lightDirection.copy(SUN).negate();
      this.all = true;
    }
    for (const l of this.csm.lights) {
      l.color.copy(this.sun.color);
      l.intensity = this.sun.intensity;
    }
    this.scan();
    this.csm.update();
    // The near cascade every frame; the two far ones take turns. A shadow that
    // far off moves by less than a texel of its map in between.
    this.turn = 3 - this.turn;
    this.csm.lights.forEach((l, i) => (l.shadow.needsUpdate = i === 0 || i === this.turn || cut || this.all));
    this.all = false;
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
