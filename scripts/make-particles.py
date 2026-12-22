"""Paints the sprites of the particle effects (smoke, flames, spray, sparks...).

Usage: python3 scripts/make-particles.py [--sheet preview.png]
Needs numpy and Pillow. Writes public/textures/particles.webp. Everything is
seeded: the same script gives the same file.

Sixteen sprites, four by four, in the order of SPRITES below (and of SPRITE in
src/render/particles.ts). As in make-textures.py, the image is four grey tiles
laid out two by two:
  density   how thick the sprite is; the game eats into it as a particle ages
  heat      where a flame is hottest, or how deep inside the puff we are
  normal x, normal y   which way the surface faces (mid grey = the viewer)
"""
import argparse
from pathlib import Path

import numpy as np
from PIL import Image

OUT = Path(__file__).resolve().parent.parent / 'public' / 'textures' / 'particles.webp'
N = 256
X, Y = np.meshgrid((np.arange(N) + 0.5) / N * 2 - 1, 1 - (np.arange(N) + 0.5) / N * 2)
R = np.hypot(X, Y)
A = np.arctan2(Y, X)


def ease(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def noise(f, seed, x=X, y=Y, fy=None):
    """Smooth noise, about -1..1, with f cells across the sprite."""
    g = np.random.default_rng(seed).uniform(0, 2 * np.pi, (64, 64))
    px, py = (x + 1) * f / 2 + 7, (y + 1) * (fy or f) / 2 + 7
    i, j = np.floor(px).astype(int), np.floor(py).astype(int)
    a, b = px - i, py - j
    s, t = a * a * a * (a * (a * 6 - 15) + 10), b * b * b * (b * (b * 6 - 15) + 10)

    def corner(di, dj):
        ang = g[(j + dj) % 64, (i + di) % 64]
        return np.cos(ang) * (a - di) + np.sin(ang) * (b - dj)
    return ((corner(0, 0) * (1 - s) + corner(1, 0) * s) * (1 - t) + (corner(0, 1) * (1 - s) + corner(1, 1) * s) * t) * 1.5


def fbm(f, octaves, seed, x=X, y=Y, fy=None):
    out, amp, total = 0, 1.0, 0
    for k in range(octaves):
        out = out + amp * noise(f * 2 ** k, seed + k * 13, x, y, fy and fy * 2 ** k)
        total += amp
        amp *= 0.5
    return out / total


def blur(a, sigma):
    r = int(sigma * 3) + 1
    k = np.exp(-0.5 * (np.arange(-r, r + 1) / sigma) ** 2)
    k /= k.sum()
    for axis in (0, 1):
        a = np.apply_along_axis(lambda m: np.convolve(np.pad(m, r, mode='edge'), k, mode='valid'), axis, a)
    return a


# --- Sprites. Each returns density, heat and height (all about 0..1). ---------

def puff(seed):
    """A billow of smoke: a heap of round lobes with smaller ones budding from them."""
    r = np.random.default_rng(seed)
    wx, wy = X + fbm(5, 3, seed + 1) * 0.06, Y + fbm(5, 3, seed + 2) * 0.06
    height = np.zeros((N, N))
    lobes = [(0.0, 0.0, 0.5)]
    for _ in range(5):
        a, d = r.uniform(0, 2 * np.pi), r.uniform(0.1, 0.34)
        lobes.append((np.cos(a) * d, np.sin(a) * d, r.uniform(0.26, 0.4)))
    for k in range(8):
        a = (k + r.uniform(-0.3, 0.3)) / 8 * 2 * np.pi
        d = r.uniform(0.36, 0.48)
        lobes.append((np.cos(a) * d, np.sin(a) * d, r.uniform(0.25, 0.38)))
    for x, y, s in list(lobes):
        for _ in range(5):
            a, d = r.uniform(0, 2 * np.pi), s * r.uniform(0.5, 0.95)
            lobes.append((x + np.cos(a) * d, y + np.sin(a) * d, s * r.uniform(0.28, 0.5)))
    for x, y, s in lobes:
        # Keep every lobe clear of the edge of the sprite.
        far = np.hypot(x, y) + s
        if far > 0.86:
            x, y, s = (v * 0.86 / far for v in (x, y, s))
        base = 0.5 * np.sqrt(max(0, 1 - (x * x + y * y) / 0.75))
        dome = 1 - ((wx - x) ** 2 + (wy - y) ** 2) / (s * s)
        height = np.maximum(height, np.where(dome > 0, base + s * 0.9 * np.sqrt(np.clip(dome, 0, 1)), 0) * ease(0, 0.12, dome))
    height = blur(height, 2.2)
    body = blur((height > 0.05).astype(float), 9)
    grain = 0.5 + 0.5 * fbm(6, 4, seed + 3)
    # Thick in the middle, thin and lumpy at the rim: ageing puffs break up from the outside in.
    density = ease(0.04, 0.35, height) * np.clip(0.18 + 0.6 * body ** 2 * (1 - 0.6 * R ** 2) + 0.95 * (grain - 0.5) + 0.15 * height, 0.05, 1)
    return density * ease(0.95, 0.84, R), height / height.max(), height


def lick(seed):
    """A tongue of flame: a round belly, drawn up into a few curling tips."""
    r = np.random.default_rng(seed)
    t = (Y + 0.86) / 1.72
    sway = np.sin(t * r.uniform(3.4, 4.8) + r.uniform(0, 6)) * 0.13 * t + fbm(3, 3, seed + 1) * 0.2 * ease(0.1, 0.9, t)
    x = X - sway
    width = 0.52 * np.sin(np.clip(t * 4.2, 0, np.pi / 2)) ** 0.55 * np.clip(1 - t, 0, 1) ** 0.72
    core = 1 - np.abs(x) / np.maximum(width, 1e-3)
    # Side tongues splitting off towards the top.
    for side in (-1, 1):
        t0, h = r.uniform(0.08, 0.2), r.uniform(0.5, 0.72)
        u = np.clip((t - t0) / h, 0, 1)
        cx = side * (0.2 + 0.24 * np.sin(u * 2.2)) + fbm(4, 2, seed + 5 + side) * 0.08
        w = 0.2 * np.sin(np.clip(u * np.pi, 0, np.pi)) ** 0.7 * (1 - u * 0.7)
        core = np.maximum(core, np.where((t > t0) & (u < 1), 0.8 * (1 - np.abs(X - cx) / np.maximum(w, 1e-3)), 0))
    core = np.where((t > 0) & (t < 1), np.clip(core, 0, 1), 0)
    streak = 0.5 + 0.5 * fbm(5, 4, seed + 9, X - sway * 0.6, Y, 2.5)
    density = ease(0, 0.42, core) * np.clip(0.95 - 0.5 * t + 0.55 * (streak - 0.5), 0.05, 1)
    heat = np.clip(ease(0.05, 0.95, core) * (1.12 - 0.95 * t) + 0.3 * (streak - 0.5), 0, 1) * ease(0, 0.05, core)
    return blur(density, 1.2), blur(heat, 1.5), core


def glow():
    d = np.clip(1 - R / 0.98, 0, 1)
    return d ** 2.4, d, d


def blast():
    """The star of a flash: a hot ball with uneven spikes."""
    r = np.random.default_rng(5)
    n = 15
    spikes = np.zeros((N, N))
    for k in range(n):
        a = (k + r.uniform(-0.35, 0.35)) / n * 2 * np.pi
        long, wide = r.uniform(0.55, 0.92), r.uniform(0.045, 0.1)
        along, across = X * np.cos(a) + Y * np.sin(a), np.abs(-X * np.sin(a) + Y * np.cos(a))
        w = wide * np.clip(1 - along / long, 0, 1)
        spikes = np.maximum(spikes, np.where(along > 0, np.clip(1 - across / np.maximum(w, 1e-3), 0, 1) * ease(1, 0.55, along / long), 0))
    ball = np.clip(1 - R / 0.55, 0, 1) ** 0.6
    d = np.clip(np.maximum(spikes, ball) * ease(0.97, 0.85, R), 0, 1)
    return blur(d, 1), np.clip(ball + spikes * 0.5, 0, 1), ball


def spatter():
    """Water flung upwards: a torn tongue that frays into fine drops at the top."""
    r = np.random.default_rng(11)
    h = np.zeros((N, N))
    fx, fy = X, Y + 1.15
    for _ in range(210):
        d = 0.45 + 1.5 * r.uniform(0, 1) ** 0.8
        a = np.pi / 2 + r.normal(0, 0.24)
        s = (0.045 * (1 - d / 2.2) + 0.01) * r.uniform(0.5, 1.4)
        x, y = np.cos(a) * d, np.sin(a) * d
        b = a + r.normal(0, 0.12)
        # Drops are drawn out along their flight.
        u, v = (fx - x) * np.cos(b) + (fy - y) * np.sin(b), -(fx - x) * np.sin(b) + (fy - y) * np.cos(b)
        dome = 1 - (u / (s * r.uniform(1.3, 3.2))) ** 2 - (v / s) ** 2
        h = np.maximum(h, np.sqrt(np.clip(dome, 0, 1)) * r.uniform(0.6, 1))
    # The tongue itself, thinning upwards, full of holes and strands.
    q, a = np.hypot(fx, fy), (np.arctan2(fy, fx) - np.pi / 2 + fbm(3, 3, 21) * 0.16) / 0.42
    strands = 0.5 + 0.5 * fbm(9, 3, 17, a * 0.8, q * 0.5, 4)
    sheet = np.clip(1 - np.abs(a), 0, 1) ** 0.6 * ease(0.22, 0.5, q) * ease(1.75, 0.6, q + (0.5 - strands) * 0.9) * np.clip(0.25 + strands, 0, 1)
    edge = ease(0.98, 0.86, np.maximum(np.abs(X), np.abs(Y)))
    d = np.clip(np.maximum(h * 0.9, sheet * 0.85), 0, 1) * edge
    return blur(d, 0.7), np.clip(h * 0.6 + sheet * 0.5, 0, 1), blur(h * 0.05 + sheet * 0.25, 2)


def drop():
    d = 1 - R / 0.8
    h = np.sqrt(np.clip(1 - (R / 0.8) ** 2, 0, 1))
    glint = np.exp(-((X + 0.26) ** 2 + (Y - 0.3) ** 2) / 0.02)
    return ease(0, 0.18, d) * np.clip(0.55 + 0.45 * R + glint, 0, 1), np.clip(glint, 0, 1), h * 0.8


def streak():
    """A spark or a streak of rain, along the vertical: bright head at the top, fading tail."""
    t = (Y + 0.94) / 1.88
    w = 0.32 * np.clip(t, 0, 1) ** 0.8 * np.sqrt(np.clip((1 - t) * 6, 0, 1))
    d = np.where((t > 0) & (t < 1), np.clip(1 - np.abs(X) / np.maximum(w, 1e-3), 0, 1), 0) * np.clip(t * 1.1, 0, 1)
    return blur(ease(0, 0.8, d) * np.clip(t * 1.15, 0, 1), 1.2), d * t, d


def ring():
    """A ripple: a crest with broken foam behind it."""
    q = R + fbm(6, 3, 21) * 0.025
    crest = np.exp(-((q - 0.84) / 0.035) ** 2)
    foam = ease(0.42, 0.8, q) * ease(0.9, 0.82, q) * ease(0.32, 0.0, np.abs(fbm(11, 3, 23))) * 0.6
    d = np.clip(crest + foam, 0, 1) * ease(0.98, 0.92, R)
    return d, crest, crest


def foam():
    """A patch of lace on the water."""
    lace = ease(0.26, 0.0, np.abs(fbm(8, 3, 31))) * 0.8 + ease(0.2, 0.0, np.abs(fbm(13, 2, 37))) * 0.45
    d = np.clip(lace, 0, 1) * ease(0.92, 0.3, R + fbm(3, 3, 33) * 0.2)
    return d * ease(0.97, 0.88, R), d, blur(d, 2) * 0.5


def wisp(seed):
    """Dust and mist: a thin, torn veil."""
    q = np.hypot(X * 1.02, Y * 1.18) + fbm(3, 3, seed) * 0.28
    body = ease(0.86, 0.05, q)
    comb = 0.5 + 0.5 * fbm(3, 5, seed + 5, X + fbm(3, 2, seed + 7) * 0.25, Y, 5)
    d = body * np.clip(0.25 + comb * 1.05, 0, 1) * 0.85
    return blur(d * ease(0.96, 0.8, R), 1.5), body, blur(comb * body, 4) * 0.8


def leaf():
    u = (Y + 0.8) / 1.6
    w = 0.36 * np.sin(np.clip(u, 0, 1) * np.pi) ** 0.8 * (1.15 - 0.4 * u)
    d = np.where((u > 0) & (u < 1), ease(0, 0.12, 1 - np.abs(X) / np.maximum(w, 1e-3)), 0)
    vein = np.exp(-(X / 0.025) ** 2) + 0.5 * np.exp(-((np.abs(X) * 1.1 - (u * 5 % 1) * 0.22) / 0.02) ** 2) * (np.abs(X) < 0.24)
    return blur(d, 0.8), np.clip(vein, 0, 1) * d, np.abs(X) * d


def feather():
    u = (Y + 0.88) / 1.76
    bend = 0.12 * np.sin(u * 2.4)
    x = X - bend + 0.06
    w = 0.26 * np.clip(np.sin(np.clip((u - 0.16) / 0.84, 0, 1) ** 0.8 * np.pi), 0, 1) ** 0.6
    barbs = 0.8 + 0.2 * np.sin((np.abs(x) * 0.9 - u) * 90)
    notch = np.where(np.sin(u * 23 + np.sign(x) * 1.3) > 0.96, 0.4, 1)
    vane = np.where((u > 0) & (u < 1), ease(0, 0.12, 1 - np.abs(x) / np.maximum(w, 1e-3)), 0) * barbs * notch
    quill = np.exp(-(x / 0.018) ** 2) * ease(0, 0.04, u) * ease(0.96, 0.85, u)
    return blur(np.clip(np.maximum(vane, quill), 0, 1), 0.7), quill, np.clip(0.3 - np.abs(x), 0, 1) * vane


SPRITES = [
    lambda: puff(101), lambda: puff(202), lambda: puff(303), lambda: lick(41),
    lambda: lick(52), lambda: lick(63), glow, blast,
    spatter, drop, streak, ring,
    foam, lambda: wisp(71), leaf, feather,
]


def tile(make):
    density, heat, height = make()
    dy, dx = np.gradient(blur(height, 1.5) * N / 2)
    k = np.sqrt(1 + (dx * dx + dy * dy) * 0.55)
    nx, ny = -dx * 0.74 / k, dy * 0.74 / k
    return [np.clip(v, 0, 1) for v in (density, heat, 0.5 + 0.5 * nx, 0.5 + 0.5 * ny)]


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument('--sheet', help='also write a contact sheet of the lit sprites on grey')
    args = ap.parse_args()
    tiles = [tile(m) for m in SPRITES]
    sheets = [np.block([[tiles[r * 4 + c][k] for c in range(4)] for r in range(4)]) for k in range(4)]
    im = np.block([[sheets[0], sheets[1]], [sheets[2], sheets[3]]])
    Image.fromarray(np.round(im * 255).astype(np.uint8)).convert('RGB').save(OUT, quality=82, method=6)
    print(f'{OUT.name} {OUT.stat().st_size / 1024:.0f} KB')
    if args.sheet:
        d, h, nx, ny = sheets
        nx, ny = nx * 2 - 1, ny * 2 - 1
        light = np.clip(0.5 + 0.5 * (nx * -0.5 + ny * 0.7 + np.sqrt(np.clip(1 - nx * nx - ny * ny, 0, 1)) * 0.5), 0, 1)
        look = d * light + (1 - d) * 0.3
        eaten = ease(0.45, 0.7, d)
        Image.fromarray((np.clip(np.block([[look, h], [eaten, light]]), 0, 1) * 255).astype(np.uint8)).save(args.sheet)


if __name__ == '__main__':
    main()
