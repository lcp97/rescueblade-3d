import * as THREE from 'three';

/**
 * Painted skins for lofted bodies (the helicopter's fuselage and cowling).
 *
 * A body is a row of rounded cross-sections along x. Its texture is unrolled:
 * across is x, down is the way round the section, from the belly up the port
 * side, over the roof and down the starboard side. The painter works in the
 * body's own side view (x, y), so windows, doors, stripes and lettering are
 * drawn as on a blueprint and land crisp on the curved surface.
 */

/** x, half width, top, bottom, and roundness (2 = ellipse, 4 = rounded box). */
export type Station = [number, number, number, number, number];

export class Body {
  readonly x0: number;
  readonly x1: number;

  constructor(readonly stations: Station[]) {
    this.x0 = stations[stations.length - 1][0];
    this.x1 = stations[0][0];
  }

  /** Section at x: half width, top, bottom, roundness (Catmull-Rom between stations). */
  at(x: number): [number, number, number, number] {
    const s = this.stations;
    x = Math.min(this.x1, Math.max(this.x0, x));
    let i = 0;
    while (i < s.length - 2 && x < s[i + 1][0]) i++;
    const a = s[i];
    const b = s[i + 1];
    const p0 = s[Math.max(0, i - 1)];
    const p3 = s[Math.min(s.length - 1, i + 2)];
    const h = b[0] - a[0];
    const t = (x - a[0]) / h;
    const t2 = t * t;
    const t3 = t2 * t;
    const f = (k: number): number => {
      const m0 = i === 0 ? b[k] - a[k] : ((b[k] - p0[k]) / (b[0] - p0[0])) * h;
      const m1 = i === s.length - 2 ? b[k] - a[k] : ((p3[k] - a[k]) / (p3[0] - a[0])) * h;
      return (2 * t3 - 3 * t2 + 1) * a[k] + (t3 - 2 * t2 + t) * m0 + (3 * t2 - 2 * t3) * b[k] + (t3 - t2) * m1;
    };
    return [Math.max(0.05, f(1)), f(2), f(3), f(4)];
  }

  /**
   * Surface point at x and way round s: 0 is the middle of the roof, +1 the
   * belly down the starboard side (+z), -1 the belly down the port side.
   */
  point(x: number, s: number, out = new THREE.Vector3()): THREE.Vector3 {
    const [hw, top, bot, n] = this.at(x);
    const a = s * Math.PI;
    const c = Math.cos(a);
    const q = Math.sin(a);
    const y = (top + bot) / 2 + ((top - bot) / 2) * Math.sign(c) * Math.pow(Math.abs(c), 2 / n);
    const z = hw * Math.sign(q) * Math.pow(Math.abs(q), 2 / n);
    return out.set(x, y, z);
  }

  /** Length in px from the roof's middle line down one side to the belly's. */
  girth(x: number): number {
    const [hw, top, bot] = this.at(x);
    return ((hw + (top - bot) / 2) / 2) * Math.PI;
  }

  /** Outward normal at (x, s), by differences. */
  normal(x: number, s: number): THREE.Vector3 {
    const e = 0.004;
    const dx = Math.min(0.4, (this.x1 - this.x0) * 0.01);
    const u = this.point(Math.min(this.x1, x + dx), s).sub(this.point(Math.max(this.x0, x - dx), s));
    const v = this.point(x, s + e).sub(this.point(x, s - e));
    const n = v.cross(u);
    return n.lengthSq() > 1e-12 ? n.normalize() : new THREE.Vector3(Math.sign(x - (this.x0 + this.x1) / 2), 0, 0);
  }

  /** Way round (0..1) of the point at height y on the side of the section at x. */
  way(x: number, y: number): number {
    const [, top, bot, n] = this.at(x);
    const hh = Math.max(0.05, (top - bot) / 2);
    const k = Math.min(1, Math.max(-1, (y - (top + bot) / 2) / hh));
    return Math.acos(Math.sign(k) * Math.pow(Math.abs(k), n / 2)) / Math.PI;
  }

  /** Point on the side at height y (side +1 starboard, -1 port), pushed out by `lift`. */
  side(x: number, y: number, side: number, lift = 0): THREE.Vector3 {
    const s = this.way(x, y) * side;
    return this.point(x, s).addScaledVector(this.normal(x, s), lift);
  }

