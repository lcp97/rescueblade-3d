"""What every creature is sculpted with: parts, coats and the shapes that sdf.py does not have.

Axes as in the game: x forward (creatures look along +x), y up, z to their right. Lengths are the
game's pixels, so a creature is sculpted at the size it is drawn. `size` of a creature is a
twentieth of its length: what counts as a small detail on it.
"""
from dataclasses import dataclass, field
from typing import Callable

import numpy as np
from scipy.interpolate import PchipInterpolator

from sdf import V, box, cap, chain, curve, ell, length, ring, rot, smax, smin, step


@dataclass
class Part:
    name: str
    field: Callable
    lo: tuple
    hi: tuple
    cell: float
    """(points, normals, coat) -> colours 0 .. 1."""
    color: Callable
    """Points -> {bone: weight}, or the name of the one bone."""
    weights: object
    tris: int
    gloss: float = 0.0
    glow: float = 0.0
    """Thickness of the outline, in sizes."""
    line: float = 1.0
    """Small relief that only the texture shows: points -> height outwards."""
    relief: Callable = None
    """Drops faces that never show."""
    hidden: Callable = None
    """It moves about (a lid, an eye): keep also what the resting pose hides."""
    loose: bool = False
    """How it is held while it is reduced, and back again: (points -> points, points -> points)."""
    held: tuple = None
    """Mesh it goes into: '' the creature, any other name a piece the game can show or colour by itself."""
    group: str = ''
    """Texture detail."""
    density: float = 1.0


@dataclass
class Creature:
    parts: list
    """Joints: name -> (place, parent)."""
    bones: dict
    size: float
    """Sets of colours; the game picks one."""
    coats: tuple = ('plain',)
    texture: int = 1024
    """Has a texture for its relief too."""
    relief: bool = True


def rgb(h):
    return V((h >> 16) / 255, (h >> 8 & 255) / 255, (h & 255) / 255)


def flat(p, c):
    return np.tile(rgb(c) if isinstance(c, int) else c, (len(p), 1)).astype(np.float32)


def over(col, c, a):
    """Lays colour c over col with strength a (per point)."""
    c = rgb(c) if isinstance(c, int) else c
    a = np.clip(np.broadcast_to(np.asarray(a, np.float32), (len(col),)), 0, 1)
    return col + (c - col) * a[:, None]


def plain(c, top=0.0):
    return lambda p, n, coat: over(flat(p, c), 0xffffff, top * step(0.2, 1, n[:, 1]))


def mirrored(p):
    """Both sides as one: z becomes |z|."""
    return np.stack([p[:, 0], p[:, 1], np.abs(p[:, 2])], -1)


def bump(x, w):
    return np.exp(-(x / w) ** 2)


def noise(p, scale, seed=0):
    """Smooth blotches, about -1 .. 1, `scale` across."""
    q = p / scale
    s = seed * 1.7
    a = np.sin(q[:, 0] * 2.1 + s + 1.3 * np.sin(q[:, 1] * 1.7 + s)) * np.sin(q[:, 2] * 2.3 + 1.1 + 1.2 * np.sin(q[:, 0] * 1.9 - s))
    b = np.sin(q[:, 1] * 2.5 - s + 1.4 * np.sin(q[:, 2] * 1.6 + 2 * s)) * np.sin(q[:, 0] * 1.4 + q[:, 2] * 1.1 + s)
    return 0.62 * (a + b)


def cells(p, scale, seed=0):
    """Distances to the nearest and to the second nearest of points strewn one per cube: scales, cobbles, spots.
    Also a number 0 .. 1 of the cell."""
    q = p / scale
    base = np.floor(q)
    best = np.full(len(p), 9.0, np.float32)
    second = np.full(len(p), 9.0, np.float32)
    who = np.zeros(len(p), np.float32)
    for i in (-1, 0, 1):
        for j in (-1, 0, 1):
            for k in (-1, 0, 1):
                c = base + V(i, j, k)
                h = np.sin(c @ np.array([[127.1, 269.5, 113.5], [311.7, 183.3, 271.9], [74.7, 246.1, 124.6]]) + seed) * 43758.5453
                h = h - np.floor(h)
                d = length(c + 0.15 + 0.7 * h - q).astype(np.float32)
                near = d < best
                second = np.where(near, best, np.minimum(second, d))
                who = np.where(near, h[:, 0], who)
                best = np.where(near, d, best)
    return best, second, who


