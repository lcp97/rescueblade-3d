import { Archipelago } from '../sim/archipelago';
import type { Game } from '../sim/game';
import type { Island } from '../sim/island';
import type { LevelDef } from '../sim/level';
import { Call, clock } from '../sim/missions/calls';
import { DutyScript } from '../sim/missions/duty';

/**
 * The map of the archipelago: the whole of it on the pause page, and what the
 * mini-map shows round the copter.
 */

type Rgb = [number, number, number];

const SEA: Rgb = [24, 88, 130];
const SHOAL: Rgb = [58, 152, 178];
const HILL = 7;
const PEAK = 120;
/** By the kind of isle: beach, land, heights. */
const GROUND: Record<string, [Rgb, Rgb, Rgb]> = {
  green: [[240, 214, 140], [96, 172, 70], [168, 156, 134]],
  snow: [[206, 220, 232], [238, 242, 250], [214, 222, 240]],
  volcanic: [[70, 64, 62], [120, 108, 102], [92, 80, 76]],
  industrial: [[240, 214, 140], [138, 146, 92], [168, 156, 134]],
};
const LAVA: Rgb = [255, 120, 30];

/** Texels of the painted map, and px from its middle to its edge. */
const SIZE = 1024;
const rangeOf = (island: Island) => island.playRadius * 1.06;

const charts = new Map<LevelDef, HTMLCanvasElement>();

/** The isles from above, painted once. */
function chart(island: Archipelago): HTMLCanvasElement {
  const known = charts.get(island.level);
  if (known) return known;
  const c = document.createElement('canvas');
  c.width = c.height = SIZE;
  const g = c.getContext('2d')!;
  const img = g.createImageData(SIZE, SIZE);
  const range = rangeOf(island);
  const cell = (2 * range) / SIZE;
  for (let k = 0; k < SIZE * SIZE; k++) img.data.set([...SEA, 255], k * 4);
  for (const { x, z, land } of island.isles) {
    const [beach, ground, top] = GROUND[land.level.theme ?? 'green'] ?? GROUND.green;
    const pool = land.level.crater ? land.lavaPool().radius : 0;
    const r = land.radius * 1.35;
    const at = (v: number) => Math.round((v + range) / cell);
    for (let j = at(z - r); j <= at(z + r); j++) {
      for (let i = at(x - r); i <= at(x + r); i++) {
        const lx = (i + 0.5) * cell - range - x;
        const lz = (j + 0.5) * cell - range - z;
        const h = land.terrainHeight(lx, lz);
        if (h <= -16) continue;
        const rgb = pool && Math.hypot(lx, lz) < pool ? LAVA : h > PEAK ? top : h > HILL ? ground : h > 0 ? beach : SHOAL;
        img.data.set(rgb, (j * SIZE + i) * 4);
      }
    }
  }
  g.putImageData(img, 0, 0);
  charts.set(island.level, c);
  return c;
}

/** Lays the painted map under a map drawn with `toMap`. */
export function layChart(ctx: CanvasRenderingContext2D, island: Archipelago, toMap: (x: number, z: number) => [number, number]): void {
  const range = rangeOf(island);
  const [x0, y0] = toMap(-range, -range);
  const [x1, y1] = toMap(range, range);
  ctx.drawImage(chart(island), x0, y0, x1 - x0, y1 - y0);
}

const COLOUR: Record<Call['kind'], string> = { land: '#ffffff', sea: '#ffffff', group: '#ffffff', rig: '#ffffff', injured: '#ff5a4d', fire: '#ff9a2a' };

