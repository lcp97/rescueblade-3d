/**
 * Takes the picture of each level shown in the main menu (public/shots/rbN.webp)
 * from the running game. Needs the dev server (npm run dev), Playwright with
 * Chromium, and Pillow for the WebP files:
 *
 *   node scripts/make-level-shots.mjs [http://localhost:5173] [rb1,rb4]
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const url = process.argv[2] ?? 'http://localhost:5173';
const only = process.argv[3]?.split(',');

/**
 * What each picture frames. `at` picks the subject; the camera stands `dist`
 * away and `up` above it, `turn` degrees round from the line that runs from
 * the island's centre out through the subject, and looks `look` above it and
 * `pan` to its right. The copter hovers in front of the camera: `copter` is
 * its distance, then how far right and up of the middle of the picture.
 * `ground` sets the height of the subject where the land does not give it, and
 * `each` runs before every step.
 */
const SHOTS = {
  rb1: { at: 'g.island.helipads.find((p) => p.isBase)', turn: 30, dist: 330, up: 120, look: 45, pan: 40, copter: [170, 38, 22] },
  rb2: { at: 'g.pickups[0]', turn: 25, dist: 230, up: 60, look: 40, pan: 45, copter: [170, 45, 25] },
  rb3: { at: 'g.fires[0]', turn: 20, dist: 210, up: 60, look: 45, pan: 40, copter: [165, 45, 18] },
  rb4: { at: "g.island.obstacles.find((o) => o.kind === 'oilrig')", turn: 140, dist: 330, up: 70, look: 75, pan: 60, copter: [170, 48, 14] },
  rb5: { at: 'g.island.wreck', turn: 20, dist: 330, up: 90, look: 55, pan: 50, copter: [170, 40, 22] },
  rb6: { at: "g.island.obstacles.find((o) => o.kind === 'reactor')", turn: 20, dist: 400, up: 110, look: 80, pan: -50, copter: [170, -48, 16] },
  rb7: { at: 'g.island.towers[0]', turn: 80, dist: 260, up: 80, look: 50, pan: 40, copter: [170, 45, 20] },
  rb8: { at: 'g.warheads[0]', turn: 100, dist: 230, up: 70, look: 35, pan: 40, copter: [170, 42, 22] },
  rb9: { at: '({ x: 0, z: 0 })', turn: 0, dist: 560, up: 330, look: 170, pan: 60, copter: [170, 42, 18] },
  b1: { at: 'g.script.eye', turn: 20, dist: 520, up: 170, look: 200, pan: 50, copter: [190, 48, -14] },
  b2: { at: 'g.script.ships[0]', turn: 35, dist: 430, up: 120, look: 160, pan: 60, copter: [170, 45, 2] },
  b3: { at: 'g.script.bodzillas[0]', turn: 25, dist: 330, up: 90, look: 80, pan: 70, copter: [170, 45, 18], each: "g.script.bodzillas[0].mode = 'exhale'; g.script.bodzillas[0].age = 20" },
  b4: { at: 'g.script.squid', turn: 120, dist: 250, up: 80, look: 45, pan: 60, copter: [170, 48, 8] },
  c1: { at: "g.script.sites[g.script.loads.findIndex((l) => l.kind === 'bridge')]", turn: 40, dist: 260, up: 110, look: 25, pan: 40, copter: [170, 42, 26] },
  calls: { at: 'g.island.helipads.find((p) => p.isBase)', turn: 75, dist: 250, up: 60, look: 55, pan: 40, copter: [150, 36, 16] },
  // The large card of the archipelago's page: Cinder Peak, with the other isles in the haze behind it.
  duty: { at: 'g.island.isles[2]', turn: 14, dist: 1000, up: 330, look: 150, pan: 60, copter: [170, 44, 14], wide: true, ground: 0 },
  s1: { at: 'g.script.gates[1]', turn: 60, dist: 300, up: 80, look: 45, pan: 40, copter: [165, 42, 16] },
  s2: { at: 'g.script.marks[0]', turn: 30, dist: 230, up: 110, look: 15, pan: 30, copter: [165, 36, 26] },
  s3: { at: 'g.script.loads[0]', turn: 30, dist: 150, up: 70, look: 18, pan: 34, copter: [165, 40, 24] },
  s4: { at: 'g.island.helipads.find((p) => p.isBase)', turn: 60, dist: 360, up: 150, look: 60, pan: 45, copter: [170, 42, 24] },
};
/** The menu page that shows a level. */
const pageOf = (id) => (id === 'duty' ? 'career' : id.startsWith('rb') ? 'levels' : id.startsWith('b') ? 'bermuda' : 'extra');

