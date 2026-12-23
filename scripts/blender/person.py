"""The people of the game, sculpted as distance fields: body, face, hands and clothes. Feet at y = 0, facing +z.

The arms are modelled hanging down, in a frame of their own at the shoulder, and placed at an angle
(REST) so that they bend well both down and up. See make-people.py for what happens to the parts.
"""
from dataclasses import dataclass
from typing import Callable

import numpy as np

from sdf import V, box, cap, chain, curve, ell, folds, length, normal, onto, ring, rot, smax, smin, step

# The skeleton: joints in the game's axes.
REST = np.radians(42)
SHOULDER = (2.12, 14.05, -0.1)
UPPER_ARM = 3.0
WRIST = 5.75
HIP = (0.92, 9.0, 0.0)
KNEE = 4.9
ANKLE = 1.05
CHEST = 11.2
NECK = (0.0, 15.5, -0.2)
HEAD = V(0, 17.35, 0.12)


def rgb(h):
    return V((h >> 16) / 255, (h >> 8 & 255) / 255, (h & 255) / 255)


def paint(n, c):
    return np.tile(rgb(c) if isinstance(c, int) else c, (n, 1)).astype(np.float32)


def over(col, c, a):
    """Lays colour c over col with strength a (per point)."""
    c = rgb(c) if isinstance(c, int) else c
    return col + (c - col) * np.clip(a, 0, 1)[:, None]


@dataclass
class Part:
    name: str
    field: Callable
    lo: tuple
    hi: tuple
    cell: float
    color: Callable
    weights: Callable
    tris: int
    gloss: float = 0.0
    """Thickness of the cartoon outline, 1 = that of the clothes."""
    line: float = 1.0
    """Moves finished points into the resting pose (arms)."""
    place: Callable = None
    """Drops faces that never show, given points in the resting pose."""
    hidden: Callable = None


def arm_frame(s):
    m = rot('z', s * REST)
    o = V(SHOULDER[0] * s, SHOULDER[1], SHOULDER[2])
    side = V(s, 1, 1)
    return (lambda p: ((p - o) @ m) * side), (lambda q: (q * side) @ m.T + o)


# --------------------------------------------------------------------------- weights

def arm_weights(q, s):
    """Weights of points given in the arm's frame."""
    elbow = step(-UPPER_ARM + 0.5, -UPPER_ARM - 0.5, q[:, 1] + 0.35 * q[:, 2])
    hand = step(-WRIST + 0.3, -WRIST - 0.35, q[:, 1])
    i = '01'[s > 0]
    return {'arm' + i: 1 - elbow, 'elbow' + i: elbow * (1 - hand), 'hand' + i: elbow * hand}


def torso_weights(p):
    chest = step(CHEST - 0.9, CHEST + 0.9, p[:, 1])
    out = {'hips': 1 - chest, 'chest': chest}
    for s in (-1, 1):
        q = arm_frame(s)[0](p)
        a = step(0.75, -0.95, q[:, 1]) * step(-1.55, -0.45, q[:, 0])
        # The top of the shoulder follows a little.
        a = np.maximum(a, 0.35 * step(-0.9, 0.4, q[:, 0]) * step(1.6, 0.4, q[:, 1]))
        w = arm_weights(q, s)
        for k in out:
            if k in ('hips', 'chest'):
                out[k] = out[k] * (1 - a)
        for k, v in w.items():
            out[k] = v * a
    return out


def leg_weights(p):
    side = step(-0.35, 0.35, p[:, 0])
    leg = step(9.75, 8.1, p[:, 1] - 0.35 * np.abs(p[:, 0]) + 0.35)
    knee = step(KNEE + 0.6, KNEE - 0.6, p[:, 1] + 0.25 * p[:, 2])
    foot = step(ANKLE + 0.55, ANKLE - 0.05, p[:, 1])
    t = torso_weights(p)
    out = {k: v * (1 - leg) for k, v in t.items() if k in ('hips', 'chest')}
    tot = out['hips'] + out['chest'] + 1e-9
    for k in out:
        out[k] = out[k] / tot * (1 - leg)
    for i, w in (('0', 1 - side), ('1', side)):
        out['leg' + i] = leg * w * (1 - knee)
        out['knee' + i] = leg * w * knee * (1 - foot)
        out['foot' + i] = leg * w * knee * foot
    return out


def head_weights(p):
    h = step(15.2, 16.1, p[:, 1])
    return {'head': h, 'chest': 1 - h}


def only(bone):
    return lambda p: {bone: np.ones(len(p), np.float32)}


# --------------------------------------------------------------------------- head

EYE = V(0.47, 0.03, 0.93)
EYE_R = 0.355