/** The calls that are too far off for the mini-map, as marks round its rim: `half` is the middle, `range` px reach the rim. */
export function drawRim(ctx: CanvasRenderingContext2D, g: Game, half: number, range: number): void {
  if (!(g.script instanceof DutyScript)) return;
  const c = g.copter;
  const target = g.nextTarget();
  const mark = (x: number, z: number, r: number, fill: string) => {
    const dx = x - c.x;
    const dz = z - c.z;
    const d = Math.hypot(dx, dz);
    if (d < range * 0.97) return;
    const a = half + (dx / d) * (half - 9);
    const b = half + (dz / d) * (half - 9);
    ctx.beginPath();
    ctx.arc(a, b, r, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = '#0a1a36';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.lineWidth = 1;
  };
  for (const v of g.script.calls) {
    const at = g.script.siteOf(v);
    if (at && !v.safe) mark(at.x, at.z, 4, COLOUR[v.kind]);
  }
  if (target) mark(target.x, target.z, 6, '#ffc83d');
}

/** Writes with a dark edge, so that it reads over land and sea. */
function write(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, fill: string, align: CanvasTextAlign = 'center'): void {
  ctx.font = `600 ${size}px 'Barlow Condensed', sans-serif`;
  ctx.textAlign = align;
  ctx.lineJoin = 'round';
  ctx.lineWidth = 4;
  ctx.strokeStyle = 'rgba(10, 26, 54, 0.9)';
  ctx.strokeText(text, x, y);
  ctx.fillStyle = fill;
  ctx.fillText(text, x, y);
}

/** The whole map, north up: the isles by name, every pad, the calls that are open and the copter. */
export function drawAtlas(canvas: HTMLCanvasElement, g: Game): void {
  const { island, script } = g;
  if (!(island instanceof Archipelago) || !(script instanceof DutyScript)) return;
  // Drawn at the size it has on the page, as sharp as the screen.
  const size = Math.max(200, canvas.clientWidth);
  const scale = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = canvas.height = Math.round(size * scale);
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  const range = rangeOf(island);
  const toMap = (x: number, z: number): [number, number] => [(x / range / 2 + 0.5) * size, (z / range / 2 + 0.5) * size];
  layChart(ctx, island, toMap);
  const k = size / 520;
  const small = Math.max(12, 14 * k);

  // Where the strong wind begins.
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, (island.playRadius / range / 2) * size, 0, Math.PI * 2);
  ctx.setLineDash([5, 6]);
  ctx.strokeStyle = 'rgba(247, 249, 252, 0.45)';
  ctx.stroke();
  ctx.setLineDash([]);

  const { rig } = island.level;
  if (rig) {
    const [x, y] = toMap(rig.x, rig.z);
    ctx.fillStyle = '#8f97a3';
    ctx.fillRect(x - 6 * k, y - 6 * k, 12 * k, 12 * k);
  }
  for (const p of island.helipads) {
    const [x, y] = toMap(p.x, p.z);
    const r = (p.isBase ? 8 : 6) * k;
    ctx.beginPath();
    if (p.isBase) ctx.roundRect(x - r, y - r, r * 2, r * 2, 2);
    else ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = p.isBase ? '#f2541b' : '#2f9d62';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
    ctx.font = `700 ${r * 1.5}px 'Barlow Condensed', sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.fillText('H', x, y + r * 0.55);
  }
  // Names under the isles.
  for (const { name, x, z, land } of island.isles) {
    const [a, b] = toMap(x, z + land.radius);
    write(ctx, name, a, b + small * 1.1, small * 1.05, '#ffffff');
  }
  if (rig) {
    const [a, b] = toMap(rig.x, rig.z);
    write(ctx, rig.name, a, b + small * 1.9, small * 1.05, '#ffffff');
  }

  for (const v of script.calls) {
    const at = script.siteOf(v);
    if (!at || v.safe) continue;
    const [x, y] = toMap(at.x, at.z);
    ctx.beginPath();
    ctx.arc(x, y, 6 * k, 0, Math.PI * 2);
    ctx.fillStyle = COLOUR[v.kind];
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#e8262b';
    ctx.stroke();
    // Towards the middle of the map, where there is room for it.
    const left = x > size * 0.72;
    write(ctx, `${clock(v.left)}  $${v.pay ?? 0}`, x + (left ? -11 : 11) * k, y - 4 * k, small * 1.1, '#ffc83d', left ? 'right' : 'left');
  }

  const c = g.copter;
  const [cx, cy] = toMap(c.x, c.z);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(c.heading);
  ctx.scale(1.5 * k, 1.5 * k);
  ctx.beginPath();
  ctx.moveTo(9, 0);
  ctx.lineTo(-6, -6);
  ctx.lineTo(-2.5, 0);
  ctx.lineTo(-6, 6);
  ctx.closePath();
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = '#0a1a36';
  ctx.stroke();
  ctx.restore();
}

export const ATLAS_HTML = `<div class="atlas"><canvas id="atlas" role="img" aria-label="Map of the archipelago"></canvas>
  <ul class="legend"><li class="base">Base: land people here</li><li class="pad">Fuel</li><li class="call">Call: time left and pay</li></ul></div>`;
