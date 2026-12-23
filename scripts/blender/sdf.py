"""Sculpting with distance fields: smooth blends of simple shapes, cloth folds, pockets and seams laid on a surface.

Points are float arrays of shape (n, 3) in the game's axes: x to the side, y up, z forward.
A field is a function from points to signed distances (negative inside).
"""
import numpy as np
from skimage.measure import marching_cubes


def V(*a):
    return np.array(a, np.float32)


def smin(a, b, k):
    """Union with a soft transition about `k` wide."""
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.minimum(a, b) - h * h * k * 0.25


def smax(a, b, k):
    return -smin(-a, -b, k)


def step(a, b, x):
    """Smooth step from 0 at `a` to 1 at `b`."""
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def length(p):
    return np.sqrt((p * p).sum(-1))


def rot(axis, angle):
    c, s = np.cos(angle), np.sin(angle)
    i, j = {'x': (1, 2), 'y': (2, 0), 'z': (0, 1)}[axis]
    m = np.eye(3, dtype=np.float32)
    m[i, i] = m[j, j] = c
    m[i, j] = -s
    m[j, i] = s
    return m


def ell(p, c, r, m=None):
    """Ellipsoid; `m` turns it."""
    q = p - V(*c)
    if m is not None:
        q = q @ m
    r = V(*r)
    k0 = length(q / r)
    k1 = length(q / (r * r)) + 1e-9
    return np.where(k0 < 1e-3, -r.min(), k0 * (k0 - 1) / k1)


def cap(p, a, b, ra, rb=None):
    """Capsule from a to b, radius ra to rb."""
    rb = ra if rb is None else rb
    a, b = V(*a), V(*b)
    ab = b - a
    t = np.clip(((p - a) @ ab) / max(float(ab @ ab), 1e-9), 0, 1)
    return length(p - a - t[:, None] * ab) - (ra + (rb - ra) * t)


def chain(p, pts, radii, k=0.0):
    d = None
    for i in range(len(pts) - 1):
        e = cap(p, pts[i], pts[i + 1], radii[i], radii[i + 1])
        d = e if d is None else (smin(d, e, k) if k else np.minimum(d, e))
    return d


def curve(pts, n=10):
    """Points along a smooth curve through `pts` (Catmull-Rom)."""
    P = np.array(pts, np.float32)
    P = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]])
    out = []
    for i in range(1, len(P) - 2):
        for t in np.linspace(0, 1, n, endpoint=False):
            a, b, c, d = P[i - 1:i + 3]
            out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    out.append(P[-2])
    return np.array(out, np.float32)


def box(p, c, half, r=0.05, m=None):
    q = p - V(*c)
    if m is not None:
        q = q @ m
    q = np.abs(q) - V(*half) + r
    return length(np.maximum(q, 0)) + np.minimum(q.max(-1), 0) - r


def ring(p, c, r, t, axis=1):
    """Torus of radius `r`, thickness `t` round an axis."""
    q = p - V(*c)
    i, j = [k for k in range(3) if k != axis]
    return np.sqrt((np.sqrt(q[:, i] ** 2 + q[:, j] ** 2) - r) ** 2 + q[:, axis] ** 2) - t


def normal(f, p, e=0.02):
    """Direction of the steepest rise, from four samples round each point."""
    g = 0
    for k in ((1, -1, -1), (-1, -1, 1), (-1, 1, -1), (1, 1, 1)):
        k = V(*k)
        g = g + k * f(p + k * e * 0.577)[:, None]
    return g / (length(g)[:, None] + 1e-9)


def onto(f, p, steps=12):
    """Moves points onto the surface of a field."""
    p = np.array(p, np.float32)
    for _ in range(steps):
        p = p - normal(f, p) * (f(p) * 0.8)[:, None]
    return p


def near(p, pts, reach):
    """Which points are within `reach` of the box round `pts`: folds only touch their neighbourhood."""
    lo, hi = np.min(pts, 0) - reach, np.max(pts, 0) + reach
    return ((p > lo) & (p < hi)).all(-1)


def folds(f, lines, k=0.22):
    """Cloth folds: ridges (or, with a negative radius, creases) laid on the surface of f. Each line: (points, radius)."""
    laid = []
    for pts, r in lines:
        c = onto(f, curve(pts, 5))
        n = normal(f, c)
        t = np.linspace(0, 1, len(c))
        rr = abs(r) * (0.25 + 0.75 * np.sin(np.pi * t) ** 0.7)
        laid.append((c + n * (0.12 * abs(r) if r < 0 else -0.35 * abs(r)), rr, r < 0))

    def g(p):
        d = f(p)
        for c, rr, crease in laid:
            m = near(p, c, 0.9)
            if not m.any():
                continue
            e = chain(p[m], c, rr)
            d[m] = smax(d[m], -e, k) if crease else smin(d[m], e, k)
        return d

    return g


def _in_batches(f, p, size=200000):
    return np.concatenate([f(p[i:i + size]) for i in range(0, len(p), size)])


def mesh(f, lo, hi, cell):
    """The surface of a field inside a box, as vertices and triangles."""
    axes = [np.arange(a, b + cell, cell, dtype=np.float32) for a, b in zip(lo, hi)]
    shape = [len(a) for a in axes]
    # First every fourth point; the fine ones only where the surface can be near.
    k = 4
    rough = [a[::k] for a in axes]
    grid = np.stack(np.meshgrid(*rough, indexing='ij'), -1).reshape(-1, 3)
    c = _in_batches(f, grid).reshape([len(a) for a in rough])
    for ax in range(3):
        c = np.repeat(c, k, axis=ax)
    # (Points past the last rough one belong to it.)
    d = c[:shape[0], :shape[1], :shape[2]].astype(np.float32)
    close = np.abs(d) < k * cell * 2.6
    at = np.nonzero(close)
    d[at] = _in_batches(f, np.stack([axes[i][at[i]] for i in range(3)], -1))
    # Closed at the edge of the box.
    for ax in range(3):
        for e in (0, -1):
            s = [slice(None)] * 3
            s[ax] = e
            d[tuple(s)] = np.maximum(d[tuple(s)], cell * 0.5)
    v, t, _, _ = marching_cubes(d, 0.0, spacing=(cell,) * 3)
    return v.astype(np.float32) + V(*lo), t.astype(np.int32)