  /**
   * The skin itself, with texture coordinates inside `rect`. `lift` moves it
   * along the normals (glass just under the frames, an outline just outside).
   */
  geometry(rect: Rect, nx: number, na: number, lift = 0, from = this.x0, to = this.x1): THREE.BufferGeometry {
    const pos: number[] = [];
    const nor: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    const p = new THREE.Vector3();
    for (let i = 0; i <= nx; i++) {
      // Closer sections towards both ends, where the body curves in.
      const t = i / nx;
      const x = from + (to - from) * (0.6 * t + 0.4 * (0.5 - 0.5 * Math.cos(t * Math.PI)));
      for (let j = 0; j <= na; j++) {
        const s = -1 + (2 * j) / na;
        const n = this.normal(x, s);
        this.point(x, s, p).addScaledVector(n, lift);
        pos.push(p.x, p.y, p.z);
        nor.push(n.x, n.y, n.z);
        const [u, v] = rect.uv(x, s, this);
        uv.push(u, v);
      }
    }
    const w = na + 1;
    for (let i = 0; i < nx; i++) {
      for (let j = 0; j < na; j++) {
        const a = i * w + j;
        idx.push(a, a + 1, a + w, a + 1, a + w + 1, a + w);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    return g;
  }
}

/** Where a body lives in the sheet, in shares of its size. */
export class Rect {
  constructor(readonly x: number, readonly y: number, readonly w: number, readonly h: number) {}

  /** Texture coordinates of (x, s) of a body. */
  uv(x: number, s: number, body: Body): [number, number] {
    return [this.x + (this.w * (x - body.x0)) / (body.x1 - body.x0), 1 - (this.y + this.h * (0.5 + s / 2))];
  }
}

export interface Fill {
  color?: string;
  /** Gloss of the paint, 0..1. */
  gloss?: number;
  /** How much the paint shines by itself, 0..1 (paint over it without one and it stays). */
  glow?: number;
  /** Cuts a hole: glass goes behind it. */
  cut?: boolean;
  /** Draws the outline this wide instead of filling. */
  line?: number;
  sides?: number[];
  alpha?: number;
}

export type P2 = [number, number];

/** Colour and gloss sheets shared by the bodies of one aircraft. */
export class Sheet {
  readonly map: THREE.CanvasTexture;
  readonly gloss: THREE.CanvasTexture;
  private readonly c: CanvasRenderingContext2D;
  private readonly g: CanvasRenderingContext2D;

  constructor(readonly width: number, readonly height: number) {
    const make = () => {
      const cv = document.createElement('canvas');
      cv.width = width;
      cv.height = height;
      return cv.getContext('2d')!;
    };
    this.c = make();
    this.g = make();
    this.map = new THREE.CanvasTexture(this.c.canvas);
    this.map.colorSpace = THREE.SRGBColorSpace;
    this.map.anisotropy = 8;
    this.gloss = new THREE.CanvasTexture(this.g.canvas);
    this.gloss.anisotropy = 4;
  }

  private style(f: Fill, scale: number, draw: (ctx: CanvasRenderingContext2D) => void): void {
    for (const [ctx, col] of [
      [this.c, f.color],
      [this.g, f.gloss === undefined && f.glow === undefined ? undefined : `rgb(${Math.round((f.gloss ?? 0) * 255)},${Math.round((f.glow ?? 0) * 255)},0)`],
    ] as const) {
      if (!col && !f.cut) continue;
      ctx.save();
      if (f.cut) {
        if (ctx === this.g) {
          ctx.restore();
          continue;
        }
        ctx.globalCompositeOperation = 'destination-out';
      }
      ctx.globalAlpha = f.alpha ?? 1;
      ctx.fillStyle = ctx.strokeStyle = col ?? '#000';
      if (f.line) {
        ctx.lineWidth = f.line * scale;
        ctx.lineJoin = ctx.lineCap = 'round';
      }
      draw(ctx);
      if (f.line) ctx.stroke();
      else ctx.fill();
      ctx.restore();
    }
  }

  /** Fills a rectangle of the sheet (shares of its size). */
  fill(r: Rect, f: Fill): void {
    this.style(f, 1, (ctx) => {
      ctx.beginPath();
      ctx.rect(r.x * this.width, r.y * this.height, r.w * this.width, r.h * this.height);
    });
  }

  /** Pixels per px of the body, along x. */
  scale(body: Body, r: Rect): number {
    return (r.w * this.width) / (body.x1 - body.x0);
  }

  private path(ctx: CanvasRenderingContext2D, body: Body, r: Rect, pts: P2[], way: (x: number, y: number) => number, closed: boolean): void {
    ctx.beginPath();
    const n = closed ? pts.length : pts.length - 1;
    for (let i = 0; i < n; i++) {
      const [ax, ay] = pts[i];
      const [bx, by] = pts[(i + 1) % pts.length];
      const k = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 0.8));
      for (let j = i === 0 ? 0 : 1; j <= k; j++) {
        const x = ax + ((bx - ax) * j) / k;
        const y = ay + ((by - ay) * j) / k;
        const [u, v] = r.uv(x, way(x, y), body);
        if (i === 0 && j === 0) ctx.moveTo(u * this.width, (1 - v) * this.height);
        else ctx.lineTo(u * this.width, (1 - v) * this.height);
      }
    }
    if (closed) ctx.closePath();
  }

