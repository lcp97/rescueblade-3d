import * as THREE from 'three';

/**
 * Painted skins for the helicopter's fuselage, engine cowling and tail fin.
 *
 * Their shapes come from Blender (scripts/make-copter.py), with an outline of
 * each: rows of points round its sections. The texture is unrolled: across is
 * x, down is the way round the section, from the belly up the port side, over
 * the roof and down the starboard side. The painter works in the side view
 * (x, y), so stripes, lettering and drawings are made as on a blueprint and
 * land crisp on the curved surface.
 */

/** Something to paint on, seen from the side: nose at x1, tail at x0. */
export abstract class Body {
  abstract readonly x0: number;
  abstract readonly x1: number;
  /** Its length as the sheet sees it, along the surface. */
  abstract readonly length: number;
  /** Share of the sheet at x, 0 at the tail .. 1 at the nose. */
  abstract u(x: number): number;
  /** Length in px from the roof's middle line down one side to the belly's. */
  abstract girth(x: number): number;
  /** Way round (0 roof .. 1 belly) of the point at height y on the side at x. */
  abstract way(x: number, y: number): number;
}

/** The outline of a shape as it comes from Blender, from the nose to the tail. */
export interface Outline {
  x: number[];
  /** Share of the sheet, 0 at the nose. */
  u: number[];
  /** For each x: y and z of points from the roof to the belly, evenly spaced, in hundredths. */
  rows: number[][];
}

/** A shape with round sections. */
export class Shell extends Body {
  readonly x0: number;
  readonly x1: number;
  readonly length: number;
  private readonly girths: number[];
  private readonly steps: number;

  constructor(private readonly o: Outline) {
    super();
    this.x1 = o.x[0];
    this.x0 = o.x[o.x.length - 1];
    this.steps = o.rows[0].length / 2 - 1;
    this.girths = o.rows.map((r) => {
      let l = 0;
      for (let i = 2; i < r.length; i += 2) l += Math.hypot(r[i] - r[i - 2], r[i + 1] - r[i - 1]) / 100;
      return l;
    });
    // On the straight part behind the cabin the sheet runs evenly with x.
    this.length = Math.abs(this.x0 / 2 - this.x0) / Math.abs(this.u(this.x0 / 2) - this.u(this.x0));
  }

  /** The row before x, and how far x is on the way to the next. */
  private row(x: number): [number, number] {
    const { x: xs } = this.o;
    let a = 0;
    let b = xs.length - 1;
    while (b - a > 1) {
      const m = (a + b) >> 1;
      if (xs[m] >= x) a = m;
      else b = m;
    }
    return [a, Math.min(1, Math.max(0, (xs[a] - x) / (xs[a] - xs[b])))];
  }

  u(x: number): number {
    const [i, t] = this.row(x);
    return 1 - (this.o.u[i] + (this.o.u[i + 1] - this.o.u[i]) * t);
  }

  girth(x: number): number {
    const [i, t] = this.row(x);
    return this.girths[i] + (this.girths[i + 1] - this.girths[i]) * t;
  }

  /** Surface point at x and way round s: 0 the middle of the roof, +1 the belly down the starboard side (+z), -1 down the port side. */
  point(x: number, s: number, out = new THREE.Vector3()): THREE.Vector3 {
    x = Math.min(this.x1, Math.max(this.x0, x));
    const [i, t] = this.row(x);
    // Past the belly it goes on up the other side.
    if (Math.abs(s) > 1) s -= 2 * Math.sign(s);
    const w = Math.abs(s) * this.steps;
    const j = Math.min(this.steps - 1, Math.floor(w));
    const f = w - j;
    const at = (k: number) => {
      const a = this.o.rows[i];
      const b = this.o.rows[i + 1];
      const p = a[j * 2 + k] + (a[j * 2 + 2 + k] - a[j * 2 + k]) * f;
      const q = b[j * 2 + k] + (b[j * 2 + 2 + k] - b[j * 2 + k]) * f;
      return (p + (q - p) * t) / 100;
    };
    return out.set(x, at(0), at(1) * (s < 0 ? -1 : 1));
  }

  /** Outward normal at (x, s), by differences. */
  normal(x: number, s: number): THREE.Vector3 {
    const u = this.point(x + 0.5, s).sub(this.point(x - 0.5, s));
    const v = this.point(x, s + 0.03).sub(this.point(x, s - 0.03));
    const n = v.cross(u);
    return n.lengthSq() > 1e-12 ? n.normalize() : new THREE.Vector3(1, 0, 0);
  }

  way(x: number, y: number): number {
    const [i, t] = this.row(x);
    const a = this.o.rows[i];
    const b = this.o.rows[i + 1];
    const at = (j: number) => (a[j * 2] + (b[j * 2] - a[j * 2]) * t) / 100;
    let lo = 0;
    let hi = this.steps;
    if (y >= at(0)) return 0;
    if (y <= at(hi)) return 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (at(m) >= y) lo = m;
      else hi = m;
    }
    const d = at(lo) - at(hi);
    return (lo + (d > 1e-6 ? (at(lo) - y) / d : 0)) / this.steps;
  }

  /** Point on the side at height y (side +1 starboard, -1 port), pushed out by `lift`. */
  side(x: number, y: number, side: number, lift = 0): THREE.Vector3 {
    const s = this.way(x, y) * side;
    return this.point(x, s).addScaledVector(this.normal(x, s), lift);
  }
}

/** A flat shape: each side of the sheet is its side view. */
export class Flat extends Body {
  readonly length: number;