def loft(p, rows, power=2.0, axis=0):
    """A body along an axis (x). Rows of (x, middle, up, down, half width): how far it reaches above and below its
    middle line and to the sides. `power` over 2 makes the section boxy. It closes at both ends by itself."""
    r = np.array(rows, np.float64)
    if r[0, 0] > r[-1, 0]:
        r = r[::-1]
    x = p[:, axis].astype(np.float64)
    t = np.clip(x, r[0, 0], r[-1, 0])
    mid, up, down, wide = (PchipInterpolator(r[:, 0], r[:, k])(t) for k in range(1, 5))
    y = p[:, 1 if axis != 1 else 0] - mid
    z = p[:, 2]
    h = np.maximum(np.where(y > 0, up, down), 1e-2)
    w = np.maximum(wide, 1e-2)
    a, b = np.abs(y) / h, np.abs(z) / w
    k = (a ** power + b ** power) ** (1 / power)
    # Distance along the ray from the middle, evened out where the section is flat.
    g = np.sqrt((a / h) ** 2 + (b / w) ** 2) / np.maximum(k, 1e-6)
    d = (k - 1) / np.maximum(g, 1 / np.maximum(h, w))
    d = np.where(k < 0.05, -np.minimum(h, w), d)
    slope = PchipInterpolator(r[:, 0], np.minimum(np.maximum(r[:, 2], r[:, 3]), r[:, 4])).derivative()(t)
    d = d / np.sqrt(1 + np.clip(slope, -3, 3) ** 2)
    beyond = np.maximum(r[0, 0] - x, x - r[-1, 0])
    return np.where(beyond > 0, np.sqrt(np.maximum(d, 0) ** 2 + beyond ** 2), np.maximum(d, beyond)).astype(np.float32)


def outline(u, v, pts):
    """Signed distance to a polygon in the plane."""
    P = np.array(pts, np.float32)
    d = np.full(len(u), 1e9, np.float32)
    inside = np.zeros(len(u), bool)
    for (x0, y0), (x1, y1) in zip(P, np.roll(P, -1, 0)):
        ex, ey = x1 - x0, y1 - y0
        wx, wy = u - x0, v - y0
        t = np.clip((wx * ex + wy * ey) / max(ex * ex + ey * ey, 1e-9), 0, 1)
        d = np.minimum(d, (wx - ex * t) ** 2 + (wy - ey * t) ** 2)
        c = (y0 <= v) != (y1 <= v)
        if ey:
            inside ^= c & (u < x0 + ex * (v - y0) / ey)
    d = np.sqrt(d)
    return np.where(inside, -d, d)


def smooth_outline(pts, n=6):
    """A closed smooth curve through the points."""
    P = np.array(pts, np.float32)
    out = []
    m = len(P)
    for i in range(m):
        a, b, c, d = P[i - 1], P[i], P[(i + 1) % m], P[(i + 2) % m]
        for t in np.linspace(0, 1, n, endpoint=False):
            out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return np.array(out, np.float32)


def sheet(u, v, w, pts, thick, sharp=1.0):
    """A fin, leaf or feather: a flat shape in u, v, `thick` in the middle and thinner towards its edge over `sharp`."""
    e = outline(u, v, pts)
    t = thick * np.sqrt(np.clip(-e / sharp, 0.02, 1))
    return smax(np.abs(w) - t, e, thick * 0.5)


def frame(at, fwd, up):
    """A part's own axes: returns points -> (along fwd, along up, across)."""
    f = V(*fwd) / np.linalg.norm(fwd)
    u = V(*up) - f * float(V(*up) @ f)
    u = u / np.linalg.norm(u)
    m = np.stack([f, u, np.cross(f, u)], -1)
    return lambda p: (p - V(*at)) @ m