  /** A shape drawn in side view (x, y), on both sides unless `sides` says otherwise. */
  side(body: Body, r: Rect, pts: P2[], f: Fill, closed = true): void {
    for (const s of f.sides ?? [1, -1]) {
      this.style(f, this.scale(body, r), (ctx) => this.path(ctx, body, r, pts, (x, y) => body.way(x, y) * s, closed));
    }
  }

  /** Frees the textures. */
  /** How many aircraft wear it. */
  users = 0;

  dispose(): void {
    this.map.dispose();
    this.gloss.dispose();
  }

  /** A shape drawn unrolled, in (x, way round): for the windscreen and the roof. */
  round(body: Body, r: Rect, pts: P2[], f: Fill, closed = true): void {
    for (const s of f.sides ?? [1, -1]) {
      this.style(f, this.scale(body, r), (ctx) => this.path(ctx, body, r, pts, (_x, w) => w * s, closed));
    }
  }

  /**
   * A round spot of radius r (px) at (x, way round), true to size wherever it
   * lies on the body. `edge` bends its outline: the radius at each angle, as a share.
   */
  spot(body: Body, r: Rect, x: number, w: number, radius: number, f: Fill, edge: (a: number) => number = () => 1, steps = 28): void {
    const k = 1 / body.girth(x);
    const pts = Array.from({ length: steps }, (_, i): P2 => {
      const a = (i / steps) * Math.PI * 2;
      const q = radius * edge(a);
      return [x + Math.cos(a) * q, w + Math.sin(a) * q * k];
    });
    this.round(body, r, pts, f);
  }

  /** Lettering on both sides, reading the right way round, centred at (x, y), `h` high. */
  text(body: Body, r: Rect, text: string, x: number, y: number, h: number, f: Fill & { font?: string; stretch?: number }): void {
    const kx = this.scale(body, r);
    for (const s of f.sides ?? [1, -1]) {
      const [u, v] = r.uv(x, body.way(x, y) * s, body);
      // Local scale down the side: pixels per px of height.
      const [, v1] = r.uv(x, body.way(x, y - 1) * s, body);
      const ky = Math.abs(v1 - v) * this.height;
      this.style(f, 1, (ctx) => {
        ctx.translate(u * this.width, (1 - v) * this.height);
        ctx.scale(s * kx * (f.stretch ?? 1), s * ky);
        ctx.font = `${f.font ?? '900 italic'} 10px "Arial Black", Arial, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.scale(h / 10, h / 10);
        ctx.fillText(text, 0, 0.6);
        ctx.beginPath();
      });
    }
  }

  /** Row of rivets along a line in side view. */
  rivets(body: Body, r: Rect, pts: P2[], gap: number, color: string, size = 0.13): void {
    const k = this.scale(body, r);
    for (const s of [1, -1]) {
      this.style({ color }, 1, (ctx) => {
        ctx.beginPath();
        for (let i = 0; i < pts.length - 1; i++) {
          const [ax, ay] = pts[i];
          const [bx, by] = pts[i + 1];
          const n = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / gap));
          for (let j = 0; j < n; j++) {
            const x = ax + ((bx - ax) * j) / n;
            const y = ay + ((by - ay) * j) / n;
            const [u, v] = r.uv(x, body.way(x, y) * s, body);
            ctx.moveTo(u * this.width + size * k, (1 - v) * this.height);
            ctx.arc(u * this.width, (1 - v) * this.height, size * k, 0, Math.PI * 2);
          }
        }
      });
    }
  }
}

/** Rounds the corners of a polygon. */
export function rounded(pts: P2[], radius: number, steps = 4): P2[] {
  const out: P2[] = [];
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const p = pts[(i + n - 1) % n];
    const c = pts[i];
    const q = pts[(i + 1) % n];
    const a = Math.hypot(p[0] - c[0], p[1] - c[1]);
    const b = Math.hypot(q[0] - c[0], q[1] - c[1]);
    const r = Math.min(radius, a / 2, b / 2);
    const s: P2 = [c[0] + ((p[0] - c[0]) * r) / a, c[1] + ((p[1] - c[1]) * r) / a];
    const e: P2 = [c[0] + ((q[0] - c[0]) * r) / b, c[1] + ((q[1] - c[1]) * r) / b];
    for (let k = 0; k <= steps; k++) {
      const t = k / steps;
      const u = 1 - t;
      out.push([u * u * s[0] + 2 * u * t * c[0] + t * t * e[0], u * u * s[1] + 2 * u * t * c[1] + t * t * e[1]]);
    }
  }
  return out;
}

/** Grows (or shrinks) a polygon about its middle, for frames round windows. */
export function grown(pts: P2[], by: number): P2[] {
  const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length;
  const cy = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  return pts.map(([x, y]) => {
    const l = Math.hypot(x - cx, y - cy) || 1;
    return [x + ((x - cx) / l) * by, y + ((y - cy) / l) * by];
  });
}