def bare_face(p, brow=1.0, adam=1.0, lips=0.0):
    """`brow` and `adam`: how strong the ridge over the eyes and the Adam's apple are; `lips`: how full."""
    h = p - HEAD
    m = h * V(-1, 1, 1)
    a = np.where((h[:, 0] >= 0)[:, None], h, m)  # one half, mirrored
    d = ell(h, (0, 0.4, -0.18), (1.2, 1.28, 1.4))
    d = smin(d, ell(h, (0, -0.4, 0.3), (0.96, 1.12, 0.98)), 0.3)
    d = smin(d, ell(h, (0, -0.98, 0.28), (0.84, 0.55, 0.82)), 0.35)
    d = smin(d, ell(a, (0.6, -0.92, -0.05), (0.32, 0.42, 0.5)), 0.4)
    d = smin(d, ell(h, (0, -1.34, 0.86), (0.4, 0.27, 0.3)), 0.28)
    d = smin(d, ell(a, (0.62, -0.36, 0.86), (0.36, 0.27, 0.3)), 0.26)
    # Brow, then the hollows of the eyes and the temples.
    d = smin(d, chain(a, [(0.12, 0.36, 1.22), (0.5, 0.5, 1.16), (0.92, 0.36, 0.78)], [0.13 * brow, 0.17 * brow, 0.12 * brow]), 0.24)
    d = smax(d, -ell(a, (0.5, 0.02, 1.36), (0.36, 0.25, 0.26)), 0.2)
    d = smax(d, -ell(a, (1.3, 0.25, 0.62), (0.16, 0.4, 0.4)), 0.3)
    # Nose.
    d = smin(d, chain(h, [(0, 0.28, 1.16), (0, 0, 1.3), (0, -0.36, 1.52)], [0.12, 0.12, 0.19]), 0.2)
    d = smin(d, ell(h, (0, -0.42, 1.6), (0.24, 0.21, 0.22)), 0.12)
    d = smin(d, ell(a, (0.21, -0.48, 1.42), (0.14, 0.13, 0.18)), 0.08)
    d = smax(d, -ell(a, (0.1, -0.62, 1.5), (0.07, 0.08, 0.1)), 0.06)
    # Lips and the dent under them.
    d = smin(d, chain(a, [(0, -0.98, 1.27), (0.2, -0.95, 1.22), (0.4, -0.86, 1.08)], [0.1 + lips, 0.085 + lips * 0.8, 0.03]), 0.08)
    d = smax(d, -chain(a, [(0, -0.87, 1.36), (0.22, -0.85, 1.31), (0.46, -0.76, 1.1)], [0.035, 0.035, 0.03]), 0.05)
    d = smax(d, -ell(h, (0, -1.14, 1.3), (0.24, 0.05, 0.1)), 0.12)
    # Lids: a shell round the eyeball, open in front.
    e = a - EYE
    lid = length(e) - (EYE_R + 0.055)
    up = e[:, 1] - (0.185 - 1.6 * e[:, 0] ** 2 - 0.05 * e[:, 0])
    low = -e[:, 1] - (0.155 - 1.35 * e[:, 0] ** 2 + 0.04 * e[:, 0])
    gap = smax(np.maximum(up, low), -(e[:, 2] - 0.02), 0.03)
    socket = length(e) - (EYE_R - 0.01)
    d = smin(d, lid, 0.07)
    d = smax(d, -smax(gap, length(e) - 0.7, 0.02), 0.03)
    d = np.maximum(d, -socket)
    # Ears: a dish with its rim and lobe.
    r = rot('y', -0.42) @ rot('x', 0.12)
    c = (1.24, -0.06, -0.12)
    ear = ell(a, c, (0.11, 0.42, 0.29), r)
    q = (a - V(*c)) @ r
    ear = smax(ear, -ell(q, (0.12, 0.05, 0.02), (0.1, 0.28, 0.17)), 0.05)
    rim = [(0.06, 0.4 * np.cos(t) + 0.02, -0.27 * np.sin(t)) for t in np.linspace(-1.1, 2.6, 12)]
    ear = smin(ear, chain(q, rim, np.full(12, 0.06)), 0.05)
    ear = smin(ear, ell(q, (0.02, -0.38, 0.06), (0.09, 0.12, 0.12)), 0.06)
    ear = smin(ear, ell(q, (0.05, -0.08, 0.23), (0.06, 0.1, 0.05)), 0.04)
    d = smin(d, ear, 0.09)
    # Neck with its two tendons and the Adam's apple.
    n = cap(p, (0, 14.2, -0.35), (0, 16.7, -0.12), 0.84, 0.76)
    n = smin(n, chain(np.abs(p * V(1, 0, 0)) + p * V(0, 1, 1), [(0.72, 16.5, -0.25), (0.45, 15.4, 0.3), (0.16, 14.75, 0.5)], [0.1, 0.11, 0.08]), 0.3)
    if adam:
        n = smin(n, ell(p, (0, 15.55, 0.46), (0.13, 0.2, 0.12 * adam)), 0.2)
    return smin(d, n, 0.28)


def wrinkles(f=bare_face):
    lines = []
    for s in (-1, 1):
        at = lambda *pts: [tuple(HEAD + V(s * x, y, z)) for x, y, z in pts]
        lines += [
            (at((0.33, -0.4, 1.36), (0.56, -0.68, 1.22), (0.66, -1.0, 1.0)), -0.045),
            (at((0.2, 0.17, 1.24), (0.48, 0.29, 1.26), (0.8, 0.13, 1.05)), -0.028),
            (at((0.25, -0.24, 1.22), (0.5, -0.33, 1.2), (0.78, -0.24, 1.04)), -0.026),
            (at((0.88, 0.03, 0.98), (0.99, 0.08, 0.88), (1.08, 0.15, 0.74)), -0.022),
            (at((0.88, -0.04, 0.98), (0.99, -0.07, 0.88), (1.08, -0.1, 0.74)), -0.022),
        ]
    return folds(f, lines, 0.06)


face = wrinkles()


def face_color(skin, stubble):
    def f(p, n):
        h = p - HEAD
        x = np.abs(h[:, 0])
        c = paint(len(p), skin)
        warm = rgb(0xd9543c)

        def blob(cx, cy, cz, r, k):
            return k * np.exp(-((x - cx) ** 2 + (h[:, 1] - cy) ** 2 + (h[:, 2] - cz) ** 2) / r ** 2)

        c = over(c, warm, blob(0.68, -0.42, 1.05, 0.34, 0.36) + blob(0, -0.45, 1.7, 0.3, 0.4) + blob(1.35, 0, -0.1, 0.42, 0.34))
        if stubble is not None:
            jaw = step(-0.52, -0.85, h[:, 1] - 0.45 * (x - 0.4) * (x > 0.4)) * step(-1.95, -1.5, h[:, 1]) * step(-0.7, 0.5, h[:, 2])
            c = over(c, stubble, 0.26 * jaw)
        lip = np.exp(-((h[:, 1] + 0.97 - 0.5 * x * x) / 0.075) ** 2) * step(0.45, 0.3, x) * step(0.95, 1.15, h[:, 2])
        c = over(c, 0xb4513f, 0.6 * lip)
        mouth = np.exp(-((h[:, 1] + 0.865 - 0.45 * x * x) / 0.028) ** 2) * step(0.5, 0.4, x) * step(0.95, 1.1, h[:, 2])
        c = over(c, 0x5a1f1c, 0.85 * mouth)
        # Edge of the upper lid: a dark line of lashes.
        e = np.stack([x, h[:, 1], h[:, 2]], -1) - EYE
        r = length(e)
        lash = step(0.435, 0.415, r) * step(0.25, 0.22, e[:, 1] + 1.6 * e[:, 0] ** 2 + 0.05 * e[:, 0]) * step(0.155, 0.185, e[:, 1] + 1.6 * e[:, 0] ** 2 + 0.05 * e[:, 0]) * step(0.05, 0.12, e[:, 2]) * step(0.36, 0.3, e[:, 0])
        c = over(c, 0x3a2622, 0.9 * lash)
        return c
    return f


def eyes(p):
    h = p - HEAD
    a = np.abs(h * V(1, 0, 0)) + h * V(0, 1, 1)
    e = a - EYE
    d = length(e) - EYE_R
    return smin(d, length(e - V(-0.02, 0, 0.12)) - 0.245, 0.03)