def blend(x, *keys):
    """Weights along a line of joints: `keys` are (name, where it takes over, how softly)."""
    out, rest = {}, np.ones(len(x), np.float32)
    for (name, _, _), nxt in zip(keys, [*keys[1:], None]):
        if nxt is None:
            out[name] = rest
        else:
            a = step(nxt[1] - nxt[2], nxt[1] + nxt[2], x)
            out[name] = rest * (1 - a)
            rest = rest * a
    return out


def eyeball_color(white, iris, center, r, look=(1, 0, 0), pupil=(0.45, 0.45), iris_r=0.72, slit=False):
    """An eye that looks along `look`: white, iris with rays, pupil and a glint."""
    c = V(*center)
    fr = frame((0, 0, 0), look, (0, 1, 0))

    def f(p, n, coat):
        col = flat(p, white if isinstance(white, int) else white.get(coat, white['']))
        ink = rgb(iris if isinstance(iris, int) else iris.get(coat, iris['']))
        for s in (-1, 1):
            m = p[:, 2] * s > 0
            q = fr((p[m] - c * V(1, 1, s)) * V(1, 1, s)) / r
            y, z = q[:, 1], q[:, 2]
            d = np.sqrt(y * y + z * z)
            front = q[:, 0] > 0
            a = col[m]
            a = over(a, 0xc98f86, 0.45 * step(0.7, 1.0, d))
            a = over(a, ink * 0.4, step(iris_r + 0.03, iris_r, d) * front)
            rays = 0.8 + 0.2 * np.sin(np.arctan2(y, z) * 18)
            a = over(a, ink, step(iris_r - 0.05, iris_r - 0.12, d) * front * rays)
            a = over(a, np.minimum(ink * 1.5 + 0.08, 1), step(iris_r - 0.1, pupil[1] * 0.9, d) * front * 0.7 * step(0.2, -0.4, y))
            if slit:
                k = np.sqrt((z / pupil[0]) ** 2 + (y / pupil[1]) ** 2 + 0.6 * np.abs(z / pupil[0]))
            else:
                k = np.sqrt((z / pupil[0]) ** 2 + (y / pupil[1]) ** 2)
            a = over(a, 0x0d0a12, step(1.05, 0.95, k) * front)
            a = over(a, 0xffffff, step(0.2, 0.16, np.hypot(y - 0.32, z + 0.26 * s)) * front)
            a = over(a, 0xffffff, 0.8 * step(0.1, 0.07, np.hypot(y + 0.28, z - 0.24 * s)) * front)
            col[m] = a
        return col
    return f


def surface(f, lo, hi, cell):
    """As sdf.mesh, but works out the field only in the blocks near the surface: for big creatures with small details."""
    from skimage.measure import marching_cubes
    B = 6
    n = [int(np.ceil((b - a) / cell / B)) for a, b in zip(lo, hi)]
    grid = np.stack(np.meshgrid(*[np.arange(k) for k in n], indexing='ij'), -1).reshape(-1, 3)
    mid = V(*lo) + (grid + 0.5) * B * cell
    batched = lambda p: np.concatenate([f(q.astype(np.float32)) for q in np.array_split(p, max(1, len(p) // 200000))])
    far = batched(mid - cell * 0.5)
    d = np.repeat(np.repeat(np.repeat(far.reshape(n), B, 0), B, 1), B, 2).astype(np.float32)
    on = grid[np.abs(far) < 1.7 * 0.87 * B * cell]
    o = np.stack(np.meshgrid(*[np.arange(B)] * 3, indexing='ij'), -1).reshape(-1, 3)
    at = (on[:, None] * B + o[None]).reshape(-1, 3)
    d[at[:, 0], at[:, 1], at[:, 2]] = batched(V(*lo) + at * cell)
    for ax in range(3):
        for e in (0, -1):
            s = [slice(None)] * 3
            s[ax] = e
            d[tuple(s)] = np.maximum(d[tuple(s)], cell * 0.5)
    v, t, _, _ = marching_cubes(d, 0.0, spacing=(cell,) * 3)
    return v.astype(np.float32) + V(*lo), t.astype(np.int32)
