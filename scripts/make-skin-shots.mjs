/**
 * Takes the picture of each helicopter skin shown in the workshop
 * (public/skins/<id>.webp). Needs the dev server (npm run dev), Playwright with
 * Chromium, and Pillow for the WebP files:
 *
 *   node scripts/make-skin-shots.mjs [http://localhost:5173] [shark,gold]
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const url = process.argv[2] ?? 'http://localhost:5173';
const only = process.argv[3]?.split(',') ?? null;

const out = new URL('../public/skins/', import.meta.url).pathname;
mkdirSync(out, { recursive: true });
const tmp = mkdtempSync(join(tmpdir(), 'skins-'));
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage();
// The game itself stays still: this script only borrows its modules.
await page.addInitScript(() => (window.requestAnimationFrame = () => 1));
await page.goto(url);
const ids = await page.evaluate(async (wanted) => {
  const load = (path) => import(/* @vite-ignore */ path);
  // The very copy of Three.js that the game's modules use.
  const three = /from\s*"([^"]*three[^"]*)"/.exec(await (await fetch('/src/render/copter.ts')).text())[1];
  const [THREE, { buildCopter, loadCopter }, { liveryOf }, { setSurfaceQuality }, { SKINS }, { loadFigure }] = await Promise.all(
    [three, '/src/render/copter.ts', '/src/render/liveries.ts', '/src/render/surfaces.ts', '/src/sim/skins.ts', '/src/render/figure.ts'].map(load),
  );
  await Promise.all([setSurfaceQuality('high'), loadCopter(), loadFigure('pilot')]);
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(960, 540, false);
  const scene = new THREE.Scene();
  const sky = document.createElement('canvas');
  sky.width = 2;
  sky.height = 64;
  const g = sky.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 64);
  grad.addColorStop(0, '#5fa6dc');
  grad.addColorStop(1, '#d8edf5');
  g.fillStyle = grad;
  g.fillRect(0, 0, 2, 64);
  scene.background = new THREE.CanvasTexture(sky);
  scene.background.colorSpace = THREE.SRGBColorSpace;
  const sun = new THREE.DirectionalLight(0xfff3d6, 2.6);
  sun.position.set(400, 700, 600);
  scene.add(new THREE.HemisphereLight(0xdff4ff, 0x7c9a7a, 1.6), sun);
  const camera = new THREE.PerspectiveCamera(19.5, 16 / 9, 2, 2000);
  camera.position.set(98, 46, 176);
  camera.lookAt(-14, 6, 0);
  window.shoot = (id) => {
    const m = buildCopter(liveryOf(id));
    m.rotor.rotation.y = 0.5;
    for (const l of m.navLights.strobe) l.visible = false;
    for (const d of m.damage) d.mesh.visible = false;
    scene.add(m.root);
    renderer.render(scene, camera);
    const png = renderer.domElement.toDataURL('image/png');
    scene.remove(m.root);
    m.dispose();
    return png;
  };
  return SKINS.map((s) => s.id).filter((id) => !wanted || wanted.includes(id));
}, only);
for (const id of ids) writeFileSync(join(tmp, `${id}.png`), Buffer.from((await page.evaluate((i) => window.shoot(i), id)).split(',')[1], 'base64'));
await browser.close();
execFileSync('python3', ['-c', `
import sys
from PIL import Image
tmp, out, *ids = sys.argv[1:]
for i in ids:
    Image.open(f'{tmp}/{i}.png').convert('RGB').resize((320, 180), Image.LANCZOS).save(f'{out}{i}.webp', quality=80, method=6)
`, tmp, out, ...ids]);
console.log(ids.length, 'skins');