def eye_color(iris):
    def f(p, n):
        h = p - HEAD
        s = np.sign(h[:, 0])
        x = (np.abs(h[:, 0]) - EYE[0] + 0.03)
        y = h[:, 1] - EYE[1] + 0.005
        r = np.sqrt(x * x + y * y)
        c = paint(len(p), 0xfbf7f0)
        c = over(c, 0xd8b8ae, step(0.2, 0.36, r) * 0.6)
        front = (h[:, 2] > EYE[2]) * 1.0
        c = over(c, rgb(iris) * 0.45, step(0.19, 0.178, r) * front)
        c = over(c, rgb(iris) * 1.25, step(0.168, 0.12, r) * front * (0.75 + 0.25 * np.sin(np.arctan2(y, x) * 14)))
        c = over(c, 0x0d0b12, step(0.095, 0.083, r) * front)
        g = np.sqrt((x * s - 0.065) ** 2 + (y - 0.075) ** 2)
        c = over(c, 0xffffff, step(0.05, 0.038, g) * front)
        # In the shade of the lid.
        return c * (1 - 0.3 * step(0.02, 0.18, y))[:, None]
    return f


def strands(p, locks, k):
    d = None
    for pts, r in locks:
        c = curve(pts, 5)
        t = np.linspace(0, 1, len(c))
        e = chain(p, c, r * (0.45 + 0.75 * np.sin(np.pi * np.clip(t * 0.8 + 0.15, 0, 1))) * (1 - 0.75 * t ** 3))
        d = e if d is None else smin(d, e, k)
    return d


def moustache(p):
    h = p - HEAD
    a = np.abs(h * V(1, 0, 0)) + h * V(0, 1, 1)
    locks = []
    for i, t in enumerate(np.linspace(0, 1, 6)):
        y = -0.6 - 0.2 * t
        locks.append(([(0.03, y, 1.46 - 0.05 * t), (0.26, y - 0.04, 1.47 - 0.05 * t), (0.56, y - 0.1 - 0.05 * t, 1.29 - 0.03 * t), (0.86, -0.86 + 0.05 * (1 - t), 1.03), (1.04, -0.68 + 0.03 * (1 - t), 0.9)], 0.105))
    return strands(a, locks, 0.035)


def brows(p):
    h = p - HEAD
    a = np.abs(h * V(1, 0, 0)) + h * V(0, 1, 1)
    locks = [([(0.18 + 0.13 * i, 0.44 + 0.02 * i - 0.012 * i * i, 1.34 - 0.022 * i * i), (0.31 + 0.13 * i, 0.55 + 0.01 * i - 0.014 * i * i, 1.35 - 0.035 * i * i), (0.5 + 0.12 * i, 0.55 - 0.055 * i, 1.24 - 0.05 * i * i)], 0.1) for i in range(4)]
    return strands(a, locks, 0.03)


def cap_line(h):
    """Height above the rim of the cap: low behind, higher over the brow."""
    return h[:, 1] - (0.6 + 0.17 * h[:, 2] - 0.18 * step(0.2, -1.2, h[:, 2]))


def skull(h, r=0.0):
    return ell(h, (0, 0.42, -0.18), (1.2 + r, 1.28 + r, 1.4 + r))


def hair_under_cap(p):
    h = p - HEAD
    x = np.abs(h[:, 0])
    az = np.arctan2(x, h[:, 2])
    d = skull(h, 0.1) - 0.035 * np.sin(az * 26 + 2.5 * h[:, 1]) - 0.02 * np.sin(az * 43 - 4 * h[:, 1])
    d = smin(d, ell(h, (0, -0.35, -0.75), (0.98, 0.75, 0.78)) - 0.03 * np.sin(az * 26 + 2.5 * h[:, 1]), 0.2)
    # Behind the ears down to the nape; sideburns in front of them.
    edge = np.where(h[:, 2] < -0.32, -0.95 - h[:, 1] - 0.15 * np.cos(az * 9), np.where(h[:, 2] < 0.12, 0.42 - h[:, 1], -0.42 - h[:, 1]))
    d = smax(d, edge, 0.08)
    d = smax(d, h[:, 2] - 0.42 - 0.12 * h[:, 1], 0.06)
    return smax(d, cap_line(h) - 0.12, 0.05)


def hair_color(c):
    def f(p, n):
        h = p - HEAD
        w = np.sin(np.arctan2(np.abs(h[:, 0]), h[:, 2]) * 26 + 2.5 * h[:, 1])
        col = over(paint(len(p), c), rgb(c) * 0.62, 0.3 - 0.3 * w)
        return over(col, 0xffffff, 0.35 * step(0.2, 0.9, n[:, 1]))
    return f


def cap_crown(p):
    h = p - HEAD
    d = ell(h, (0, 0.55, -0.16), (1.38, 1.27, 1.58))
    d = smin(d, ell(h, (0, 1.02, 0.35), (1.0, 0.72, 0.95)), 0.35)
    # Six panels, sewn together.
    az = np.arctan2(h[:, 0], h[:, 2] + 0.16)
    k = np.abs(np.sin(az * 3 + np.pi / 2))
    d = d + 0.03 * np.exp(-(k / 0.05) ** 2) - 0.018 * np.exp(-((k - 0.16) / 0.06) ** 2)
    line = cap_line(h)
    d = np.where(line < 0.26, d - 0.03 * step(0.26, 0.22, line), d)
    d = smax(d, -line, 0.06)
    # Hollow, so that the rim has an edge.
    d = smax(d, -np.maximum(ell(h, (0, 0.47, -0.16), (1.28, 1.15, 1.48)), line - 0.2), 0.03)
    d = smin(d, ell(h, (0, 1.86, -0.05), (0.16, 0.09, 0.16)), 0.03)
    badge = ell(h, (0, 1.12, 1.05), (0.5, 0.38, 0.5))
    return np.minimum(d, smax(d - 0.045, badge, 0.03))


def peak_sheet(h):
    x, z = h[:, 0], h[:, 2]
    return h[:, 1] - (0.86 - 0.2 * (z - 1.2) - 0.24 * x * x)


def cap_peak(p):
    h = p - HEAD
    x, z = h[:, 0], h[:, 2]
    out = np.sqrt((x / 1.18) ** 2 + ((np.maximum(z, 1.1) - 1.1) / 1.28) ** 2) - 1
    d = smax(np.abs(peak_sheet(h)) * 0.85 - 0.055, out * 1.0, 0.06)
    d = smax(d, -(z - 0.75), 0.04)
    d = np.maximum(d, -ell(h, (0, 0.5, -0.16), (1.3, 1.2, 1.5)))
    for r in (0.72, 0.84):
        d = d + 0.014 * np.exp(-((out + 1 - r) / 0.018) ** 2)
    return d


