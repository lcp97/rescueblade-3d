"""Paints the tiling surface textures of the game (grass, sand, rock, planks, brick...).

Usage: python3 scripts/make-textures.py [--sheet preview.png] [name ...]
Needs numpy and Pillow. Writes public/textures/<name>.webp for the names given,
or for all of them. Everything is seeded: the same script gives the same files.

A texture holds four grey tiles of SIZE px, laid out two by two:
  tone     what the model's colour is multiplied by (mid grey = unchanged)
  mask     where the surface's second colour shows (mortar, moss, rust, pebbles)
  normal x, normal y   the relief, as slopes (mid grey = flat)
The colours themselves stay in the game code (src/render/surfaces.ts), so one
texture serves red bricks and white ones. Row 0 of a tile is its top.
"""
import argparse
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parent.parent / 'public' / 'textures'
SIZE = 512
N = SIZE
V, U = np.meshgrid((np.arange(N) + 0.5) / N, (np.arange(N) + 0.5) / N, indexing='ij')
TAU = 2 * np.pi


# --- Tools. Everything wraps round, so the tiles have no seams. ---------------

def ease(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def noise(fx, fy, seed, u=U, v=V):
    """Smooth noise, -1..1, with fx by fy cells across the tile."""
    g = np.random.default_rng(seed).uniform(0, TAU, (fy, fx))
    x, y = u * fx, v * fy
    i, j = np.floor(x).astype(int), np.floor(y).astype(int)
    a, b = x - i, y - j
    s, t = a * a * a * (a * (a * 6 - 15) + 10), b * b * b * (b * (b * 6 - 15) + 10)

    def corner(di, dj):
        ang = g[(j + dj) % fy, (i + di) % fx]
        return np.cos(ang) * (a - di) + np.sin(ang) * (b - dj)
    top = corner(0, 0) * (1 - s) + corner(1, 0) * s
    low = corner(0, 1) * (1 - s) + corner(1, 1) * s
    return (top * (1 - t) + low * t) * 1.5


def fbm(fx, fy, octaves, seed, u=U, v=V, gain=0.5):
    out, amp, total = 0, 1.0, 0
    for k in range(octaves):
        out = out + amp * noise(fx << k, fy << k, seed + k * 17, u, v)
        total += amp
        amp *= gain
    return out / total


def cells(fx, fy, seed, u=U, v=V, jitter=0.9):
    """Worley cells: distance to the nearest point, the gap to the second, and a random number per cell."""
    r = np.random.default_rng(seed)
    px, py = r.uniform(0.5 - jitter / 2, 0.5 + jitter / 2, (2, fy, fx))
    ids = r.uniform(0, 1, (fy, fx))
    x, y = u * fx, v * fy
    i, j = np.floor(x).astype(int), np.floor(y).astype(int)
    f1 = np.full(x.shape, 9.0)
    f2 = np.full(x.shape, 9.0)
    cid = np.zeros(x.shape)
    for dj in range(-2, 3):
        for di in range(-2, 3):
            a, b = (i + di) % fx, (j + dj) % fy
            d = np.hypot(i + di + px[b, a] - x, j + dj + py[b, a] - y)
            near = d < f1
            f2 = np.where(near, f1, np.minimum(f2, d))
            cid = np.where(near, ids[b, a], cid)
            f1 = np.where(near, d, f1)
    return f1, f2 - f1, cid


KX, KY = np.meshgrid(np.fft.rfftfreq(N), np.fft.fftfreq(N))


def blur(a, sigma, sy=None):
    sy = sigma if sy is None else sy
    return np.fft.irfft2(np.fft.rfft2(a) * np.exp(-2 * np.pi ** 2 * ((KX * sigma) ** 2 + (KY * sy) ** 2)), a.shape)


def unit(a):
    """Zero mean, and most values within -1..1."""
    a = a - a.mean()
    return a / (2 * a.std() + 1e-9)


def bands(a, n, soft=0.35):
    """Brings smooth shades (0..1) together into `n` soft steps, as if laid on with a brush."""
    x = a * n
    f = np.floor(x)
    return (f + ease(0.5 - soft, 0.5 + soft, x - f)) / n


def strokes(count, seed, draw, scale=2):
    """
    Draws `count` shapes one over the other on a bigger canvas and shrinks it.
    draw(rng, k) gives (polygon points in 0..1, shade 0..1, x, y); shapes that
    cross an edge are drawn on the other side too.
    """
    r = np.random.default_rng(seed)
    big = N * scale
    im = Image.new('L', (big, big), 0)
    order = Image.new('L', (big, big), 0)
    d, o = ImageDraw.Draw(im), ImageDraw.Draw(order)
    for k in range(count):
        for pts, shade in draw(r, k / count):
            p = np.asarray(pts)
            lo, hi = p.min(0), p.max(0)
            for dx in ([0] + ([1] if lo[0] < 0 else []) + ([-1] if hi[0] > 1 else [])):
                for dy in ([0] + ([1] if lo[1] < 0 else []) + ([-1] if hi[1] > 1 else [])):
                    q = [((x + dx) * big, (y + dy) * big) for x, y in p]
                    d.polygon(q, fill=int(np.clip(shade, 0, 1) * 254) + 1)
                    o.polygon(q, fill=int(20 + 235 * k / count))
    small = [np.asarray(i.resize((N, N), Image.BOX), dtype=float) / 255 for i in (im, order)]
    return small[0], small[1]


# --- Surfaces. Each returns tone (about -1..1), height in px of relief, mask 0..1. ---

def grass():
    lean = fbm(3, 3, 2, 1)
    clump = fbm(5, 5, 3, 2)

    def blade(r, t):
        x, y = r.uniform(0, 1, 2)
        i, j = int(y * N), int(x * N)
        a = -np.pi / 2 + lean[i, j] * 1.6 + r.normal(0, 0.5)
        l = r.uniform(0.035, 0.075)
        w = r.uniform(0.0035, 0.007)
        bend = r.normal(0, 0.35)
        d, m = np.array([np.cos(a), np.sin(a)]), np.array([np.cos(a + bend), np.sin(a + bend)])
        s = np.array([-d[1], d[0]]) * w
        p = np.array([x, y])
        q = p + d * l * 0.55
        shade = 0.2 + 0.5 * t + 0.22 * clump[i, j] + r.normal(0, 0.11)
        yield [p - s, q - s * 0.9, q + m * l * 0.5, q + s * 0.9, p + s], shade
        # A lit side along each blade.
        yield [p, q, q + m * l * 0.5, q + s * 0.9, p + s], shade + 0.1
    ink, order = strokes(4200, 3, blade)
    # Daisies and clover between the blades.
    f, _, cid = cells(11, 11, 5)
    spots = ease(0.13, 0.08, f) * (cid > 0.86)
    tone = unit(blur(ink, 0.6)) * 0.85 + unit(clump) * 0.35 + spots * 0.4
    return tone, blur(order, 1.0) * 5 + spots, np.clip(ease(0.62, 0.95, ink) * 0.55 + spots, 0, 1)


def sand():
    wx = fbm(3, 3, 3, 11) * 0.09
    wave = np.sin((V * 9 + U * 2 + wx * 9) * TAU + noise(5, 5, 12) * 0.9)
    crest = np.sign(wave) * np.abs(wave) ** 0.8
    fade = ease(-0.35, 0.5, fbm(3, 3, 2, 13))
    grain = np.random.default_rng(14).normal(0, 1, (N, N))
    grain = unit(blur(grain, 0.9))
    f, _, cid = cells(26, 26, 15)
    r = 0.08 + 0.12 * (cid * 7 % 1)
    pebble = ease(r, r - 0.07, f) * (cid > 0.94)
    tone = crest * 0.42 * fade + grain * 0.2 + fbm(4, 4, 3, 16) * 0.4 + pebble * (np.where(cid > 0.97, 0.6, -0.8))
    height = crest * 1.5 * fade + grain * 0.22 + pebble * 2 + fbm(4, 4, 3, 17) * 2.5
    return tone, height, pebble * 0.9


def rock():
    # Broken ledges: big leaning blocks, split into smaller chips that thin out towards the smooth parts.
    wu = U + fbm(2, 2, 5, 21) * 0.17 + fbm(9, 9, 3, 29) * 0.02
    wv = V + fbm(2, 2, 5, 22) * 0.17 + fbm(9, 9, 3, 30) * 0.02
    _, gap, cid = cells(3, 5, 23, wu + wv * 1.0, wv, 1.25)
    _, gap2, cid2 = cells(8, 11, 24, wu - wv * 1.0, wv, 1.25)
    broken = ease(-0.25, 0.3, fbm(3, 3, 2, 25))
    crack = ease(0.055, 0.0, gap) * ease(-0.45, 0.1, noise(5, 5, 20))
    fine = ease(0.06, 0.0, gap2) * broken
    # Each chip is a tilted plane, so it catches the light on one side.
    tilt = (np.cos(cid2 * 40) * (wu * 8 % 1) + np.sin(cid2 * 40) * (wv * 11 % 1)) * broken
    ridge = 1 - 2 * np.abs(fbm(5, 7, 5, 26))
    rough = fbm(18, 18, 4, 27)
    slab = cid * 0.55 + cid2 * 0.35 * broken
    height = blur(slab * 8 + tilt * 1.2 + ridge * 4, 1.3) + rough * 1.3 - crack * 4 - fine * 1.6
    tone = bands(ease(-1, 1, unit(slab + 0.35 * ridge + 0.2 * rough)), 5) * 1.5 - 0.75 - crack * 0.9 - fine * 0.4
    tone += ease(0.15, 0.06, gap) * (1 - crack) * 0.25
    lichen = ease(0.2, 0.5, fbm(6, 6, 4, 28) + 0.3 * rough) * (1 - crack)
    return tone, height, lichen


def dirt():
    f, gap, cid = cells(17, 17, 31, U + fbm(8, 8, 2, 32) * 0.02, V + fbm(8, 8, 2, 33) * 0.02)
    r = 0.16 + 0.26 * (cid * 13 % 1)
    stone = ease(r, r - 0.12, f) * (cid > 0.6)
    lump = fbm(7, 7, 5, 34)
    dome = np.sqrt(np.clip(1 - (f / (r + 1e-6)) ** 2, 0, 1)) * stone
    tone = lump * 0.9 + stone * (0.25 + 0.7 * (cid * 29 % 1)) - ease(0.12, 0.02, np.abs(f - r)) * (cid > 0.6) * 0.45
    return tone, lump * 5 + dome * 5, stone * 0.8


def snow():
    wu = U + fbm(3, 3, 3, 41) * 0.12
    drift = fbm(3, 6, 4, 42, wu, V)
    ridge = 1 - np.abs(fbm(3, 7, 3, 43, wu, V)) * 2
    crust = fbm(24, 24, 3, 44)
    r = np.random.default_rng(45).uniform(0, 1, (N, N))
    spark = blur((r > 0.999).astype(float), 0.6) * 4
    tone = drift * 0.5 + ridge * 0.35 + crust * 0.16 + spark * 0.7
    return tone, drift * 9 + ridge * 4.5 + crust * 0.8, ease(0.05, -0.75, drift + 0.4 * ridge - 0.25)


def basalt():
    wu, wv = U + fbm(5, 5, 3, 51) * 0.05, V + fbm(5, 5, 3, 52) * 0.05
    f1, gap, cid = cells(6, 6, 53, wu, wv)
    _, gap2, _ = cells(15, 15, 54, wu, wv)
    crack = ease(0.09, 0.015, gap)
    fine = ease(0.06, 0.0, gap2) * 0.6
    # Ropy folds, turned a different way on every plate.
    a = cid * TAU * 3
    fold = np.sin((np.cos(a) * wu + np.sin(a) * wv) * 95 + fbm(6, 6, 2, 55) * 5)
    pits = ease(0.17, 0.08, cells(38, 38, 56)[0]) * ease(0, 0.4, noise(6, 6, 57))
    height = cid * 5 + fold * 0.9 + ease(0, 0.4, gap) * 5 - crack * 4 - pits * 1.6 - fine * 1.5
    tone = (cid - 0.5) * 0.9 + fold * 0.22 + fbm(14, 14, 3, 58) * 0.4 - pits * 0.6 - fine * 0.5 + ease(0.1, 0.2, gap) * ease(0.34, 0.2, gap) * 0.35
    return tone, height, crack


def asphalt():
    f, _, cid = cells(64, 64, 61)
    stone = ease(0.42, 0.22, f)
    patch = fbm(3, 3, 3, 62)
    _, gap, _ = cells(2, 2, 63, U + fbm(3, 3, 6, 64) * 0.24, V + fbm(3, 3, 6, 65) * 0.24, 1.2)
    crack = ease(0.014, 0.003, gap) * ease(-0.2, 0.15, noise(3, 3, 66))
    tone = stone * (cid - 0.45) * 0.9 + patch * 0.6 - crack * 1.4
    return tone, stone * cid * 1.6 - crack * 4 + patch, ease(0.15, 0.5, patch) * 0.6


def concrete():
    # Cast in two rows of panels: joints, tie holes, runs of damp from the top edge.
    row = np.floor(V * 2)
    pu, pv = (U * 2 + 0.5 * row) % 1, V * 2 % 1
    edge = np.minimum(np.minimum(pu, 1 - pu), np.minimum(pv, 1 - pv))
    joint = ease(0.02, 0.008, edge)
    hole = np.min([np.hypot(pu - x, pv - y) for x in (0.2, 0.8) for y in (0.22, 0.78)], axis=0)
    tie = ease(0.034, 0.026, hole)
    shade = np.random.default_rng(71).uniform(-0.5, 0.5, (2, 2))[row.astype(int), np.floor((U * 2 + 0.5 * row) % 2).astype(int)]
    pits = ease(0.16, 0.06, cells(34, 34, 72)[0]) * ease(0.05, 0.5, noise(7, 7, 73))
    cloud = fbm(5, 5, 5, 74)
    grain = np.sin((V * 40 + fbm(2, 12, 2, 75) * 0.4) * TAU) * 0.08
    damp = ease(0.1, 0.65, fbm(20, 2, 3, 76)) * ease(1, 0.1, pv)
    tone = shade * 0.5 + cloud * 0.75 + grain - joint * 1.0 - tie * 0.9 - pits * 0.6 + ease(0.05, 0.02, edge) * (1 - joint) * 0.3
    height = cloud * 1.5 - joint * 4 - tie * 5 - pits * 2 + grain * 2
    return tone, height, np.clip(damp * 0.8 + tie * 0.4, 0, 1)


def wood():
    # One plank side: long grain that parts round the knots.
    r = np.random.default_rng(81)
    pull = np.zeros((N, N))
    knot = np.zeros((N, N))
    for x, y, s in [(0.24, 0.3, 1), (0.71, 0.74, 0.8), (0.55, 0.12, 0.55)]:
        dx, dy = (U - x + 0.5) % 1 - 0.5, (V - y + 0.5) % 1 - 0.5
        g = np.exp(-(dx / (0.055 * s)) ** 2 - (dy / (0.13 * s)) ** 2)
        pull += np.sign(dx) * g * 0.05 * s
        knot = np.maximum(knot, np.exp(-(dx / (0.022 * s)) ** 2 - (dy / (0.04 * s)) ** 2))
    u = U + pull + noise(3, 2, 82) * 0.03
    rings = np.sin(u * 9 * TAU + fbm(4, 1, 3, 83, u, V) * 4)
    fibre = unit(blur(r.normal(0, 1, (N, N)), 0.8, 26))
    split = ease(0.42, 0.62, fbm(22, 2, 2, 84, u, V))
    tone = rings * 0.38 + fibre * 0.32 + fbm(3, 1, 2, 85) * 0.4 - split * 0.9 - knot * 1.2
    return tone, rings * 1.5 + fibre * 1.1 - split * 4 - knot * 2, np.clip(split * 0.7 + knot, 0, 1)


def bark():
    u = U + fbm(4, 3, 3, 91) * 0.07
    f, gap, cid = cells(9, 4, 92, u, V + noise(9, 2, 93) * 0.1)
    fissure = ease(0.2, 0.02, gap)
    fibre = unit(blur(np.random.default_rng(94).normal(0, 1, (N, N)), 1.2, 14))
    tone = bands(cid, 4) * 0.9 - 0.45 + fibre * 0.32 - fissure * 1.1
    return tone, ease(0, 0.45, gap) * 8 + fibre * 1.4, ease(0.2, 0.55, fbm(4, 4, 3, 95)) * (1 - fissure) * 0.8


def brick():
    rows, cols = 12, 6
    j = np.floor(V * rows)
    x = U * cols + 0.5 * (j % 2)
    i = np.floor(x) % cols
    rnd = np.random.default_rng(101).uniform(0, 1, (rows, cols, 3))[j.astype(int), i.astype(int)]
    wob = noise(18, 18, 102) * 0.035
    ex = np.minimum(x % 1, 1 - x % 1) * 2 + wob
    ey = np.minimum(V * rows % 1, 1 - V * rows % 1) + wob
    edge = np.minimum(ex, ey)
    face = ease(0.07, 0.15, edge)
    rough = fbm(24, 24, 3, 103)
    tone = ((rnd[..., 0] - 0.5) * 1.3 + rough * 0.45 + ease(0.3, 0.12, edge) * 0.2) * face
    height = face * (4 + rnd[..., 1] * 1.6 + rough * 0.9) + (1 - face) * rough * 0.6
    return tone, height, 1 - face


def plaster():
    # Float marks: short overlapping arcs of the trowel, hairline cracks, damp blooms.
    def dab(r, t):
        x, y = r.uniform(0, 1, 2)
        a, l, w = r.normal(0.5, 0.7), r.uniform(0.07, 0.17), r.uniform(0.02, 0.05)
        c = np.array([np.cos(a), np.sin(a)])
        s = np.array([-c[1], c[0]])
        k = np.linspace(-1, 1, 7)
        up = [np.array([x, y]) + c * l * q + s * w * (1 - q * q) for q in k]
        dn = [np.array([x, y]) + c * l * q - s * w * 0.6 * (1 - q * q) for q in k[::-1]]
        yield up + dn, r.uniform(0.25, 0.75)
    ink, _ = strokes(900, 111, dab, 1)
    ink = blur(ink, 4) + 0.25 * blur(ink, 1.6)
    _, gap, _ = cells(2, 2, 112, U + fbm(3, 3, 6, 113) * 0.22, V + fbm(3, 3, 6, 114) * 0.22, 1.2)
    crack = ease(0.012, 0.003, gap) * ease(0, 0.3, noise(3, 3, 115))
    grit = fbm(48, 48, 2, 116)
    stain = ease(0.12, 0.6, fbm(6, 3, 4, 117))
    tone = unit(ink) * 0.3 + grit * 0.22 + fbm(4, 4, 3, 118) * 0.4 - crack * 1.2
    return tone, unit(ink) * 2.4 + grit * 0.9 - crack * 3, stain * 0.7


def panel():
    # Steel plates in staggered rows: seams, rivets, runs of rust below the seams.
    rows = 3
    j = np.floor(V * rows)
    x = (U * 2 + 0.5 * (j % 2)) % 2
    i = np.floor(x)
    px, py = x % 1, V * rows % 1
    ex, ey = np.minimum(px, 1 - px) / 2, np.minimum(py, 1 - py) / rows
    edge = np.minimum(ex, ey)
    seam = ease(0.006, 0.002, edge)
    along = np.where(ex < ey, V * rows * 9, U * 2 * 12)
    rivet_d = np.hypot((along % 1 - 0.5) / np.where(ex < ey, rows * 9, 24), edge - 0.019)
    rivet = ease(0.0075, 0.005, rivet_d)
    shade = np.random.default_rng(121).uniform(-0.5, 0.5, (rows, 2))[j.astype(int), i.astype(int)]
    cloud = fbm(4, 4, 4, 122)
    runs = ease(0.2, 0.75, fbm(36, 2, 2, 123) + 0.25 * cloud) * ease(0.55, 0.0, py)
    chips = ease(0.5, 0.62, fbm(18, 18, 3, 124) + ease(0.05, 0.0, edge) * 0.25)
    dent = fbm(4, 4, 2, 125)
    tone = shade * 0.45 + cloud * 0.45 - seam * 1.4 + rivet * 0.6 + ease(0.013, 0.006, edge) * (1 - seam) * 0.35
    return tone, dent * 3 - seam * 4 + rivet * 3 - chips * 0.6, np.clip(runs * 0.75 + chips * 0.9 + seam * 0.3, 0, 1)


def metal():
    r = np.random.default_rng(131)
    brushed = unit(blur(r.normal(0, 1, (N, N)), 0.7, 34))
    scr = Image.new('L', (N, N), 0)
    d = ImageDraw.Draw(scr)
    for _ in range(70):
        x, y, a, l = r.uniform(0, N), r.uniform(0, N), r.normal(np.pi / 2, 0.5), r.uniform(20, 90)
        for ox in (-N, 0, N):
            for oy in (-N, 0, N):
                d.line([(x + ox, y + oy), (x + ox + np.cos(a) * l, y + oy + np.sin(a) * l)], fill=int(r.uniform(90, 230)))
    scratch = np.asarray(scr, dtype=float) / 255
    grime = fbm(4, 4, 5, 132)
    return brushed * 0.32 + scratch * 0.7 + grime * 0.6, brushed * 0.5 - scratch * 0.8 + grime * 1.2, ease(0.18, 0.6, grime + 0.1 * brushed) * 0.8


def paint():
    # Enamel: nearly clean, with faint brushwork, fine scratches and a few chips.
    r = np.random.default_rng(141)
    lay = unit(blur(r.normal(0, 1, (N, N)), 1.2, 9))
    cloud = fbm(3, 3, 4, 142)
    n = fbm(14, 14, 4, 143)
    chip = ease(0.46, 0.5, n)
    rim = ease(0.42, 0.46, n) * (1 - chip)
    dust = ease(0.1, 0.7, fbm(12, 3, 3, 144))
    return lay * 0.14 + cloud * 0.55 + rim * 0.35 - chip * 0.45, lay * 0.35 + cloud - chip * 1.8, np.clip(chip + dust * 0.22, 0, 1)


def corrugated():
    a = U * 8 * TAU
    rib = np.cos(a)
    cloud = fbm(4, 3, 4, 151)
    lap = ease(0.012, 0.004, np.abs(V - 0.5))
    runs = ease(0.15, 0.6, fbm(26, 2, 3, 152)) * ease(0.0, 0.5, (V - 0.5) % 1)
    screw = ease(0.011, 0.007, np.hypot((U * 4 % 1 - 0.5) / 4, np.abs(V - 0.5) - 0.03))
    return rib * 0.5 + cloud * 0.45 - lap * 0.9 + screw * 0.7, rib * 4.5 + cloud - lap * 2 + screw * 2, np.clip(runs * 0.8, 0, 1)


def cloth():
    k = 26
    warp = np.sin(U * k * TAU)
    weft = np.sin(V * k * TAU)
    over = np.where((np.floor(U * k * 2) + np.floor(V * k * 2)) % 2 == 0, np.abs(warp), np.abs(weft))
    fold = fbm(3, 2, 3, 161, U + noise(2, 2, 162) * 0.1)
    return blur(over, 0.8) * 0.5 + fold * 0.8, over * 1.4 + fold * 7, ease(0.1, -0.6, fold) * 0.6


def foliage():
    def leaf(r, t):
        x, y = r.uniform(0, 1, 2)
        a = np.pi / 2 + r.normal(0, 0.75)
        l, w = r.uniform(0.07, 0.12), r.uniform(0.026, 0.042)
        c = np.array([np.cos(a), np.sin(a)])
        s = np.array([-c[1], c[0]])
        p = np.array([x, y])
        k = np.linspace(0, 1, 9)
        half = np.sin(np.pi * k ** 0.75) * w
        lf = [p + c * l * q + s * h for q, h in zip(k, half)]
        rt = [p + c * l * q - s * h for q, h in zip(k, half)]
        shade = 0.2 + 0.52 * t + r.normal(0, 0.1)
        yield lf + rt[::-1], shade
        yield lf + [p], shade + 0.12
        yield [p, p + c * l * 0.96, p + c * l * 0.9 + s * 0.002, p + s * 0.003], shade + 0.3
    ink, order = strokes(1300, 171, leaf)
    return unit(blur(ink, 0.6)) * 0.95, blur(order, 1.2) * 6, ease(0.6, 0.95, ink) * 0.7


def ice():
    wu, wv = U + fbm(5, 5, 3, 181) * 0.06, V + fbm(5, 5, 3, 182) * 0.06
    _, gap, cid = cells(4, 4, 183, wu, wv)
    _, gap2, cid2 = cells(9, 9, 184, wu, wv)
    vein = ease(0.05, 0.0, gap) + 0.5 * ease(0.03, 0.0, gap2) * ease(0, 0.4, noise(4, 4, 185))
    haze = fbm(5, 5, 5, 186)
    bubble = ease(0.13, 0.08, cells(30, 30, 187)[0]) * ease(0.15, 0.5, noise(5, 5, 188))
    return (cid2 - 0.5) * 0.45 + haze * 0.6 + vein * 0.7 + bubble * 0.4, blur(cid2 * 4 + cid * 4, 1.5) + haze * 2 - vein * 1.4, np.clip(vein * 0.9 + bubble * 0.6, 0, 1)


def gravel():
    f, gap, cid = cells(24, 24, 191)
    dome = np.sqrt(np.clip(1 - (f / 0.75) ** 2, 0, 1)) * ease(0.0, 0.16, gap)
    return (cid - 0.5) * 1.3 + dome * 0.7 - ease(0.14, 0.0, gap) * 0.8, dome * 6, (cid > 0.82) * ease(0.05, 0.16, gap) * 0.8


def water():
    """Tone: lace of foam. Mask: light rippling on the bottom. Relief: the ripples of the surface."""
    wu, wv = U + fbm(4, 4, 3, 201) * 0.06, V + fbm(4, 4, 3, 202) * 0.06
    f, gap, _ = cells(8, 8, 203, wu, wv)
    _, gap2, _ = cells(17, 17, 204, wu, wv)
    lace = np.clip(ease(0.17, 0.02, gap) + 0.55 * ease(0.16, 0.0, gap2), 0, 1)
    lace *= 0.45 + 0.55 * ease(-0.4, 0.3, fbm(5, 5, 3, 205))
    _, c1, _ = cells(7, 7, 206, U + noise(6, 6, 207) * 0.05, V + noise(6, 6, 208) * 0.05)
    light = np.exp(-c1 * 11) + 0.35 * np.exp(-cells(12, 12, 209)[1] * 13)
    swell = 0
    r = np.random.default_rng(210)
    for _ in range(26):
        kx, ky = r.integers(-9, 10), r.integers(3, 12) * r.choice([-1, 1])
        k = np.hypot(kx, ky)
        swell = swell + np.sin((U * kx + V * ky) * TAU + r.uniform(0, TAU) + fbm(3, 3, 2, 211) * 1.5) / k ** 0.9
    return lace * 2 - 1, unit(swell) * 9, np.clip(light, 0, 1)


def cirrus():
    """High clouds for the sky. Tone: combed wisps. Mask: soft banks of small cloudlets."""
    wv = V + fbm(2, 2, 3, 221) * 0.16
    wu = U + fbm(3, 3, 3, 222) * 0.05
    comb = 1 - np.abs(fbm(3, 14, 5, 223, wu, wv)) * 2.4
    fine = 1 - np.abs(fbm(5, 40, 3, 224, wu, wv)) * 2
    where = ease(0.0, 0.5, fbm(3, 4, 3, 225, wu, wv))
    wisp = np.clip(ease(0.35, 1, comb) * 0.75 + ease(0.3, 1, fine) * 0.35, 0, 1) * where
    puff = ease(0.55, 0.1, cells(13, 13, 226, wu, wv)[0] + fbm(20, 20, 3, 227) * 0.25)
    bank = puff * ease(0.12, 0.5, fbm(3, 3, 3, 228))
    return wisp * 2 - 1, wisp * 3, blur(bank, 1.5).clip(0, 1)


SURFACES = {f.__name__: f for f in (
    grass, sand, rock, dirt, snow, basalt, asphalt, concrete, wood, bark, brick, plaster,
    panel, metal, paint, corrugated, cloth, foliage, ice, gravel, water, cirrus)}


def make(name):
    tone, height, mask = SURFACES[name]()
    # Even brightness: seen from far away a surface has exactly the colour of its model.
    if name not in ('water', 'cirrus'):
        tone = tone - tone.mean()
        tone = tone - (tone.clip(-1.6, 1.6)).mean()
    t = np.clip(0.5 + tone * 0.3125, 0, 1) if name != 'water' else tone * 0.5 + 0.5
    dx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) / 2
    dy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) / 2
    # Slopes from -1.5 to 1.5: x to the right, y up.
    nx, ny = (np.clip(0.5 + s / 3, 0, 1) for s in (-dx, dy))
    return t, np.clip(mask, 0, 1), nx, ny


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument('names', nargs='*', help='surfaces to paint (all of them if none is given)')
    ap.add_argument('--sheet', help='also write a contact sheet of the tones, lit reliefs and masks')
    args = ap.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    shown = []
    for name in args.names or SURFACES:
        t, m, nx, ny = make(name)
        im = np.block([[t, m], [nx, ny]])
        path = OUT / f'{name}.webp'
        Image.fromarray(np.round(im * 255).astype(np.uint8), 'L').convert('RGB').save(path, quality=74, method=6)
        print(f'{name:11s} {path.stat().st_size / 1024:6.0f} KB  tone {t.min():.2f}..{t.max():.2f} mask {m.mean():.2f}')
        lit = np.clip(0.55 + 0.5 * ((nx - 0.5) * -1.2 + (ny - 0.5) * 1.6), 0, 1) * (t * 1.2 + 0.35)
        shown.append(np.hstack([t, lit, m])[::2, ::2])
    if args.sheet:
        while len(shown) % 3:
            shown.append(np.zeros_like(shown[0]))
        rows = [np.hstack(shown[i:i + 3]) for i in range(0, len(shown), 3)]
        Image.fromarray((np.clip(np.vstack(rows), 0, 1) * 255).astype(np.uint8)).save(args.sheet)


if __name__ == '__main__':
    main()
