"""The painted skin as meshes: a flat net over the unrolled surface, cut exactly along doors and windows, then
lifted into place; with its inner lining, the edges of the openings, their seals and the panes of glass."""
import numpy as np
from mathutils import Vector
from mathutils.geometry import delaunay_2d_cdt

from . import shape as S
from .bag import sweep

WALL = 0.75  # thickness of the skin


class Skin:
    """Vertices with their normals and their place (u, w) on the sheet, and triangles."""

    def __init__(self, v, n, uv, f):
        self.v, self.n, self.uv, self.f = v, n, uv, f


def flat(surface, places):
    """Places (x, w) laid out about true to size."""
    return np.stack([surface.u(places[:, 0]) * surface.length, places[:, 1] * surface.girths.max()], -1)


def net(surface, holes, step, outline=None):
    """Triangles over the whole surface (or what lies inside `outline`) without the `holes`; all in places (x, w)."""
    length, girth = surface.length, surface.girths.max()
    loops = [flat(surface, h) for h in holes]
    edge = flat(surface, outline) if outline is not None else None
    nu, nw = int(round(length / step[0])), int(round(girth / step[1]))
    gu, gw = np.meshgrid(np.linspace(0, length, nu + 1), np.linspace(0, girth, nw + 1), indexing='ij')
    # Every other row half a step on, for even triangles.
    shift = (np.arange(nw + 1) % 2)[None] * 0.5 * length / nu
    inner = (gu > 0) & (gu < length)
    gu = np.where(inner, np.minimum(gu + shift, length - 0.2 * length / nu), gu)
    grid = np.stack([gu.ravel(), gw.ravel()], -1)
    if outline is None and step[0] < 2:
        # Closer rows round the tip of the nose, where the unrolled sheet runs together and stripes would show teeth.
        rows = np.array([0, 0.25, 0.6, 1.0, 1.5, 2.1, 2.8, 3.7])
        tu, tw = np.meshgrid(rows, np.linspace(0, girth, nw + 1), indexing='ij')
        tw = np.clip(tw + (np.arange(len(rows)) % 2)[:, None] * 0.5 * girth / nw * ((tw > 0) & (tw < girth)), 0, girth - 1e-3 * (tw < girth))
        grid = np.concatenate([grid[grid[:, 0] > 4.5], np.stack([tu.ravel(), tw.ravel()], -1)])
    keep = np.ones(len(grid), bool)
    for l in loops + ([edge] if edge is not None else []):
        keep &= np.abs(S.polygon_distance(grid, l)) > min(step) * 0.42
    for l in loops:
        keep &= S.polygon_distance(grid, l) > 0
    if edge is not None:
        keep &= S.polygon_distance(grid, edge) < 0
    pts, edges, n = [grid[keep]], [], int(keep.sum())
    for l in loops + ([edge] if edge is not None else []):
        edges += [(n + i, n + (i + 1) % len(l)) for i in range(len(l))]
        pts.append(l)
        n += len(l)
    pts = np.concatenate(pts)
    vv, _, ff, _, _, _ = delaunay_2d_cdt([Vector(p) for p in pts], edges, [], 0, 1e-5)
    vv, ff = np.array([p[:] for p in vv]), np.array(ff)
    a, b, c = vv[ff[:, 0]], vv[ff[:, 1]], vv[ff[:, 2]]
    mid = (a + b + c) / 3
    area = (b - a)[:, 0] * (c - a)[:, 1] - (b - a)[:, 1] * (c - a)[:, 0]
    ok = np.abs(area) > 1e-6
    for l in loops:
        ok &= S.polygon_distance(mid, l) > 0
    if edge is not None:
        ok &= S.polygon_distance(mid, edge) < 0
    out = ff[ok]
    return np.stack([surface.x_at(vv[:, 0] / length), np.clip(vv[:, 1] / girth, 0, 1)], -1), out


def lift(surface, places, f, by=0.0, inwards=False):
    x, w = places.T
    p, n = surface.point(x, w), surface.normal(x, w)
    v = p + n * by
    v[(w <= 1e-6) | (w >= 1 - 1e-6), 2] = 0
    # Triangles face the way the normals do.
    a, b, c = v[f[:, 0]], v[f[:, 1]], v[f[:, 2]]
    area = np.cross(b - a, c - a)
    ok = np.linalg.norm(area, axis=1) > 1e-7
    f, area = f[ok], area[ok]
    back = (area * n[f].sum(1)).sum(1) < 0
    f = np.where((back ^ inwards)[:, None], f[:, ::-1], f)
    return Skin(v, -n if inwards else n, np.stack([surface.u(x), w], -1), f)


def places(surface, polygon, step=0.8):
    return surface.side(S.dense(polygon, step))


def refine(p, surface, step=0.8):
    """More points along a loop that is given in places already."""
    q = flat(surface, p)
    # (Two round corners may share a point.)
    ok = np.linalg.norm(q - np.roll(q, 1, 0), axis=1) > 1e-3
    p, q = p[ok], q[ok]
    out = []
    for a, b, c, d in zip(p, np.roll(p, -1, 0), q, np.roll(q, -1, 0)):
        n = max(1, int(np.ceil(np.linalg.norm(d - c) / step)))
        out += [a + (b - a) * k / n for k in range(n)]
    return np.array(out)


def edge(surface, loop, top=0.0, depth=WALL):
    """The cut face of the skin round an opening."""
    x, w = loop.T
    p, n = surface.point(x, w), surface.normal(x, w)
    m = len(p)
    v = np.concatenate([p + n * top, p - n * depth])
    f = [(i, (i + 1) % m, m + (i + 1) % m, m + i) for i in range(m)]
    # It looks into the opening.
    a, b, c = v[f[0][0]], v[f[0][1]], v[f[0][2]]
    if np.cross(b - a, c - a) @ (p.mean(0) - a) < 0:
        f = [q[::-1] for q in f]
    return v, f


def seal(surface, loop, wide=0.62, high=0.16):
    x, w = loop.T
    return sweep(surface.point(x, w), surface.normal(x, w), [(-0.16, -0.5), (-0.13, high * 0.6), (0.06, high), (wide - 0.2, high * 0.9), (wide, -0.03)])


def lying(surface, a, b, wide, high, n=20):
    """A flat strip along the side from one place in side view to another (rails, gutters): a track with normals."""
    xy = np.asarray(a, float) + np.linspace(0, 1, n)[:, None] * (np.asarray(b, float) - np.asarray(a, float))
    w = surface.way(xy[:, 0], xy[:, 1])
    return surface.point(xy[:, 0], w), surface.normal(xy[:, 0], w)