def crown_color(main, badge):
    def f(p, n):
        h = p - HEAD
        c = paint(len(p), main)
        c = over(c, rgb(main) * 1.5, 0.35 * step(0.3, 1, n[:, 1]))
        c = over(c, badge, 1.0 * (length((h - V(0, 1.86, -0.05)) / V(1, 0.7, 1)) < 0.19))
        x, y = h[:, 0], h[:, 1] - 1.12
        front = h[:, 2] > 0.8
        d = np.sqrt((x / 0.47) ** 2 + (y / 0.355) ** 2)
        c = over(c, 0xfbf6ea, step(1.0, 0.96, d) * front)
        c = over(c, 0xf0642d, step(0.93, 0.9, d) * step(0.8, 0.83, d) * front)
        # A rotor with four blades.
        a = np.arctan2(y / 0.76, x) + 0.5
        r = np.sqrt(x * x + (y / 0.76) ** 2)
        blade = (np.abs(np.sin(a * 2)) * r < 0.075) & (r < 0.33) & front
        c = over(c, 0x24365e, blade | ((r < 0.1) & front))
        return c
    return f


# --------------------------------------------------------------------------- arms and hands

def arm(grip):
    """Bare arm in its own frame (s = +1: the palm faces -x, the thumb forward)."""
    def f(q):
        d = cap(q, (0, 0, 0), (0, -UPPER_ARM, 0), 0.62, 0.5)
        d = smin(d, ell(q, (-0.02, -1.6, 0.18), (0.46, 0.95, 0.48)), 0.3)
        d = smin(d, ell(q, (0.02, -1.5, -0.24), (0.46, 1.0, 0.42)), 0.3)
        # Forearm: broad below the elbow, flat at the wrist.
        d = smin(d, chain(q, [(0, -3.0, 0), (0.02, -3.75, 0.04), (0, -4.8, 0.02), (0, -WRIST, 0)], [0.48, 0.58, 0.44, 0.33]), 0.2)
        d = smin(d, ell(q, (0.16, -3.65, 0.2), (0.42, 0.85, 0.42)), 0.25)
        d = smin(d, ell(q, (0, -WRIST + 0.05, 0), (0.31, 0.5, 0.42)), 0.2)
        d = smin(d, ell(q, (0.05, -3.05, -0.4), (0.25, 0.3, 0.2)), 0.2)
        d = smin(d, ell(q, (0.2, -WRIST + 0.12, -0.27), (0.13, 0.16, 0.13)), 0.12)
        return smin(d, hand(q, grip), 0.16)
    return f


def fingers(grip):
    """Per finger, the thumb last: joints and radii."""
    w = -WRIST
    out = []
    for i, z in enumerate((0.42, 0.145, -0.13, -0.39)):
        l = (0.95, 1.05, 0.98, 0.78)[i]
        if grip:
            out.append(([(0.1, w - 1.02, z), (0.05, w - 1.48 * (0.96 + 0.04 * l), z * 0.98), (-0.45, w - 1.62, z * 0.96), (-0.72, w - 1.24, z * 0.95)], [0.175, 0.17, 0.16, 0.14]))
        else:
            spread = z * 0.16
            out.append(([(0.06, w - 1.02, z), (0.05, w - 1.02 - 0.48 * l, z + spread), (-0.03, w - 1.02 - 0.82 * l, z + spread * 1.6), (-0.14, w - 1.02 - 1.1 * l, z + spread * 1.8)], [0.175, 0.165, 0.15, 0.125]))
    if grip:
        out.append(([(-0.1, w - 0.3, 0.36), (-0.42, w - 0.66, 0.66), (-0.72, w - 1.02, 0.58), (-0.88, w - 1.3, 0.4)], [0.21, 0.2, 0.175, 0.145]))
    else:
        out.append(([(-0.06, w - 0.28, 0.34), (-0.14, w - 0.62, 0.74), (-0.2, w - 0.98, 0.93), (-0.24, w - 1.32, 1.0)], [0.21, 0.19, 0.17, 0.135]))
    return out


def hand(q, grip):
    w = -WRIST
    d = box(q, (0.03, w - 0.62, 0.02), (0.21, 0.52, 0.5), 0.2)
    d = smin(d, ell(q, (-0.12, w - 0.55, 0.36), (0.2, 0.42, 0.22)), 0.12)
    d = smin(d, ell(q, (-0.12, w - 0.6, -0.3), (0.17, 0.44, 0.2)), 0.12)
    f = None
    for pts, r in fingers(grip):
        e = chain(q, pts, r, 0.06)
        # Knuckles.
        for k in (1, 2):
            e = smin(e, length(q - V(*pts[k])) - r[k] * 1.06, 0.05)
        if len(pts) and pts is not None:
            f = e if f is None else smin(f, e, 0.025)
    d = smin(d, f, 0.09)
    for z in (0.42, 0.145, -0.13, -0.39):
        d = smin(d, length(q - V(0.16, w - 1.0, z)) - 0.1, 0.12)
    return d


def arm_color(skin, grip):
    def f(q, n):
        c = paint(len(q), skin)
        warm = rgb(0xd9543c)
        c = over(c, warm, 0.24 * np.exp(-length(q - V(0.05, -3.05, -0.55)) ** 2 / 0.16))
        for pts, r in fingers(grip):
            for k in (0, 1, 2):
                c = over(c, warm, (0.16, 0.2, 0.14)[k] * np.exp(-length(q - V(*pts[k])) ** 2 / 0.05))
            # Nail: on the back of the last joint.
            a, b = V(*pts[2]), V(*pts[3])
            t = (b - a) / np.linalg.norm(b - a)
            thumb = pts is not None and r[0] > 0.2
            back = V(0.75, 0, 0.65) if thumb else V(1, 0, 0)
            if grip and not thumb:
                back = V(-0.8, -0.5, 0)
            if grip and thumb:
                back = V(-0.55, 0.25, 0.8)
            back = back - t * (back @ t)
            back /= np.linalg.norm(back)
            sidew = np.cross(back, t)
            v = q - b
            nail = np.sqrt((v @ sidew / 0.085) ** 2 + ((v @ t - 0.005) / 0.12) ** 2)
            on = (n @ back > 0.35) * step(0.4, 0.3, length(v))
            c = over(c, rgb(skin) * 0.8, step(1.2, 1.02, nail) * on * 0.6)
            c = over(c, 0xf7c9ab, step(1.0, 0.88, nail) * on)
        return c
    return f


