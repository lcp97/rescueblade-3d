/**
 * Medal balancing. A par time per level: the copter really flies a nearest-first
 * route through the objectives (cabin of four, back to base to unload), plus a
 * fixed handling time per task (winch trip, landing, fire, rod, tower...). The
 * volcano's par is the black helicopter's missile schedule. Gold is about 1.8x
 * par and silver about 3x, rounded, so every level asks for the same skill.
 */
import { describe, expect, test } from 'vitest';
import { Controls } from '../copter';
import { Game } from '../game';
import { LEVELS, LevelDef } from '../level';
import { CABIN, VOLCANO_COPTER } from '../constants';

const clamp = (v: number, lim = 1) => Math.max(-lim, Math.min(lim, v));
function autopilot(game: Game, x: number, z: number, y: number, maxSpeed = 8): Controls {
  const c = game.copter;
  const dvx = clamp((x - c.x) * 0.04, maxSpeed) - c.vx;
  const dvz = clamp((z - c.z) * 0.04, maxSpeed) - c.vz;
  const fx = Math.cos(c.heading), fz = Math.sin(c.heading);
  return { pitch: clamp((dvx * fx + dvz * fz) * 0.6), roll: clamp((-dvx * fz + dvz * fx) * 0.6), yaw: 0, lift: clamp((y - c.y) * 0.08 - c.vy * 0.6), brake: false };
}
// Real flight time from the copter's spot to hover over (x,z) at height y.
function leg(g: Game, x: number, z: number, y: number): number {
  const c = g.copter; let t = 0, stall = 0; const cruise = Math.max(220, y + 40);
  for (; t < 120 && c.y < cruise - 10; t++) step(g, autopilot(g, c.x, c.z, cruise));
  for (let i = 0; i < 3000; i++, t++) {
    const far = Math.hypot(c.x - x, c.z - z) > 30;
    step(g, autopilot(g, x, z, far ? cruise : y));
    if (!far && Math.abs(c.y - y) < 8 && Math.hypot(c.vx, c.vz) < 0.6) break;
    if (!far && ++stall > 120) break;
  }
  return t;
}
/** Flies on regardless of hazards: only the route time is measured here. */
function step(g: Game, ctl: Controls) {
  g.copter.damage = 0;
  g.copter.fuel = 100;
  g.step(ctl);
  if (g.mission !== 'running') g.mission = 'running';
}
const ground = (g: Game, x: number, z: number) => Math.max(0, g.island.terrainHeight(x, z));

type P = { x: number; z: number; cost: number; people?: number; land?: boolean; y?: number };
const WINCH1 = 120, LANDC = 60, RUN = 80, FIREC = 150, UNLOAD = (n: number) => 30 + 16 * n;

function route(g: Game, base: { x: number; z: number; y: number }, pts: P[], cap = 99): number {
  let t = 0, load = 0; const left = [...pts];
  while (left.length) {
    const c = g.copter;
    left.sort((a, b) => Math.hypot(a.x - c.x, a.z - c.z) - Math.hypot(b.x - c.x, b.z - c.z));
    const p = left.shift()!;
    if ((p.people ?? 0) > 0 && load + (p.people ?? 0) > cap) { left.unshift(p); t += leg(g, base.x, base.z, base.y + 30) + LANDC + UNLOAD(load); load = 0; continue; }
    t += leg(g, p.x, p.z, p.y ?? ground(g, p.x, p.z) + 70) + p.cost; load += p.people ?? 0;
  }
  if (load > 0 || pts.some((p) => p.people)) t += leg(g, base.x, base.z, base.y + 30) + LANDC + UNLOAD(load);
  return t;
}