  constructor(readonly x0: number, readonly x1: number, readonly y0: number, readonly y1: number) {
    super();
    this.length = x1 - x0;
  }

  u(x: number): number {
    return (x - this.x0) / this.length;
  }

  girth(): number {
    return this.y1 - this.y0;
  }

  way(_x: number, y: number): number {
    return (this.y1 - y) / (this.y1 - this.y0);
  }
}

/** Where a body lives in the sheet, in shares of its size. */
export class Rect {
  constructor(readonly x: number, readonly y: number, readonly w: number, readonly h: number) {}

  /** Texture coordinates of (x, s) of a body. */
  uv(x: number, s: number, body: Body): [number, number] {
    return this.at(body.u(x), s);
  }

  /** The same from the share of the length, 0 at the tail. */
  at(u: number, s: number): [number, number] {
    return [this.x + this.w * u, 1 - (this.y + this.h * (0.5 + s / 2))];
  }
}

export interface Fill {
  color?: string;
  /** Gloss of the paint, 0..1. */
  gloss?: number;
  /** How much the paint shines by itself, 0..1 (paint over it without one and it stays). */
  glow?: number;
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
    const make = (share: number) => {
      const cv = document.createElement('canvas');
      cv.width = width * share;
      cv.height = height * share;
      const ctx = cv.getContext('2d')!;
      ctx.scale(share, share);
      return ctx;
    };
    this.c = make(1);
    // Gloss needs no fine detail.
    this.g = make(0.5);
    this.map = new THREE.CanvasTexture(this.c.canvas);
    this.map.colorSpace = THREE.SRGBColorSpace;
    this.map.anisotropy = 8;
    this.gloss = new THREE.CanvasTexture(this.g.canvas);
    this.gloss.anisotropy = 4;
  }

  /** Draws on the colour and the gloss, and only within `r`. */
  private style(r: Rect, f: Fill, scale: number, draw: (ctx: CanvasRenderingContext2D) => void): void {
    for (const [ctx, col] of [
      [this.c, f.color],
      [this.g, f.gloss === undefined && f.glow === undefined ? undefined : `rgb(${Math.round((f.gloss ?? 0) * 255)},${Math.round((f.glow ?? 0) * 255)},0)`],
    ] as const) {
      if (!col) continue;
      ctx.save();
      ctx.beginPath();
      ctx.rect(r.x * this.width, r.y * this.height, r.w * this.width, r.h * this.height);
      ctx.clip();
      ctx.globalAlpha = f.alpha ?? 1;
      ctx.fillStyle = ctx.strokeStyle = col;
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
    this.style(r, f, 1, (ctx) => {
      ctx.beginPath();
      ctx.rect(r.x * this.width, r.y * this.height, r.w * this.width, r.h * this.height);
    });
  }

  /** Pixels per px of the body, along x. */
  scale(body: Body, r: Rect): number {
    return (r.w * this.width) / body.length;
  }

  private path(ctx: CanvasRenderingContext2D, body: Body, r: Rect, pts: P2[], way: (x: number, y: number) => number, closed: boolean): void {
    ctx.beginPath();
    const n = closed ? pts.length : pts.length - 1;
    for (let i = 0; i < n; i++) {
      const [ax, ay] = pts[i];
      const [bx, by] = pts[(i + 1) % pts.length];
      // Close steps near the tip of the nose, where the way round changes fast.
      const tip = Math.max(ax, bx) > body.x1 - 2.5 && ax !== bx;
      const k = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / (tip ? 0.02 : 0.8)));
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

  /** Runs the lower edge of a part on past it, so that its neighbour on the sheet does not shine through. */
  bleed(r: Rect): void {
    for (const ctx of [this.c, this.g]) {
      const { width, height } = ctx.canvas;
      const y = (r.y + r.h) * height;
      ctx.drawImage(ctx.canvas, r.x * width, y - 2, r.w * width, 1, r.x * width, y - 1, r.w * width, 5);
    }
  }

  /** A shape drawn in side view (x, y), on both sides unless `sides` says otherwise. */
  side(body: Body, r: Rect, pts: P2[], f: Fill, closed = true): void {
    for (const s of f.sides ?? [1, -1]) {
      this.style(r, f, this.scale(body, r), (ctx) => this.path(ctx, body, r, pts, (x, y) => {
        // Under the belly it runs over the edge, so that no line of what lies below is left there.
        const w = body.way(x, y);
        return (w > 0.999 ? 1.01 : w) * s;
      }, closed));
    }
  }

  /** How many aircraft wear it. */
  users = 0;

  /** Frees the textures. */
  dispose(): void {
    this.map.dispose();
    this.gloss.dispose();
  }

  /** A shape drawn unrolled, in (x, way round): for the windscreen and the roof. */
  round(body: Body, r: Rect, pts: P2[], f: Fill, closed = true): void {
    for (const s of f.sides ?? [1, -1]) {
      this.style(r, f, this.scale(body, r), (ctx) => this.path(ctx, body, r, pts, (_x, w) => w * s, closed));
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
    // Local scale along the body.
    const kx = (body.u(x + 0.5) - body.u(x - 0.5)) * r.w * this.width;
    for (const s of f.sides ?? [1, -1]) {
      const [u, v] = r.uv(x, body.way(x, y) * s, body);
      // Local scale down the side: pixels per px of height.
      const [, v1] = r.uv(x, body.way(x, y - 1) * s, body);
      const ky = Math.abs(v1 - v) * this.height;
      this.style(r, f, 1, (ctx) => {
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