def watch(q):
    c = (0, -5.05, 0.02)
    band = np.sqrt((np.sqrt((q[:, 0] / 1.0) ** 2 + ((q[:, 2] - 0.02) / 1.12) ** 2) - 0.385) ** 2 * 1.0 + 1e-9)
    d = np.maximum(band - 0.055, np.abs(q[:, 1] - c[1]) - 0.15)
    d = d - 0.02
    m = rot('z', np.pi / 2)
    dial = np.maximum(np.sqrt((q[:, 1] - c[1]) ** 2 + (q[:, 2] - 0.02) ** 2) - 0.29, np.abs(q[:, 0] - 0.5) - 0.06) - 0.025
    return smin(d, dial, 0.03)


def watch_color(q, n):
    c = paint(len(q), 0x2a2d38)
    r = np.sqrt((q[:, 1] + 5.05) ** 2 + (q[:, 2] - 0.02) ** 2)
    on = q[:, 0] > 0.46
    c = over(c, 0xd5dae2, on * step(0.34, 0.33, r))
    c = over(c, 0xfbf6ea, on * step(0.245, 0.235, r) * (q[:, 0] > 0.55))
    y, z = q[:, 1] + 5.05, q[:, 2] - 0.02
    hands = ((np.abs(z) < 0.02) & (y > 0) & (y < 0.19)) | ((np.abs(y) < 0.022) & (z > 0) & (z < 0.14))
    return over(c, 0x24365e, hands & on)


# --------------------------------------------------------------------------- clothes

def torso(p):
    """The trunk under the clothes: a sturdy man with a bit of a belly."""
    d = ell(p, (0, 12.75, -0.12), (1.98, 1.95, 1.27))
    d = smin(d, ell(p, (0, 10.9, 0.14), (1.52, 1.75, 1.32)), 0.6)
    d = smin(d, ell(p, (0, 9.35, -0.1), (1.5, 1.05, 1.16)), 0.5)
    a = np.abs(p * V(1, 0, 0)) + p * V(0, 1, 1)
    # Chest, shoulder blades, shoulders and the slope of the neck.
    d = smin(d, ell(a, (0.82, 13.15, 0.72), (0.85, 0.72, 0.52)), 0.4)
    d = smin(d, ell(a, (0.95, 13.2, -0.95), (0.72, 0.95, 0.4)), 0.4)
    d = smin(d, cap(a, (0, 14.1, -0.15), (1.75, 14.0, -0.12), 0.8, 0.72), 0.4)
    d = smin(d, cap(a, (0.2, 15.0, -0.32), (1.75, 14.35, -0.16), 0.52, 0.5), 0.45)
    return d


def sleeve(q, r=0.0):
    d = chain(q, [(-0.15, 0.05, 0), (0.0, -0.5, 0), (0.02, -1.85, 0)], [0.8 + r, 0.8 + r, 0.8 + r])
    return d


def torso_lines():
    """Folds that run from the armpits, over the chest and the back."""
    def world(s, pts):
        return [tuple(v) for v in arm_frame(s)[1](np.array(pts, np.float32))]

    lines = []
    for s in (-1, 1):
        # Folds that run from the armpit, across the sleeve and over the back.
        for z in (1, -1):
            lines += [
                ([(s * 1.9, 13.3, z * 0.9), (s * 1.35, 12.9, z * 1.3), (s * 0.8, 12.75, z * 1.4)], 0.13),
                ([(s * 1.85, 12.9, z * 0.7), (s * 1.6, 12.2, z * 1.1), (s * 1.2, 11.8, z * 1.3)], 0.14),
                ([(s * 2.0, 12.6, z * 0.2), (s * 1.8, 11.8, z * 0.5), (s * 1.6, 11.3, z * 0.9)], 0.12),
            ]
            lines += [(world(s, [(-0.7, -0.75, z * 0.3), (-0.2, -0.95, z * 0.8), (0.4, -0.7, z * 0.75)]), 0.12), (world(s, [(-0.75, -1.15, z * 0.1), (-0.3, -1.4, z * 0.75), (0.35, -1.45, z * 0.75)]), 0.11)]
        lines += [(world(s, [(0.5, -0.4, 0.6), (0.85, -0.75, 0), (0.6, -1.1, -0.6)]), 0.12)]
    return lines


def shirt():
    def base(p):
        d = torso(p) - 0.07
        for s in (-1, 1):
            q = arm_frame(s)[0](p)
            d = smin(d, sleeve(q), 0.45)
        return d

    g = folds(base, torso_lines(), 0.26)

    def f(p):
        d = g(p)
        for s in (-1, 1):
            q = arm_frame(s)[0](p)
            r = np.sqrt((q[:, 0] - 0.02) ** 2 + q[:, 2] ** 2)
            tube = r - 0.8
            # Turned-up hem, open below.
            hem = smax(tube - 0.09, np.abs(q[:, 1] + 1.85) - 0.24, 0.07)
            on_arm = step(-1.6, -1.2, q[:, 0])
            d = np.where(on_arm > 0, smin(d, hem, 0.03), d)
            cut = -(q[:, 1] + 2.07)
            d = np.where(q[:, 0] > -1.3, smax(d, np.where(r < 1.5, cut, -9), 0.04), d)
            d = np.where(q[:, 1] < -1.2, np.maximum(d, -np.maximum(r - 0.7, q[:, 1] + 1.6)), d)
        # Round collar.
        c = V(0, 14.98, -0.2)
        m = rot('x', -0.32)
        q = (p - c) @ m.T
        rr = np.sqrt((q[:, 0] / 1.12) ** 2 + q[:, 2] ** 2)
        d = smax(d, -np.maximum(rr - 0.86, -(q[:, 1] + 0.3)), 0.05)
        collar = np.sqrt((np.maximum(np.abs(rr - 0.92) - 0.02, 0)) ** 2 + (np.maximum(np.abs(q[:, 1]) - 0.1, 0)) ** 2) - 0.085
        return smin(d, collar, 0.05)
    return f


def shirt_color(main, trim):
    def f(p, n):
        c = paint(len(p), main)
        q = (p - V(0, 14.98, -0.2)) @ rot('x', -0.32).T
        rr = np.sqrt((q[:, 0] / 1.12) ** 2 + q[:, 2] ** 2)
        c = over(c, trim, step(0.2, 0.17, np.abs(q[:, 1])) * step(1.08, 1.04, rr))
        for s in (-1, 1):
            a = arm_frame(s)[0](p)
            r = np.sqrt(a[:, 0] ** 2 + a[:, 2] ** 2)
            c = over(c, rgb(main) * 0.6, np.exp(-((a[:, 1] + 1.6) / 0.03) ** 2) * (r < 1.1))
        return c
    return f