function parSeconds(): Map<number, number> {
  const out = new Map<number, number>();
  for (const L of LEVELS as LevelDef[]) {
    const g = new Game(L); g.start();
    const pad = g.island.helipads.find((h) => h.isBase)!;
    const base = { x: pad.x, z: pad.z, y: pad.top };
    const pts: P[] = [];
    const cap = CABIN.capacity;
    if (L.goal === 'pads-buoys') {
      for (const h of g.island.helipads) if (!h.isBase) pts.push({ x: h.x, z: h.z, y: h.top + 30, cost: LANDC });
      for (const b of g.buoys) pts.push({ x: b.x, z: b.z, y: 60, cost: 30 });
    }
    if (L.goal === 'pickups') { for (const p of g.pickups) pts.push({ x: p.x, z: p.z, y: p.y + 70, cost: WINCH1 }); }
    const surv = () => { for (const s of g.survivors) { if (s.carrier !== undefined) { const tr = g.traffic[s.carrier]; pts.push({ x: tr.x, z: tr.z, y: tr.y + 30, cost: WINCH1 + 150, people: 1 }); continue; } pts.push({ x: s.x, z: s.z, y: s.y + 70, cost: s.raft || s.wreckSeat || s.roof ? WINCH1 : RUN, people: 1 }); } };
    if (L.goal === 'rescue') surv();
    if (L.goal === 'fires') for (const f of g.fires) pts.push({ x: f.x, z: f.z, y: f.y + 150, cost: FIREC });
    if (L.goal === 'plant') { surv(); for (const r of g.rods) pts.push({ x: r.x, z: r.z, y: r.y + 90, cost: 250 }); const fires = [...g.fires].slice(0, Math.max(0, 7 - g.rods.length)); for (const f of fires) pts.push({ x: f.x, z: f.z, y: f.y + 150, cost: FIREC }); }
    if (L.goal === 'snow') { for (const s of g.survivors) pts.push({ x: s.x, z: s.z, y: s.y + 70, cost: 265, people: 1 });
      for (const o of g.island.obstacles.filter((o) => o.kind === 'mastFoot')) pts.push({ x: o.x, z: o.z, y: 200, cost: 230 });
      const sb = g.snowball!; let px = sb.x, pz = sb.z; for (const f of g.fires) { const d = Math.hypot(f.x - px, f.z - pz); pts.push({ x: f.x, z: f.z, y: f.y + 120, cost: d / 1.5 + 100 }); px = f.x; pz = f.z; } }
    if (L.goal === 'warheads') { for (const s of g.survivors) pts.push({ x: s.x, z: s.z, y: s.y + 70, cost: WINCH1, people: 1 }); }
    let t = 0;
    if (L.goal === 'volcano') { t = VOLCANO_COPTER.firstWait + (VOLCANO_COPTER.missiles - 1) * (VOLCANO_COPTER.waitMin + VOLCANO_COPTER.waitRand / 2) + 200; }
    else t = route(g, base, pts, cap);
    if (L.goal === 'warheads') for (const w of g.warheads) { t += leg(g, w.x, w.z, w.y + 80) + WINCH1 + 40; t += leg(g, base.x, base.z, base.y + 90) + 90; }
    if (L.goal === 'pickups' || L.goal === 'fires' || L.goal === 'snow') t += leg(g, base.x, base.z, base.y + 30) + LANDC;
    out.set(L.number, t / 30);
  }
  return out;
}

describe('medal balancing', () => {
  const par = parSeconds();
  for (const L of LEVELS) {
    test(`level ${L.number}: gold and silver times are in step with the par time`, () => {
      const p = par.get(L.number)!;
      const gold = L.medals.gold.ticks / 30;
      const silver = L.medals.silver.ticks / 30;
      expect(gold / p).toBeGreaterThanOrEqual(1.5);
      expect(gold / p).toBeLessThanOrEqual(2.5);
      expect(silver / gold).toBeGreaterThanOrEqual(1.5);
      expect(silver / gold).toBeLessThanOrEqual(2.1);
      expect(L.medals.silver.damage).toBeGreaterThan(L.medals.gold.damage);
    });
  }
});