const out = new URL('../public/shots/', import.meta.url).pathname;
mkdirSync(out, { recursive: true });
const tmp = mkdtempSync(join(tmpdir(), 'shots-'));
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
await page.addInitScript(() => {
  localStorage.setItem('rb3d_settings', JSON.stringify({ quality: 'high', hints: false, unlockAll: true, shake: false }));
  // The game only advances when this script asks for a frame.
  let cb = null;
  let clock = 0;
  window.requestAnimationFrame = (f) => ((cb = f), 1);
  window.__step = (n) => {
    clock ||= performance.now();
    for (let i = 0; i < n; i++) {
      clock += 34;
      cb?.(clock);
    }
  };
});
/** Steps the game until "Loading" is gone. */
const loaded = () =>
  page.evaluate(async () => {
    while (!document.getElementById('loading').hidden) {
      window.__step(1);
      await new Promise((r) => setTimeout(r, 20));
    }
  });
for (const [id, shot] of Object.entries(SHOTS)) {
  if (only && !only.includes(id)) continue;
  await page.setViewportSize(shot.wide ? { width: 1280, height: 720 } : { width: 640, height: 360 });
  await page.goto(`${url}/?touch=0`);
  await page.waitForFunction(() => window.rb3d, null, { polling: 100 });
  await loaded();
  await page.evaluate(
    ([i, tab]) => {
      const press = (action) => {
        document.querySelector(`[data-action="${action}"]`)?.click();
        window.__step(2);
      };
      press('back'); // from the news
      press(`page:${tab}`);
      press(`level:${i}`);
    },
    [id, pageOf(id)],
  );
  await loaded();
  await page.evaluate(() => document.querySelector('[data-action="takeoff"]').click());
  await page.evaluate((s) => {
    const { game: g, view } = window.rb3d;
    const t = new Function('g', `return ${s.at}`)(g);
    const ground = s.ground ?? Math.max(0, g.island.terrainHeight(t.x, t.z));
    const each = new Function('g', s.each ?? '');
    const a = Math.atan2(t.z, t.x) + (s.turn * Math.PI) / 180;
    const right = [Math.sin(a), -Math.cos(a)];
    const eye = { x: t.x + Math.cos(a) * s.dist, z: t.z + Math.sin(a) * s.dist };
    const eyeY = Math.max(ground + s.up, g.island.terrainHeight(eye.x, eye.z) + 30);
    const aim = { x: t.x + right[0] * s.pan, y: ground + s.look, z: t.z + right[1] * s.pan };
    const [far, side, high] = s.copter;
    const len = Math.hypot(aim.x - eye.x, aim.y - eyeY, aim.z - eye.z);
    const pose = {
      x: eye.x + ((aim.x - eye.x) / len) * far + right[0] * side,
      y: eyeY + ((aim.y - eyeY) / len) * far + high,
      z: eye.z + ((aim.z - eye.z) / len) * far + right[1] * side,
      vx: 0, vy: 0, vz: 0, pitch: 0, roll: 0, damage: 0, fuel: 100,
      heading: a + Math.PI - Math.sign(side) * 1.1,
    };
    view.updateCamera = () => {
      view.camera.position.set(eye.x, eyeY, eye.z);
      view.camera.lookAt(aim.x, aim.y, aim.z);
      view.cameraYaw = a + Math.PI;
    };
    const render = view.render.bind(view);
    view.render = (...args) => window.__draw && render(...args);
    for (let i = 0; i < 34; i++) {
      Object.assign(g.copter, pose);
      each(g);
      window.__draw = i > 28;
      window.__step(1);
    }
  }, shot);
  await page.addStyleTag({ content: '#hud, #touch { display: none !important }' });
  await page.screenshot({ path: join(tmp, `${id}.png`) });
  execFileSync('python3', ['-c',
    'import sys; from PIL import Image; Image.open(sys.argv[1]).convert("RGB").resize((int(sys.argv[3]), int(sys.argv[3]) * 9 // 16), Image.LANCZOS).save(sys.argv[2], quality=76, method=6)',
    join(tmp, `${id}.png`), join(out, `${id}.webp`), shot.wide ? '960' : '480']);
  console.log(id);
}
await browser.close();