def leg_path(s):
    return [(s * 0.8, 9.1, -0.05), (s * 1.02, KNEE, 0.06), (s * 1.16, ANKLE + 0.35, -0.08)]


def strap(s):
    """Over the shoulder from the bib, crossing behind."""
    return curve([(s * 0.88, 13.25, 1.4), (s * 1.0, 14.35, 0.95), (s * 1.02, 14.95, -0.1), (s * 0.7, 14.2, -1.2), (0, 12.75, -1.45), (-s * 0.75, 11.4, -1.35)], 8)


def legs(p):
    """Trousers on their wearer, up to the waist."""
    d = None
    for s in (-1, 1):
        a, b, c = leg_path(s)
        e = chain(p, [a, b, c], [1.0, 0.72, 0.66], 0.25)
        e = smin(e, ell(p, (s * 0.86, 7.7, 0.1), (0.92, 1.6, 0.98)), 0.3)
        e = smin(e, ell(p, (s * 1.08, 3.4, -0.22), (0.7, 1.1, 0.74)), 0.3)
        d = e if d is None else smin(d, e, 0.3)
    seat = ell(p, (0, 9.6, -0.08), (1.62, 1.35, 1.3))
    a = np.abs(p * V(1, 0, 0)) + p * V(0, 1, 1)
    seat = smin(seat, ell(a, (0.72, 8.95, -0.72), (0.78, 0.8, 0.62)), 0.35)
    d = smin(d, seat, 0.45)
    return smin(d, smax(torso(p) - 0.17, p[:, 1] - 11.6, 0.1), 0.25)


def leg_lines():
    """Folds of a pair of trousers."""
    lines = []
    for s in (-1, 1):
        for z in (1, -1):
            lines += [
                # From the crotch across the thigh.
                ([(s * 0.12, 8.35, z * 0.8), (s * 0.8, 8.15, z * 1.15), (s * 1.5, 8.5, z * 0.9)], 0.13),
                ([(s * 0.15, 8.0, z * 0.6), (s * 0.7, 7.6, z * 1.05), (s * 1.35, 7.6, z * 0.95)], 0.13),
                # At the knee.
                ([(s * 0.35, 5.6, z * 0.6), (s * 1.0, 5.75, z * 0.9), (s * 1.7, 5.45, z * 0.5)], 0.12),
                ([(s * 0.3, 4.2, z * 0.5), (s * 1.0, 4.0, z * 0.85), (s * 1.7, 4.3, z * 0.4)], 0.13),
                # Heaped up over the boots.
                ([(s * 0.35, 2.55, z * 0.5), (s * 1.05, 2.35, z * 0.8), (s * 1.75, 2.65, z * 0.4)], 0.14),
                ([(s * 0.35, 1.95, z * 0.4), (s * 1.1, 2.05, z * 0.8), (s * 1.75, 1.85, z * 0.4)], 0.14),
            ]
        lines += [
            ([(s * 0.35, 5.1, -0.55), (s * 1.0, 4.9, -0.8), (s * 1.7, 5.1, -0.4)], 0.14),
            ([(s * 1.7, 7.0, 0.5), (s * 1.75, 6.4, 0.1), (s * 1.6, 5.9, -0.4)], 0.11),
            ([(s * 1.55, 10.6, 0.7), (s * 1.7, 10.0, 0.3), (s * 1.75, 9.4, 0.5)], 0.11),
            ([(s * 0.95, 3.4, 0.9), (s * 0.7, 3.0, 0.8), (s * 0.5, 2.7, 0.5)], 0.1),
        ]
    return lines


def dungarees():
    g = folds(legs, leg_lines(), 0.24)
    straps = [strap(s) for s in (-1, 1)]

    def f(p):
        d = g(p)
        body = torso(p) - 0.07
        # Waistband and bib with their hems.
        front = -(p[:, 2] - 0.3)
        bib = box(np.stack([p[:, 0] / (1.32 - 0.13 * (p[:, 1] - 11.3)), p[:, 1], p[:, 0] * 0], -1), (0, 12.2, 0), (1.0, 1.28, 1), 0.16)
        bib = np.maximum(bib, front)
        d = smin(d, smax(body - 0.15, bib, 0.06), 0.06)
        d = np.minimum(d, smax(body - 0.2, np.maximum(np.maximum(bib, -bib - 0.17), 12.0 - p[:, 1]), 0.04))
        d = np.minimum(d, smax(d - 0.05, np.abs(p[:, 1] - 11.4) - 0.17, 0.04))
        for c in straps:
            m = p[:, 1] > 11.2
            if m.any():
                w = chain(p[m], c, np.full(len(c), 0.27))
                d[m] = np.minimum(d[m], smax(body[m] - 0.19, w, 0.05))
        # Pockets: bib, hips, behind; patches on the knees.
        def pocket(cx, cy, w, h, t, sign=1, r=0.12):
            q = np.stack([p[:, 0] - cx, p[:, 1] - cy, p[:, 0] * 0], -1)
            reg = box(q, (0, 0, 0), (w, h, 1), r)
            return smax(d - t, np.maximum(reg, -sign * p[:, 2] + 0.2), 0.03)
        extra = [pocket(0, 12.25, 0.62, 0.5, 0.075)]
        for s in (-1, 1):
            extra += [pocket(s * 0.8, 9.05, 0.5, 0.62, 0.075, -1), pocket(s * 1.03, 4.95, 0.56, 0.82, 0.07, 1, 0.2)]
        for e in extra:
            d = np.minimum(d, e)
        # Seams down the sides, slanted pockets on the hips.
        for s in (-1, 1):
            hip = chain(p, curve([(s * 0.75, 11.05, 1.35), (s * 1.15, 10.45, 1.25), (s * 1.75, 10.2, 0.55)], 5), np.full(11, 0.04))
            d = smax(d, -hip, 0.05)
        d = d + 0.05 * np.exp(-(p[:, 0] / 0.045) ** 2) * step(8.2, 8.6, p[:, 1]) * step(11.2, 11.0, p[:, 1])
        # Hem, open over the boot.
        a = p[:, 1] - 1.32
        low = p[:, 1] < 2.0
        if low.any():
            q = p[low]
            x = np.abs(q[:, 0]) - 1.16
            r = np.sqrt(x * x + (q[:, 2] + 0.06) ** 2)
            e = smin(d[low], smax(r - 0.84, np.abs(q[:, 1] - 1.42) - 0.16, 0.08), 0.06)
            e = smax(e, 1.25 - q[:, 1], 0.05)
            d[low] = smax(e, -np.maximum(r - 0.7, q[:, 1] - 1.6), 0.04)
        return d
    return f


