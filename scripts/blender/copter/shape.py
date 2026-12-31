"""The skin of the helicopter: fuselage, engine cowling and tail fin, as smooth surfaces unrolled onto a flat sheet.

Axes as in the game: x forward, y up, z to starboard; lengths are the game's pixels. Only the starboard half is
modelled, the game mirrors it. A place on a surface is (x, w): w runs round the section, 0 on the roof's middle
line, 1 on the belly's, evenly by length. Doors and windows are drawn in side view (x, y), as on a blueprint.
"""
import numpy as np
from scipy.interpolate import CubicSpline, PchipInterpolator, RegularGridInterpolator

W = 96  # steps round half a section in the tables


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def bump(x, w):
    return np.exp(-(x / w) ** 2)


class Surface:
    """A row of half sections. `section(x)` gives points (y, z) from the roof down the starboard side to the belly."""

    def __init__(self, name, x1, x0, section, count=360):
        self.name, self.x1, self.x0 = name, x1, x0
        # Closer rows at the front, where the surface turns towards the nose.
        s = np.linspace(0, 1, count)
        self.xs = x1 + (x0 - x1) * (0.35 * s + 0.65 * s * s)
        # And closest at its very tip, which is round.
        self.xs = np.r_[x1 - 0.5 * np.linspace(0, 1, 14, endpoint=False) ** 2, self.xs[self.xs < x1 - 0.5]]
        rows = []
        for x in self.xs:
            p = section(x)
            d = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]
            t = np.linspace(0, d[-1], W + 1)
            rows.append(np.stack([np.interp(t, d, p[:, 0]), np.interp(t, d, p[:, 1])], -1))
        self.rows = np.array(rows)  # (count, W + 1, 2)
        self.girths = np.hypot(*np.moveaxis(np.diff(self.rows, axis=1), -1, 0)).sum(1)
        # The sheet runs along x, slower where the surface faces forward, so the nose gets its share.
        step = np.abs(np.diff(self.xs))
        side = self.rows[:, W // 8:]
        slope = np.sqrt((np.diff(side, axis=0) ** 2).sum(-1)).mean(1) / step
        d = np.r_[0, np.cumsum(step * np.minimum(np.sqrt(1 + slope ** 2), 24))]
        self.length = d[-1]
        self.us = d / d[-1]
        back = self.xs[::-1]
        ways = np.linspace(0, 1, W + 1)
        self._p = [RegularGridInterpolator((back, ways), self.rows[::-1, :, k], method='linear', bounds_error=False, fill_value=None) for k in (0, 1)]

    def u(self, x):
        return np.interp(-np.asarray(x, float), -self.xs, self.us)

    def x_at(self, u):
        return np.interp(u, self.us, self.xs)

    def girth(self, x):
        return np.interp(-np.asarray(x, float), -self.xs, self.girths)

    def point(self, x, w):
        x, w = np.broadcast_arrays(np.clip(np.asarray(x, float), self.x0, self.x1), np.clip(np.asarray(w, float), 0, 1))
        q = np.stack([x, w], -1)
        return np.stack([x, self._p[0](q).reshape(x.shape), self._p[1](q).reshape(x.shape)], -1)

    def normal(self, x, w):
        x, w = np.broadcast_arrays(np.asarray(x, float), np.asarray(w, float))
        # In steps along the sheet, which stay even at the nose.
        u = self.u(x)
        e, f = 0.006, 0.012
        a = self.point(self.x_at(np.minimum(u + e, 1)), w) - self.point(self.x_at(np.maximum(u - e, 0)), w)
        b = self.point(x, np.minimum(w + f, 1)) - self.point(x, np.maximum(w - f, 0))
        n = np.cross(a, b)
        n /= np.linalg.norm(n, axis=-1, keepdims=True) + 1e-12
        # On the middle lines the surface runs level across.
        mid = (w <= f) | (w >= 1 - f)
        n[..., 2] *= np.where(mid, np.minimum(w, 1 - w) / f, 1)
        n /= np.linalg.norm(n, axis=-1, keepdims=True) + 1e-12
        return n

    def way(self, x, y):
        """Way round of height y on the side of the section at x."""
        x, y = np.broadcast_arrays(np.asarray(x, float), np.asarray(y, float))
        ways = np.linspace(0, 1, W + 1)
        out = np.empty(x.shape)
        for i in np.ndindex(x.shape):
            r = self.point(np.full(W + 1, x[i]), ways)[:, 1]
            out[i] = np.interp(-y[i], np.maximum.accumulate(-r), ways)
        return out

    def side(self, pts):
        """A side view polygon as places (x, w)."""
        p = np.asarray(pts, float)
        return np.stack([p[:, 0], self.way(p[:, 0], p[:, 1])], -1)

    def at(self, x, y, lift=0.0):
        """The point on the side at height y, pushed out by `lift`."""
        w = self.way(x, y)
        return self.point(x, w) + self.normal(x, w) * lift


def half_ellipse(top, mid, low, wide, n_top, n_low, steps=160):
    """Half a section, rounder or boxier above and below its widest height."""
    a = np.linspace(0, np.pi, steps * 2 + 1)
    c, s = np.cos(a), np.abs(np.sin(a))
    n = np.where(c >= 0, n_top, n_low)
    y = mid + np.where(c >= 0, top - mid, mid - low) * np.sign(c) * np.abs(c) ** (2 / n)
    return np.stack([y, wide * s ** (2 / n)], -1)


NOSE = 31.0
#  x, half width, top, widest at, bottom, roundness above and below (2 = ellipse, 4 = rounded box)
FUSELAGE = np.array([
    [31.0, 0.0, -3.6, -3.7, -3.8, 2.0, 2.0],
    [30.4, 3.3, -0.9, -3.8, -6.5, 2.0, 2.0],
    [29.0, 5.8, 1.1, -3.8, -8.4, 2.05, 2.1],
    [26.0, 8.6, 4.4, -3.6, -10.3, 2.15, 2.25],
    [22.0, 10.8, 8.2, -3.2, -11.4, 2.3, 2.45],
    [17.0, 12.3, 11.5, -2.6, -11.9, 2.5, 2.7],
    [11.0, 13.0, 13.4, -2.0, -12.1, 2.75, 2.9],
    [3.0, 13.3, 14.1, -1.6, -12.1, 2.9, 3.0],
    [-6.0, 13.3, 14.2, -1.4, -12.0, 2.95, 3.0],
    [-12.0, 12.9, 14.0, -0.8, -11.3, 2.9, 2.9],
    [-17.0, 11.6, 13.7, 0.9, -9.0, 2.75, 2.6],
    [-22.0, 9.2, 13.3, 3.4, -4.7, 2.55, 2.35],
    [-27.0, 6.8, 12.8, 5.9, -0.3, 2.4, 2.2],
    [-33.0, 4.9, 12.5, 7.8, 3.1, 2.25, 2.1],
    [-41.0, 3.7, 12.6, 8.9, 5.2, 2.1, 2.05],
    [-49.0, 3.1, 13.1, 9.7, 6.5, 2.0, 2.0],
    [-54.0, 2.9, 13.6, 10.3, 7.2, 2.0, 2.0],
])
#  the same, over the cabin roof: half width, top, roundness
COWL = np.array([
    [16.5, 0.0, 12.6, 2.0],
    [16.0, 2.5, 13.7, 2.1],
    [14.6, 4.8, 15.0, 2.3],
    [11.5, 7.0, 16.9, 2.6],
    [7.0, 8.7, 18.9, 2.9],
    [1.0, 9.6, 20.4, 3.1],
    [-6.0, 9.7, 20.7, 3.2],
    [-13.0, 9.1, 20.0, 3.0],
    [-20.0, 7.5, 18.3, 2.7],
    [-26.0, 5.2, 16.2, 2.4],
    [-31.0, 2.9, 14.4, 2.2],
    [-34.0, 1.2, 13.2, 2.0],
])


def rows(table):
    # Along the root of the way from the nose: that makes a round tip, and no kink.
    s = np.sqrt(table[0, 0] - table[:, 0])
    f = [CubicSpline(s, table[:, k], bc_type='natural') for k in range(1, table.shape[1])]
    return lambda x: [float(g(np.sqrt(max(table[0, 0] - x, 0)))) for g in f]


# The line of the shoulder that runs along the flank and up into the boom.
FLANK = PchipInterpolator([-56, -46, -36, -26, -18, -8, 6, 22, 31], [10.2, 9.6, 8.2, 4.6, 0.0, -2.9, -3.5, -3.5, -3.6])


def fuselage_section():
    f = rows(FUSELAGE)

    def section(x):
        wide, top, mid, low, a, b = f(x)
        p = half_ellipse(top, mid, low, max(wide, 0.04), a, b)
        # A pressed line along the flank: the side stands out a little under it.
        k = smoothstep(29.5, 22, x) * smoothstep(-40, -26, x)
        d = FLANK(x) - p[:, 0]
        p[:, 1] += k * 0.42 * smoothstep(-0.5, 0.5, d) * smoothstep(9.0, 2.0, d) * (p[:, 1] > 0.2)
        # The roof falls away in a shallow gutter towards the doors.
        return p

    return section


def cowl_section():
    f = rows(COWL)

    def section(x):
        wide, top, n = f(x)
        wide = max(wide, 0.05)
        base = 11.0
        mid = min(base + 2.2, top - 0.4)
        q = half_ellipse(top, mid, mid - 1, wide, n, n)[:161]
        # Down to the roof, with a foot that spreads onto it.
        y = np.linspace(mid, base, 40)[1:]
        foot = 0.55 * np.clip((mid - y) / (mid - base), 0, 1) ** 2 * min(1, wide / 3)
        return np.r_[q, np.stack([y, wide + foot], -1)]

    return section


HULL = Surface('hull', NOSE, -54.0, fuselage_section())
COWLING = Surface('cowl', 16.5, -34.0, cowl_section())


# -- Openings and lines, in side view -----------------------------------------
def rounded(pts, radius, steps=5):
    pts = np.asarray(pts, float)
    out = []
    n = len(pts)
    r = np.broadcast_to(radius, (n,))
    for i in range(n):
        p, c, q = pts[i - 1], pts[i], pts[(i + 1) % n]
        a, b = np.linalg.norm(p - c), np.linalg.norm(q - c)
        k = min(r[i], a / 2, b / 2)
        s, e = c + (p - c) * k / a, c + (q - c) * k / b
        for t in np.linspace(0, 1, steps + 1):
            out.append((1 - t) ** 2 * s + 2 * (1 - t) * t * c + t * t * e)
    return np.array(out)


def offset(pts, by):
    """A polygon grown (or shrunk) evenly by moving each side out."""
    p = np.asarray(pts, float)
    area = 0.5 * np.sum(p[:, 0] * np.roll(p[:, 1], -1) - np.roll(p[:, 0], -1) * p[:, 1])
    d = np.roll(p, -1, 0) - np.roll(p, 1, 0)
    d /= np.linalg.norm(d, axis=1, keepdims=True) + 1e-9
    return p + np.stack([d[:, 1], -d[:, 0]], -1) * by * np.sign(area)


def dense(pts, step, closed=True):
    p = np.asarray(pts, float)
    q = np.roll(p, -1, 0) if closed else p[1:]
    out = []
    for a, b in zip(p, q):
        n = max(1, int(np.ceil(np.linalg.norm(b - a) / step)))
        out += [a + (b - a) * k / n for k in range(n)]
    if not closed:
        out.append(p[-1])
    return np.array(out)


FRONT_WINDOW = rounded([[22.1, 3.3], [17.0, 8.3], [12.2, 10.3], [4.4, 11.2], [4.4, -1.2], [15.6, -1.9], [20.8, -0.4]], [1.6, 2, 2, 2, 2.2, 2.4, 2])
CABIN_WINDOW = rounded([[-0.5, 11.5], [-12.7, 11.2], [-12.7, 0.2], [-0.5, -0.9]], 2.6, 6)
REAR_WINDOW = rounded([[-16.8, 10.4], [-21.8, 9.9], [-20.4, 5.0], [-16.8, 2.4]], 1.5)
CHIN_WINDOW = rounded([[28.1, -5.0], [23.8, -4.6], [22.0, -8.0], [25.7, -9.2]], 1.2)
FRONT_DOOR = rounded([[24.6, 3.4], [18.0, 10.9], [12.8, 12.4], [2.5, 12.9], [2.5, -9.9], [16.6, -9.9], [23.9, -4.4]], [1.4, 2, 2, 1.4, 1.8, 2.6, 2])
CABIN_DOOR = rounded([[1.4, 12.9], [-14.6, 12.6], [-14.6, -8.9], [1.4, -9.9]], 1.8, 5)


def windscreen():
    """One pane of the windscreen and the roof window over it, in places (x, w)."""
    def line(pts):
        # (x, z) as seen from the front and above.
        out = []
        ways = np.linspace(0, 0.5, 200)
        for x, z in pts:
            zz = HULL.point(np.full(200, x), ways)[:, 2]
            out.append([x, np.interp(z, zz, ways)])
        return np.array(out)
    pane = line([[28.4, 0.55], [15.6, 0.55], [14.9, 4.0], [15.9, 7.1], [19.6, 8.5], [24.2, 7.6], [27.4, 5.2]])
    roof = line([[13.1, 1.2], [12.6, 6.6], [7.6, 7.6], [7.6, 1.2]])
    return unroll_round(pane, [0.7, 0.9, 2, 2.2, 2.6, 2.4, 1.6]), unroll_round(roof, 1.1)


def unroll_round(p, radius):
    """Rounds the corners of a polygon of places, true to size on the surface."""
    g = HULL.girth(p[:, 0]).mean()
    k = HULL.length
    q = np.stack([HULL.u(p[:, 0]) * k, p[:, 1] * g], -1)
    q = rounded(q, radius, 6)
    return np.stack([HULL.x_at(q[:, 0] / k), q[:, 1] / g], -1)


WINDSCREEN, ROOF_WINDOW = windscreen()
INTAKE = rounded([[11.2, 13.9], [9.8, 16.6], [5.4, 18.0], [3.6, 14.2]], [1, 1.4, 1.3, 1.2])


# -- The tail fin ----------------------------------------------------------------
FIN_AT = (-58.0, 16.0)  # middle of the shrouded rotor
FIN_BOX = (-77.0, -44.0, 1.0, 37.5)  # x0, x1, y0, y1 of its part of the sheet
DUCT = 7.5


def spline_loop(pts, n=24):
    p = np.asarray(pts, float)
    m = len(p)
    out = []
    for i in range(m):
        a, b, c, d = p[i - 1], p[i], p[(i + 1) % m], p[(i + 2) % m]
        for t in np.linspace(0, 1, n, endpoint=False):
            out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return np.array(out)


# Outline of the fin round that middle: the housing, the blade that sweeps up and back, and the skeg under it.
HOUSING = 10.7
BLADE = np.array([[5.5, 7.2], [0.6, 9.6], [-3.6, 13.6], [-6.4, 18.2], [-7.6, 19.6], [-9.2, 20.2], [-13.4, 20.2], [-15.0, 19.4], [-15.2, 18.0], [-13.0, 10.4], [-10.9, 4.0], [-8.0, -2.0], [0, 0]])
SKEG = np.array([[-1.0, -8.6], [-4.4, -11.2], [-6.8, -12.6], [-9.0, -12.8], [-9.7, -12.0], [-9.2, -8.6], [-7.6, -5.0]])


def polygon_distance(p, poly):
    a = poly
    b = np.roll(poly, -1, 0)
    d = np.full(len(p), 1e9)
    inside = np.zeros(len(p), bool)
    for u, v in zip(a, b):
        e = v - u
        t = np.clip(((p - u) @ e) / (e @ e), 0, 1)
        d = np.minimum(d, np.hypot(*(p - u - t[:, None] * e).T))
        cross = (u[1] > p[:, 1]) != (v[1] > p[:, 1])
        if u[1] != v[1]:
            inside ^= cross & (p[:, 0] < (v[0] - u[0]) * (p[:, 1] - u[1]) / (v[1] - u[1]) + u[0])
    return np.where(inside, -d, d)


def smin(a, b, k):
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.minimum(a, b) - h * h * k * 0.25


def slab(d, z, half, r):
    """A flat shape (its distance in side view is d) `half` thick to each side, with round edges."""
    qx, qz = d + r, np.abs(z) - (half - r)
    return np.hypot(np.maximum(qx, 0), np.maximum(qz, 0)) + np.minimum(np.maximum(qx, qz), 0) - r


def fin_field(p):
    q = p[:, :2] - np.array(FIN_AT)
    z = p[:, 2]
    r = np.hypot(q[:, 0], q[:, 1])
    ring = slab(np.abs(r - 9.0) - 1.75, z, 3.0, 1.5)
    up = np.clip((q[:, 1] - 4) / 16, 0, 1)
    blade = slab(polygon_distance(q, BLADE), z, 2.2 - 1.0 * up, 0.95 - 0.25 * up)
    skeg = slab(polygon_distance(q, SKEG), z, 1.15, 0.7)
    d = smin(smin(ring, blade, 2.6), skeg, 2.0)
    # The end of the boom, which grows out of the housing.
    x = np.clip(p[:, 0], -54, -49)
    mid, half, wide = 10.3 + (x + 54) * -0.12, 3.2 + (x + 54) * 0.02, 2.9 + (x + 54) * 0.04
    # It tapers off inside the boom of the fuselage.
    thin = 1 - np.clip((p[:, 0] + 49) / 5, 0, 1) * 0.35
    half, wide = half * thin, wide * thin
    e = np.hypot((p[:, 1] - mid) / half, z / wide)
    boom = np.maximum((e - 1) * np.minimum(half, wide), -(p[:, 0] + 57.5))
    d = smin(d, boom, 4.5)
    # The duct, with a rounded lip.
    return -smin(-d, r - DUCT, 1.3)