def dungarees_color(main):
    def f(p, n):
        c = paint(len(p), main)
        x, y, z = np.abs(p[:, 0]), p[:, 1], p[:, 2]
        dark = rgb(main) * V(0.72, 0.66, 0.66)
        light = rgb(0xffc48a)
        # Worn lighter on the knees and the thighs, dirty at the hem.
        c = over(c, 0xff9a5a, 0.35 * np.exp(-((x - 1.0) ** 2 + ((y - 7.2) / 2) ** 2) / 0.3) * (z > 0.4))

        def rect(cx, cy, w, h, sign, r=0.12, fill=0.0):
            nonlocal c
            q = np.stack([x - cx, y - cy, x * 0], -1)
            d = box(q, (0, 0, 0), (w, h, 1), r)
            on = (sign * z > 0.3)
            c = over(c, dark, fill * (d < 0) * on)
            dash = (np.sin((q[:, 0] + q[:, 1]) * 26) > -0.35)
            c = over(c, light, (np.abs(d + 0.085) < 0.017) * dash * on * 0.9)
            c = over(c, dark, np.exp(-(d / 0.03) ** 2) * on * 0.6)
        rect(0, 12.25, 0.62, 0.5, 1, fill=0.25)
        rect(0.8, 9.05, 0.5, 0.62, -1, fill=0.2)
        rect(1.03, 4.95, 0.56, 0.82, 1, 0.2, fill=0.55)
        for h in (11.27, 11.53):
            c = over(c, light, (np.abs(y - h) < 0.017) * (np.sin(np.arctan2(p[:, 0], z) * 36) > -0.35) * 0.9)
        c = over(c, light, (np.abs(y - 1.52) < 0.017) * (np.sin(np.arctan2(x - 1.16, z) * 22) > -0.35) * 0.9)
        # Fly and side seams.
        c = over(c, dark, np.exp(-(p[:, 0] / 0.03) ** 2) * (y < 11.2) * (y > 8.3) * 0.5)
        # Oil.
        for cx, cy, cz, r in ((-1.3, 7.0, 0.8, 0.3), (0.75, 6.4, 0.95, 0.2), (1.35, 9.6, 1.1, 0.24)):
            v = p - V(cx, cy, cz)
            w = length(v) + 0.07 * np.sin(p[:, 0] * 17) + 0.06 * np.sin(p[:, 1] * 21)
            c = over(c, 0x3a2a2a, 0.5 * step(r, r * 0.5, w))
        return c
    return f


def buckles(p):
    d = np.full(len(p), 9.0, np.float32)
    body = torso(p) - 0.07
    for s in (-1, 1):
        q = p - V(s * 0.9, 13.12, 0)
        plate = box(np.stack([q[:, 0], q[:, 1], q[:, 0] * 0], -1), (0, 0, 0), (0.27, 0.2, 1), 0.08)
        hole = box(np.stack([q[:, 0], q[:, 1], q[:, 0] * 0], -1), (0, 0, 0), (0.17, 0.09, 1), 0.04)
        frame = np.maximum(np.maximum(plate, -hole), -p[:, 2])
        d = np.minimum(d, smax(np.abs(body - 0.27) - 0.06, frame, 0.03))
        d = np.minimum(d, np.maximum(np.maximum(np.sqrt(q[:, 0] ** 2 + (q[:, 1] + 0.34) ** 2) - 0.12, -p[:, 2]), np.abs(body - 0.27) - 0.06) - 0.015)
        # Rivets at the hips.
        for x, y in ((0.75, 11.05), (1.5, 11.4)):
            d = np.minimum(d, np.maximum(np.sqrt((p[:, 0] - s * x) ** 2 + (p[:, 1] - y) ** 2) - 0.09, np.maximum(np.abs(body - 0.3) - 0.07, -p[:, 2])) - 0.01)
    return d


def boots(p):
    d = None
    for s in (-1, 1):
        q = (p - V(s * 1.16, 0, -0.08)) @ rot('y', s * 0.16)
        x, y, z = q[:, 0], q[:, 1], q[:, 2]
        # Outline of the sole: heel, waist and a broad toe.
        w = 0.5 + 0.14 * step(0.1, 1.1, z) - 0.05 * np.exp(-((z - 0.2) / 0.4) ** 2)
        lx = np.abs(x - 0.03) / w
        front = np.sqrt(lx ** 2 + (np.maximum(z - 1.05, 0) / 0.82) ** 2)
        back = np.sqrt(lx ** 2 + (np.maximum(-z - 0.05, 0) / 0.6) ** 2)
        out = (np.maximum(front, back) - 1) * 0.55
        sole = smax(out - 0.04, np.abs(y - 0.17) - 0.17, 0.06)
        arch = np.maximum(np.maximum(y - 0.12, -(z - 0.02)), z - 0.42)
        sole = smax(sole, -np.maximum(np.maximum(y - 0.11, 0.05 - z), z - 0.4), 0.04)
        sole = sole + 0.022 * (np.abs(y - 0.24) < 0.03)
        # Upper: foot, toe cap and shaft.
        top = 1.35 - 0.62 * step(0.1, 1.2, z) - 0.32 * np.maximum(z - 1.2, 0) ** 2
        u = chain(q, [(0.02, 0.42, -0.1), (0.03, 0.44, 0.7), (0.05, 0.4, 1.3)], [0.52, 0.52, 0.5])
        u = smin(u, cap(q, (0, 0.7, -0.02), (0, 1.9, -0.02), 0.56, 0.62), 0.45)
        u = smin(u, ell(q, (0.05, 0.42, 1.32), (0.58, 0.46, 0.52)), 0.1)
        u = np.maximum(u, 0.25 - y)
        capline = np.abs(length(q - V(0.05, 0.2, 2.35)) - 1.3)
        u = u + 0.03 * np.exp(-(capline / 0.03) ** 2)
        # Tongue and laces.
        for k in range(4):
            c = (0.02, 0.98 + 0.17 * k, 0.88 - 0.17 * k)
            u = smin(u, chain(q, [(-0.3, c[1] - 0.08, c[2] - 0.12), (0, c[1] + 0.04, c[2] + 0.02), (0.32, c[1] + 0.02, c[2] - 0.12)], [0.045, 0.05, 0.045]), 0.02)
        e = np.minimum(sole, u)
        d = e if d is None else np.minimum(d, e)
    return d


def boots_color(leather, sole):
    def f(p, n):
        s = np.where(p[:, 0] > 0, 1, -1)
        c = paint(len(p), leather)
        lace = np.zeros(len(p), bool)
        for t in (-1, 1):
            m = s == t
            q = (p[m] - V(t * 1.16, 0, -0.08)) @ rot('y', t * 0.16)
            col = c[m]
            cap_d = length(q - V(0.05, 0.2, 2.35))
            col = over(col, rgb(leather) * 1.35, 0.5 * step(1.3, 1.26, cap_d))
            for k in range(4):
                a = (0.02, 0.98 + 0.17 * k, 0.88 - 0.17 * k)
                l = chain(q, [(-0.3, a[1] - 0.08, a[2] - 0.12), (0, a[1] + 0.04, a[2] + 0.02), (0.32, a[1] + 0.02, a[2] - 0.12)], [0.045, 0.05, 0.045])
                col = over(col, 0xf2c14a, step(0.03, 0.01, l))
            col = over(col, sole, step(0.36, 0.33, q[:, 1]))
            col = over(col, rgb(sole) * 0.55, step(0.13, 0.09, q[:, 1]))
            c[m] = col
        return c
    return f


def rag(p):
    """A rag hanging out of the back pocket."""
    x, y, z = p[:, 0] - 0.8, p[:, 1], p[:, 2]
    back = -1.46 - 0.13 * np.sin(x * 9 + 0.6) * step(9.8, 8.8, y) - 0.12 * step(9.7, 9.0, y) + 0.1 * step(8.9, 8.1, y)
    d = np.abs(z - back) * 0.7 - 0.05
    edge = np.maximum(np.abs(x + 0.05 * (y - 9)) - 0.33 - 0.09 * (9.6 - y), np.maximum(8.05 + 0.35 * np.abs(x) - y, y - 9.75))
    return smax(d, edge, 0.05)


def rag_color(c):
    def f(p, n):
        dots = np.hypot((p[:, 0] * 5 + np.floor(p[:, 1] * 5) * 0.5) % 1 - 0.5, (p[:, 1] * 5) % 1 - 0.5) < 0.2
        return over(paint(len(p), c), 0xfbf0e4, 0.9 * dots)
    return f


def plain(c, top=0.0):
    return lambda p, n: over(paint(len(p), c), 0xffffff, top * step(0.2, 1, n[:, 1]))


def bigger_head(p):
    """Cartoon heads are a little too big for their bodies."""
    k = 1 + 0.13 * step(15.1, 16.3, p[:, 1])[:, None]
    o = V(0, 15.9, -0.1)
    out = o + (p - o) * k
    out[:, 1] -= 0.3 * step(15.0, 16.2, p[:, 1])
    return out


def mechanic():
    skin, grey, orange, navy, teal = 0xefb288, 0xb9bcc4, 0xee6a2c, 0x274069, 0x34838b
    head = only('head')
    H = HEAD
    parts = [
        Part('face', face, (-1.75, 14.35, -1.75), (1.75, 18.9, 2.1), 0.03, face_color(skin, 0x8d8f98), head_weights, 2100,
             hidden=lambda p: (cap_line(p - HEAD) > 0.3) & (skull(p - HEAD) < 0.1)),
        Part('eyes', eyes, (-0.9, H[1] - 0.4, 0.6), (0.9, H[1] + 0.45, 1.5), 0.025, eye_color(0x3f7fb0), head, 180, 0.35,
             hidden=lambda p: p[:, 2] < HEAD[2] + EYE[2] + 0.02),
        Part('hair', hair_under_cap, (-1.6, 15.9, -1.9), (1.6, 18.2, 0.8), 0.03, hair_color(grey), head, 600,
             hidden=lambda p: (skull(p - HEAD) < 0.02) & (p[:, 1] > HEAD[1] - 0.3)),
        Part('moustache', moustache, (-1.1, 16.1, 0.9), (1.1, 17.1, 1.8), 0.02, hair_color(0xc9ccd3), head, 380),
        Part('brows', brows, (-1.2, 17.5, 0.8), (1.2, 18.2, 1.7), 0.02, hair_color(0xa9acb6), head, 150),
        Part('cap', cap_crown, (-1.6, 17.4, -1.95), (1.6, 19.4, 1.7), 0.03, crown_color(navy, 0xf0642d), head, 620, 0.04,
             hidden=lambda p: ell(p - HEAD, (0, 0.45, -0.16), (1.31, 1.18, 1.51)) < 0),
        Part('peak', cap_peak, (-1.35, 17.0, 0.8), (1.35, 18.5, 2.7), 0.025, plain(0xe8602b), head, 260, 0.04),
        Part('shirt', shirt(), (-4.1, 10.9, -1.9), (4.1, 15.6, 1.9), 0.045, shirt_color(teal, 0x2a6a72), torso_weights, 1800,
             hidden=lambda p: p[:, 1] < 11.1),
        Part('dungarees', dungarees(), (-2.3, 1.1, -1.9), (2.3, 15.3, 2.0), 0.045, dungarees_color(orange), leg_weights, 2500),
        Part('buckles', buckles, (-1.8, 10.8, 0.6), (1.8, 13.6, 2.0), 0.025, plain(0xffcf4a, 0.3), only('chest'), 260, 0.35),
        Part('boots', boots, (-2.2, -0.05, -1.0), (2.2, 2.0, 2.2), 0.035, boots_color(0x5b4033, 0x2c2a30), leg_weights, 1000, 0.06,
             hidden=lambda p: p[:, 1] > 1.85),
        Part('rag', rag, (0.2, 7.9, -1.95), (1.5, 9.9, -1.1), 0.03, rag_color(0xc23a34), only('hips'), 100),
    ]
    for part in parts:
        part.line = {'face': 0.55, 'eyes': 0, 'brows': 0, 'moustache': 0.6, 'hair': 0.8, 'buckles': 0.5, 'rag': 0.7}.get(part.name, 1)
    for part in parts[:7]:
        part.place = bigger_head
    for s in (-1, 1):
        grip = s > 0
        to_world = arm_frame(s)[1]
        flip = s
        parts.append(Part(f'arm{int(grip)}', arm(grip), (-1.2, -7.9, -0.85), (0.9, -1.5, 1.25), 0.03, arm_color(skin, grip), lambda q, s=s: arm_weights(q * V(s, 1, 1), s), 1300, line=0.75, place=to_world))
    parts.append(Part('watch', watch, (-0.6, -5.5, -0.65), (0.7, -4.6, 0.65), 0.02, watch_color, lambda q: arm_weights(q * V(-1, 1, 1), -1), 240, 0.2, place=arm_frame(-1)[1]))
    return parts

