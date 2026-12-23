"""Hair, hats and clothes for the people of the levels (cast.py), all on the standing body of person.py.

They are small on screen, so pockets, belts and harnesses are no parts of their own: a Detail raises
the cloth a little where it lies and gives it another colour.
"""
from dataclasses import dataclass
from typing import Callable

import numpy as np

import person as P
from person import HEAD, over, paint, rgb
from sdf import V, box, cap, chain, curve, ell, folds, length, onto, rot, smax, smin, step


def mirror(p):
    return np.abs(p * V(1, 0, 0)) + p * V(0, 1, 1)


# --------------------------------------------------------------------------- face

MOUTH = (0, -0.97, 1.3)


def face(age=0.0, brow=0.6, adam=0.6, lips=0.0, shout=False):
    def bare(p):
        d = P.bare_face(p, brow, adam, lips)
        if shout:
            h = p - HEAD
            t = np.linspace(0, 2 * np.pi, 13)
            rim = [(0.35 * np.cos(a), MOUTH[1] + 0.25 * np.sin(a), 1.33 - 1.5 * (0.35 * np.cos(a)) ** 2 + 0.07 * np.sin(a)) for a in t]
            d = smin(d, chain(h, rim, np.full(13, 0.075 + lips * 0.6)), 0.08)
            d = smax(d, -ell(h, MOUTH, (0.31, 0.21, 0.42)), 0.04)
        return d
    return P.wrinkles(bare) if age > 0.5 else bare


def face_color(skin, lip=0xb4513f, stubble=None, shout=False, lashes=0.0, freckles=False):
    base = rgb(skin)
    warm = base * V(1.02, 0.66, 0.6) + V(0.05, 0.0, 0.0)

    def f(p, n):
        h = p - HEAD
        x, y, z = np.abs(h[:, 0]), h[:, 1], h[:, 2]
        c = paint(len(p), skin)

        def blob(cx, cy, cz, r, k):
            return k * np.exp(-((x - cx) ** 2 + (y - cy) ** 2 + (z - cz) ** 2) / r ** 2)

        c = over(c, warm, blob(0.7, -0.42, 1.05, 0.34, 0.6) + blob(0, -0.45, 1.7, 0.3, 0.5) + blob(1.35, 0, -0.1, 0.42, 0.5))
        c = over(c, base * 0.72, blob(0.47, 0.25, 1.15, 0.2, 0.35))
        if stubble is not None:
            jaw = step(-0.52, -0.85, y - 0.45 * (x - 0.4) * (x > 0.4)) * step(-1.95, -1.5, y) * step(-0.7, 0.5, z)
            c = over(c, stubble, 0.34 * jaw)
        if freckles:
            dots = np.sin(h[:, 0] * 41 + 3 * np.sin(y * 23)) * np.sin(y * 37 + 2 * np.sin(h[:, 0] * 29))
            c = over(c, base * V(0.75, 0.55, 0.45), 0.55 * step(0.55, 0.85, dots) * np.clip(blob(0.55, -0.3, 1.2, 0.42, 1.4), 0, 1))
        if shout:
            r = np.sqrt((x / 0.39) ** 2 + ((y - MOUTH[1]) / 0.29) ** 2)
            c = over(c, lip, (0.8 if lashes else 0.35) * step(1.22, 1.05, r) * step(0.8, 1.0, z))
            inside = step(0.83, 0.77, r) * step(0.8, 1.0, z)
            c = over(c, 0x4a1218, inside)
            c = over(c, 0xf4ece0, inside * step(-0.89, -0.87, y) * step(0.72, 0.66, r))
            c = over(c, 0xd9615f, inside * step(-1.06, -1.1, y))
        else:
            lips = np.exp(-((y + 0.97 - 0.5 * x * x) / 0.085) ** 2) * step(0.47, 0.32, x) * step(0.95, 1.15, z)
            c = over(c, lip, (0.8 if lashes else 0.5) * lips)
            c = over(c, 0x5a1f1c, 0.9 * np.exp(-((y + 0.865 - 0.45 * x * x) / 0.032) ** 2) * step(0.52, 0.42, x) * step(0.95, 1.1, z))
        e = np.stack([x, y, z], -1) - P.EYE
        r, arc = length(e), e[:, 1] + 1.6 * e[:, 0] ** 2 + 0.05 * e[:, 0]
        lash = step(0.45 + 0.05 * lashes, 0.415, r) * step(0.27 + 0.07 * lashes, 0.22, arc) * step(0.15, 0.18, arc) * step(0.05, 0.12, e[:, 2]) * step(0.4, 0.34, e[:, 0])
        return over(c, 0x2a1a1a, lash)
    return f


def brows(weight=0.0):
    return lambda p: P.brows(p) - weight


def glasses(p):
    h = mirror(p - HEAD)
    a = np.linspace(0, 2 * np.pi, 15)
    rim = [(0.52 + 0.4 * np.cos(t), 0.02 + 0.33 * np.sin(t), 1.55 - 0.42 * (0.52 + 0.4 * np.cos(t)) ** 2) for t in a]
    d = chain(h, rim, np.full(15, 0.05))
    d = np.minimum(d, chain(h, [(0, 0.1, 1.6), (0.14, 0.1, 1.55)], [0.05, 0.05]))
    return np.minimum(d, chain(h, [(0.9, 0.08, 1.2), (1.24, 0.12, 0.7), (1.33, 0.1, -0.1)], [0.05, 0.05, 0.05]))


# --------------------------------------------------------------------------- hair

def lengthwise(h, k=26, amp=0.035):
    az = np.arctan2(h[:, 0], h[:, 2])
    return amp * np.sin(az * k + 2.5 * h[:, 1]) + 0.5 * amp * np.sin(az * k * 1.7 - 4 * h[:, 1])


def scalp(h, r, front=0.95, nape=-0.95, side=-0.35):
    """Hair close to the head: over the ears, down to the nape, with sideburns."""
    d = P.skull(h, r)
    d = smin(d, ell(h, (0, -0.35, -0.75), (0.98, 0.75, 0.78)) + 0.1 - r, 0.2)
    x, y, z = np.abs(h[:, 0]), h[:, 1], h[:, 2]
    edge = np.where(z < -0.34, nape - y, np.where(z < 0.12, 0.42 - y, side - y))
    d = smax(d, edge, 0.08)
    line = front - 0.25 * (x > 0.75) * (x - 0.75) * 2 + 0.06 * np.sin(x * 7)
    return smax(d, smin(z - 0.4 - 0.12 * y, line - y, 0.2), 0.06)


def locks(h, rows, k=0.05):
    return P.strands(h, rows, k)


def crop(h):
    """Short, combed over from a parting."""
    d = scalp(h, 0.13) - lengthwise(h)
    d = smin(d, smax(ell(h, (0.05, 1.05, -0.05), (1.12, 0.92, 1.42)), 0.8 - h[:, 1], 0.2) - lengthwise(h, 18, 0.04), 0.15)
    rows = [([(0.75 - 0.32 * i, 1.72 - 0.05 * i, 0.25), (0.45 - 0.36 * i, 1.78 - 0.07 * i, 0.95), (0.05 - 0.36 * i, 1.35 - 0.1 * i, 1.38 - 0.08 * i * i), (-0.35 - 0.26 * i, 0.98 - 0.08 * i, 1.22 - 0.12 * i)], 0.3) for i in range(4)]
    rows += [([(0.8, 1.7, 0.2), (1.02, 1.4, 0.6), (1.1, 0.95, 0.72)], 0.24)]
    return smin(d, locks(h, rows), 0.06)


def quiff(h):
    """Swept up and back from the forehead."""
    d = scalp(h, 0.1) - lengthwise(h, 30, 0.025)
    rows = [([(x, 0.98 - 0.12 * abs(x), 1.16 - 0.2 * abs(x)), (x * 1.05, 1.42, 1.36 - 0.25 * abs(x)), (x * 1.0, 1.8 - 0.1 * abs(x) + 0.12 * x, 0.85), (x * 0.85, 1.78, -0.3)], 0.3) for x in (-0.72, -0.36, 0, 0.36, 0.72)]
    return smin(d, locks(h, rows, 0.08), 0.08)


def curls(h, size=0.3, r=0.12):
    """Tight curls all over."""
    k = np.arange(120) + 0.5
    y = 1 - 2 * k / 120
    a = k * 2.399963
    at = np.stack([np.cos(a) * np.sqrt(1 - y * y) * (1.2 + r), 0.42 + y * (1.28 + r), np.sin(a) * np.sqrt(1 - y * y) * (1.4 + r) - 0.18], -1)
    keep = ((at[:, 2] < 0.5) | (at[:, 1] > 1.12)) & ((at[:, 1] > 0.5) | (at[:, 2] < -0.42)) & (at[:, 1] > -0.55)
    d = scalp(h, r)
    for c in at[keep]:
        d = smin(d, length(h - V(*c)) - size, 0.06)
    return d


def buzz(h):
    return scalp(h, 0.06, 1.0)


def rim(h):
    """What is left round a bald head."""
    d = scalp(h, 0.17) - lengthwise(h, 20, 0.05)
    return smax(d, smin(h[:, 1] - 0.62, h[:, 2] - 0.2, 0.2), 0.1)


def pulled(h):
    """Combed straight back."""
    d = scalp(h, 0.1, 1.0) - 0.022 * np.sin(np.arctan2(h[:, 0], h[:, 1] - 0.2) * 24)
    rows = [([(x * 0.1 + 0.25, 1.62, 0.8), (x * 0.62 + 0.12, 1.3, 1.08), (x * 1.1, 0.72, 0.78), (x * 1.2, 0.05, 0.42)], 0.17) for x in (-1, 1)]
    return smin(d, locks(h, rows), 0.08)


def ponytail(h):
    d = pulled(h)
    tail = curve([(0, 1.0, -1.5), (0, 1.3, -2.15), (0.05, 0.6, -2.6), (0.12, -0.6, -2.5), (0.1, -1.7, -2.05)], 5)
    t = np.linspace(0, 1, len(tail))
    e = chain(h, tail, 0.2 + 0.36 * np.sin(np.pi * np.clip(t * 1.1, 0, 1)) ** 0.8) - 0.03 * np.sin(np.arctan2(h[:, 0], h[:, 2] + 2.4) * 9)
    return smin(d, e, 0.05)


def bun(h):
    d = pulled(h)
    q = h - V(0, 1.55, -1.25)
    ball = ell(q, (0, 0, 0), (0.68, 0.6, 0.62)) - 0.04 * np.sin(np.arctan2(q[:, 1], q[:, 0]) * 3 + 7 * length(q))
    return smin(d, ball, 0.05)


def bob(h, down=-1.25, fringe=True):
    """To the chin (or, with a lower `down`, the shoulders), with a fringe or a parting."""
    d = P.skull(h, 0.17)
    x, y, z = np.abs(h[:, 0]), h[:, 1], h[:, 2]
    fall = np.sqrt((x / (1.42 + 0.06 * np.minimum(y, 0))) ** 2 + ((z + 0.28) / 1.3) ** 2) - 1
    d = smin(d, np.maximum(np.maximum(fall * 1.3, y - 0.45), down + 0.12 * np.cos(np.arctan2(x, z) * 5) - y), 0.15)
    d = d - lengthwise(h, 22, 0.035)
    # Open round the face.
    d = smax(d, -np.maximum(smax(x - 1.02 - 0.05 * y, y - 0.72, 0.3), 0.25 - z), 0.1)
    d = smax(d, down - y, 0.12)
    rows = [([(x0, 1.7, 0.45), (x0 * 1.1, 1.4, 1.2 - 0.25 * abs(x0)), (x0 * 1.22 + 0.1, 0.72, 1.36 - 0.4 * abs(x0))], 0.27) for x0 in (-0.78, -0.42, -0.05, 0.32, 0.7)]
    if not fringe:
        rows = [([(0.22 + 0.1 * s, 1.72 - 0.14 * i, 0.35 + 0.3 * i), (0.22 + 0.55 * s, 1.5 - 0.14 * i, 0.68 + 0.24 * i), (0.05 + 1.02 * s, 0.95 - 0.1 * i, 0.72 + 0.14 * i), (1.24 * s, 0.1, 0.5 + 0.1 * i)], 0.2) for s in (-1, 1) for i in range(3)]
    return smin(d, locks(h, rows), 0.05)


def loose(h):
    return bob(h, -2.3, False)


def under(h):
    """What shows under a hat."""
    d = smin(P.skull(h, 0.1), ell(h, (0, -0.35, -0.75), (0.98, 0.75, 0.78)), 0.2) - lengthwise(h)
    y, z = h[:, 1], h[:, 2]
    d = smax(d, np.where(z < -0.34, -0.95 - y, np.where(z < 0.12, 0.42 - y, -0.35 - y)), 0.08)
    return smax(smax(d, z - 0.42 - 0.12 * y, 0.06), y - 0.8, 0.1)


def under_tail(h):
    """The same with a ponytail."""
    tail = curve([(0, 0.0, -1.4), (0, 0.05, -1.95), (0.05, -0.7, -2.2), (0.1, -1.8, -1.95)], 5)
    t = np.linspace(0, 1, len(tail))
    return smin(under(h), chain(h, tail, 0.16 + 0.32 * np.sin(np.pi * np.clip(t * 1.1, 0, 1)) ** 0.8), 0.05)


def hair_color(c, tie=None):
    def f(p, n):
        h = p - HEAD
        w = np.sin(np.arctan2(h[:, 0], h[:, 2]) * 26 + 2.5 * h[:, 1])
        col = over(paint(len(p), c), rgb(c) * 0.62, 0.3 - 0.3 * w)
        col = over(col, rgb(c) * 1.25 + 0.05, 0.5 * step(0.1, 0.9, n[:, 1]))
        if tie is not None:
            col = over(col, tie, step(0.42, 0.36, length(h - V(0, 1.12, -1.62))))
        return col
    return f


def beard(full=1.0, tache=True):
    """A full beard, trimmed or bushy."""
    def f(p):
        h = p - HEAD
        a = mirror(h)
        x, y, z = a[:, 0], a[:, 1], a[:, 2]
        d = ell(h, (0, -0.4, 0.3), (0.96, 1.12, 0.98))
        d = smin(d, ell(h, (0, -0.98, 0.28), (0.84, 0.55, 0.82)), 0.35)
        d = smin(d, ell(a, (0.6, -0.92, -0.05), (0.32, 0.42, 0.5)), 0.4)
        d = smin(d, ell(h, (0, -1.4, 0.86), (0.42, 0.3 + 0.25 * full, 0.32)), 0.28)
        d = d - 0.1 - 0.07 * full - 0.03 * np.sin(x * 17 + 3 * np.sin(y * 5)) * np.cos(y * 6)
        # Below a line from the ear to the corner of the mouth, open round the lips.
        top = np.where(x > 0.45, -0.62 + 0.75 * np.maximum(x - 0.45, 0) ** 1.1, -1.08)
        d = smax(d, y - top, 0.1)
        d = smax(d, 0.1 - z - 0.35 * (y > -0.9), 0.1)
        if tache:
            d = smin(d, P.moustache(p), 0.05)
        return d
    return f


# --------------------------------------------------------------------------- hats

def hard_hat(p):
    h = p - HEAD
    x, y, z = h[:, 0], h[:, 1], h[:, 2]
    d = ell(h, (0, 0.62, -0.14), (1.48, 1.35, 1.68))
    for x0 in (-0.42, 0, 0.42):
        d = smin(d, np.maximum(np.abs(x - x0) - 0.1, ell(h, (0, 0.62, -0.14), (1.55, 1.43, 1.74))), 0.06)
    d = smax(d, 0.66 - y, 0.05)
    out = np.sqrt((x / 1.62) ** 2 + ((z + 0.14) / np.where(z > 0, 2.25, 1.86)) ** 2) - 1
    brim = smax(out * 1.6, np.abs(y - 0.68 + 0.05 * np.maximum(z, 0)) - 0.055, 0.05)
    d = smin(d, brim, 0.08)
    return smax(d, -np.maximum(ell(h, (0, 0.55, -0.16), (1.3, 1.2, 1.5)), y - 1.0), 0.03)


def hat_color(main, badge):
    def f(p, n):
        h = p - HEAD
        c = over(paint(len(p), main), 0xffffff, 0.25 * step(0.4, 1, n[:, 1]))
        r = np.sqrt((h[:, 0] / 0.32) ** 2 + ((h[:, 1] - 1.15) / 0.24) ** 2)
        return over(c, badge, step(1.0, 0.92, r) * (h[:, 2] > 0.8))
    return f


def round_cap(p):
    """A sailor's: a stiff band and a wide flat crown."""
    h = p - HEAD
    x, y, z = h[:, 0], h[:, 1], h[:, 2] + 0.15
    r = np.sqrt((x / 1.32) ** 2 + (z / 1.55) ** 2) - 1
    band = smax(r * 1.35, np.abs(y - 0.88) - 0.3, 0.06)
    top = ell(h, (0, 1.45, -0.2), (1.85, 0.42, 2.0))
    d = smin(band, top, 0.15)
    # The two ribbons behind.
    for s in (-1, 1):
        d = smin(d, chain(h, [(s * 0.15, 0.75, -1.72), (s * 0.35, 0.1, -1.85), (s * 0.4, -0.75, -1.95)], [0.13, 0.15, 0.17]), 0.03)
    return d


def cap_color(crown, band, badge=0xffd23f):
    def f(p, n):
        h = p - HEAD
        c = paint(len(p), crown)
        c = over(c, band, step(1.2, 1.17, h[:, 1]))
        return over(c, badge, step(0.24, 0.2, np.hypot(h[:, 0], h[:, 1] - 0.9)) * (h[:, 2] > 0.8))
    return f


def officer_cap(p):
    h = p - HEAD
    x, y, z = h[:, 0], h[:, 1], h[:, 2]
    r = np.sqrt((x / 1.34) ** 2 + ((z + 0.15) / 1.57) ** 2) - 1
    d = smax(r * 1.35, np.abs(y - 0.88) - 0.32, 0.06)
    d = smin(d, ell((h - V(0, 1.55, -0.05)) @ rot('x', 0.2), (0, 0, 0), (1.95, 0.4, 2.05)), 0.12)
    out = np.sqrt((x / 1.15) ** 2 + ((np.maximum(z, 1.0) - 1.0) / 1.0) ** 2) - 1
    peak = smax(np.abs(y - (0.72 - 0.55 * (z - 1.2) - 0.2 * x * x)) * 0.85 - 0.05, np.maximum(out, 0.8 - z), 0.05)
    return smin(d, peak, 0.03)


def officer_color(crown, band):
    base = cap_color(crown, band)

    def f(p, n):
        h = p - HEAD
        out = np.sqrt((h[:, 0] / 1.34) ** 2 + ((h[:, 2] + 0.15) / 1.57) ** 2)
        return over(base(p, n), 0x17181f, (out > 1.06) * (h[:, 1] < 0.85) * (h[:, 2] > 0.6))
    return f


def beanie(p):
    h = p - HEAD
    d = ell(h, (0, 0.62, -0.16), (1.38, 1.4, 1.58))
    az = np.arctan2(h[:, 0], h[:, 2])
    d = d - 0.025 * np.sin(az * 30)
    d = smin(d, smax(ell(h, (0, 0.5, -0.16), (1.47, 1.7, 1.67)) - 0.02 * np.sin(az * 30), np.abs(h[:, 1] - 0.72 + 0.12 * h[:, 2]) - 0.24, 0.1), 0.04)
    return smax(d, 0.45 + 0.05 * h[:, 2] - h[:, 1], 0.06)


def straw_hat(p):
    h = p - HEAD
    x, y, z = h[:, 0], h[:, 1], h[:, 2] + 0.12
    r = np.sqrt((x / 0.93) ** 2 + z ** 2)
    d = smax(ell(h, (0, 0.7, -0.12), (1.38, 1.25, 1.58)), 0.7 - y, 0.05)
    brim = smax(np.abs(y - 0.78 + 0.1 * (r - 1.4) - 0.05 * np.sin(np.arctan2(x, z) * 3)) - 0.05, r - 2.45, 0.05)
    return smin(d, brim, 0.08)


def straw_color(p, n):
    h = p - HEAD
    r = np.sqrt((h[:, 0] / 0.93) ** 2 + (h[:, 2] + 0.12) ** 2)
    c = over(paint(len(p), 0xe8c878), 0xc79a48, 0.35 + 0.35 * np.sin(np.where(h[:, 1] > 0.95, h[:, 1], r) * 40))
    return over(c, 0x2f6fb0, step(1.2, 1.17, h[:, 1]) * step(0.86, 0.89, h[:, 1]) * (r < 1.7))


def flight_helmet(p):
    h = p - HEAD
    a = mirror(h)
    d = ell(h, (0, 0.42, -0.14), (1.52, 1.5, 1.74))
    d = smin(d, ell(a, (1.32, -0.15, -0.1), (0.34, 0.62, 0.6)), 0.2)
    d = smin(d, ell(h, (0, -0.3, -0.7), (1.15, 0.9, 0.95)), 0.3)
    d = smax(d, -0.95 - h[:, 1], 0.1)
    # The rail of the visor over the brow.
    d = smin(d, smax(ell(h, (0, 0.42, -0.14), (1.6, 1.58, 1.82)), np.abs(h[:, 0]) - 0.16, 0.05), 0.05)
    face = np.maximum(np.maximum(np.abs(h[:, 0]) - 1.02, h[:, 1] - 0.72), 0.3 - h[:, 2])
    return smax(d, -face, 0.16)


def flight_color(main, stripe):
    def f(p, n):
        h = p - HEAD
        c = paint(len(p), main)
        x = np.abs(h[:, 0])
        c = over(c, stripe, step(0.46, 0.43, np.abs(x - 0.02)) * (h[:, 1] > 0.5))
        c = over(c, 0xd9dde4, step(0.18, 0.15, x) * (h[:, 1] > 0.5))
        c = over(c, 0x2a2d38, step(0.62, 0.58, np.sqrt((h[:, 1] + 0.15) ** 2 + (h[:, 2] + 0.1) ** 2)) * (x > 1.2))
        rim = np.maximum(np.maximum(x - 1.12, h[:, 1] - 0.8), 0.2 - h[:, 2])
        return over(c, 0x2a2d38, step(0.04, 0.0, rim))
    return f


def visor(low, high):
    """Dark glass on the helmet between two heights: pushed up, or down over the eyes."""
    def f(p):
        h = p - HEAD
        d = np.abs(ell(h, (0, 0.42, -0.14), (1.57, 1.55, 1.8))) - 0.045
        x = np.abs(h[:, 0])
        return smax(d, np.maximum(np.maximum(low + 0.18 * x - h[:, 1], h[:, 1] - high + 0.12 * x * x), 0.35 - h[:, 2]), 0.05)
    return f


def microphone(p):
    h = p - HEAD
    d = chain(h, curve([(1.45, -0.45, 0.3), (1.2, -0.85, 0.95), (0.55, -0.98, 1.5)], 4), np.full(9, 0.055))
    return smin(d, ell(h, (0.42, -0.98, 1.52), (0.19, 0.12, 0.12)), 0.04)


def combat_helmet(p):
    h = p - HEAD
    x, y, z = np.abs(h[:, 0]), h[:, 1], h[:, 2]
    d = ell(h, (0, 0.45, -0.14), (1.5, 1.42, 1.72))
    edge = np.where(z > 0.35, 0.62, 0.62 - 0.85 * step(0.35, -0.15, z)) - 0.12 * step(-0.4, -1.4, z)
    d = smin(d, smax(ell(h, (0, 0.45, -0.14), (1.58, 1.5, 1.8)), np.abs(y - edge - 0.05) - 0.07, 0.06), 0.05)
    d = smax(d, edge - y, 0.05)
    # Goggles pushed up on it, and a mount in front.
    d = smin(d, smax(ell(h, (0, 0.45, -0.14), (1.72, 1.62, 1.95)), np.maximum(np.maximum(np.abs(y - 1.0) - 0.22, x - 0.95), -z), 0.08), 0.03)
    return smin(d, box(h, (0, 1.42, 1.28), (0.2, 0.16, 0.14), 0.05), 0.04)


def combat_color(p, n):
    h = p - HEAD
    c = over(paint(len(p), 0x343946), 0x4a5160, 0.5 * step(0.2, 1, n[:, 1]))
    out = ell(h, (0, 0.45, -0.14), (1.64, 1.55, 1.87))
    lens = (out > 0) & (np.abs(h[:, 1] - 1.0) < 0.15) & (np.abs(h[:, 0]) < 0.86)
    c = over(c, 0x15161d, out > -0.02)
    return over(c, 0xd88a2a, lens * 1.0)


def chin_strap(p):
    h = mirror(p - HEAD)
    return chain(h, curve([(1.36, 0.1, 0.1), (1.12, -0.85, 0.45), (0.5, -1.5, 0.85), (0, -1.62, 0.95)], 4), np.full(13, 0.07))


# --------------------------------------------------------------------------- cloth

@dataclass
class Detail:
    """Something on the cloth: `where` is below 0 inside it."""
    where: Callable
    color: int
    height: float = 0.06
    """Width of its soft edge."""
    soft: float = 0.05

    def on(self, p):
        return step(self.soft, -self.soft, self.where(p))


class Cloth:
    """A garment: a shape, its folds, and the details on it."""

    def __init__(self, base, lines, color, details=(), k=0.24):
        self.folded = folds(base, lines, k) if lines else base
        self.main, self.details = color, details

    def field(self, p):
        d = self.folded(p)
        lift = np.zeros(len(p), np.float32)
        for e in self.details:
            m = e.on(p)
            lift = lift * (1 - m) + e.height * m
        return d - lift

    def color(self, p, n):
        c = self.main(p, n) if callable(self.main) else paint(len(p), self.main)
        c = over(c, np.minimum(c * 1.18 + 0.03, 1), 0.5 * step(0.1, 0.9, n[:, 1]))
        for e in self.details:
            m = e.on(p)
            c = over(c, rgb(e.color), m)
            if e.height:
                c = over(c, rgb(e.color) * 0.45, 0.55 * np.exp(-((m - 0.4) / 0.25) ** 2) * (m > 0.02))
        return c


# -- where things are

def level(y0, half, more=None):
    f = lambda p: np.abs(p[:, 1] - y0) - half
    return f if more is None else (lambda p: np.maximum(f(p), more(p)))


def not_arms(p):
    """Below 0 on the trunk and the legs."""
    return np.maximum(P.arm_frame(1)[0](p)[:, 0], P.arm_frame(-1)[0](p)[:, 0]) + 0.75


def trunk_band(y0, half):
    return lambda p: np.maximum(np.abs(p[:, 1] - y0) - half, not_arms(p))


def sleeve_band(y0, half, sides=(-1, 1)):
    """Round the arms, `y0` below the shoulder."""
    def f(p):
        d = np.full(len(p), 9.0, np.float32)
        for s in sides:
            q = P.arm_frame(s)[0](p)
            d = np.minimum(d, np.maximum(np.maximum(np.abs(q[:, 1] + y0) - half, np.hypot(q[:, 0], q[:, 2]) - 1.3), -0.6 - q[:, 0]))
        return d
    return f


def patch(cx, cy, w, h, front=1, r=0.1, both=False):
    def f(p):
        x = np.abs(p[:, 0]) if both else p[:, 0]
        q = np.stack([x - cx, p[:, 1] - cy, p[:, 0] * 0], -1)
        return np.maximum(box(q, (0, 0, 0), (w, h, 1), r), 0.1 - front * p[:, 2])
    return f


def line(pts, r, both=True):
    c = curve(pts, 6)
    return lambda p: chain(mirror(p) if both else p, c, np.full(len(c), r))


def zipper(top=14.6, low=9.3, half=0.055):
    return lambda p: np.maximum(np.maximum(np.abs(p[:, 0]) - half, np.abs(p[:, 1] - (top + low) / 2) - (top - low) / 2), -p[:, 2])


def collar_ring(p):
    q = (p - V(0, 14.98, -0.2)) @ rot('x', -0.32).T
    rr = np.sqrt((q[:, 0] / 1.12) ** 2 + q[:, 2] ** 2)
    return np.maximum(np.abs(q[:, 1]) - 0.24, rr - 1.25)


# -- garments

def neck(d, p):
    """Cuts the neck out of a shirt and lays a round collar on it."""
    q = (p - V(0, 14.98, -0.2)) @ rot('x', -0.32).T
    rr = np.sqrt((q[:, 0] / 1.12) ** 2 + q[:, 2] ** 2)
    d = smax(d, -np.maximum(rr - 0.86, -(q[:, 1] + 0.02)), 0.05)
    collar = np.sqrt(np.maximum(np.abs(rr - 0.93) - 0.02, 0) ** 2 + np.maximum(np.abs(q[:, 1]) - 0.1, 0) ** 2) - 0.1
    return smin(d, collar, 0.05)


HEM = 8.95


def tee_shape(p):
    d = smin(P.torso(p) - 0.12, ell(p, (0, 9.65, -0.08), (1.78, 1.6, 1.46)), 0.35)
    d = smin(d, smax(P.legs(p) - 0.15, p[:, 1] - 10.5, 0.2), 0.3)
    for s in (-1, 1):
        q = P.arm_frame(s)[0](p)
        d = smin(d, chain(q, [(-0.15, 0.05, 0), (0, -0.5, 0), (0.02, -2.1, 0)], [0.82, 0.82, 0.86]), 0.45)
    return d


def finish_tee(f):
    def g(p):
        d = f(p)
        for s in (-1, 1):
            q = P.arm_frame(s)[0](p)
            d = np.where(q[:, 0] > -1.3, smax(d, np.where(np.hypot(q[:, 0], q[:, 2]) < 1.6, -(q[:, 1] + 2.1), -9), 0.05), d)
        d = smax(d, HEM - p[:, 1], 0.1)
        return neck(d, p)
    return g


def tee(color, details=()):
    lines = P.torso_lines()
    for s in (-1, 1):
        lines += [([(s * 0.4, 9.9, 1.35), (s * 1.1, 10.2, 1.3), (s * 1.7, 9.9, 0.6)], 0.13), ([(s * 1.75, 10.6, 0.2), (s * 1.3, 10.3, -1.0), (s * 0.5, 10.6, -1.3)], 0.12)]
    c = Cloth(tee_shape, lines, color, [Detail(sleeve_band(1.93, 0.1), rgb_int(color, 0.8), 0.03), Detail(lambda p: np.maximum(p[:, 1] - HEM - 0.22, not_arms(p)), rgb_int(color, 0.85), 0.03), *details], 0.26)
    c.folded = finish_tee(c.folded)
    return c


def rgb_int(c, k):
    """A colour, darker; patterns pass their first colour."""
    if callable(c):
        c = getattr(c, 'main', 0xcccccc)
    v = np.clip(rgb(c) * k * 255, 0, 255).astype(int)
    return int(v[0]) << 16 | int(v[1]) << 8 | int(v[2])


def stripes(main, other, y0=12.0, gap=0.95, half=0.24, low=0.0):
    def f(p, n):
        y = p[:, 1].copy()
        for s in (-1, 1):
            q = P.arm_frame(s)[0](p)
            y = np.where((q[:, 0] > -0.8) & (q[:, 1] < 0), q[:, 1] + 13.95, y)
        d = np.abs((y - y0 + gap / 2) % gap - gap / 2) - half
        return over(paint(len(p), main), other, step(0.03, -0.03, d) * (y > low))
    f.main = main
    return f


def flowers(main, petals, heart, seed=5):
    """A holiday shirt."""
    rng = np.random.default_rng(seed)
    at = np.array([(x, y, z) for x, y, z in zip(rng.uniform(-3.4, 3.4, 170), rng.uniform(8.9, 14.8, 170), rng.uniform(-1.8, 1.8, 170))], np.float32)
    at = onto(tee_shape, at, 14)
    keep = []
    for a in at:
        if all(np.linalg.norm(a - b) > 1.05 for b in keep):
            keep.append(a)

    def f(p, n):
        c = paint(len(p), main)
        for i, a in enumerate(keep):
            v = p - a
            r = length(v)
            m = r < 0.6
            if not m.any():
                continue
            w = np.arctan2(v[m, 1], v[m, 0] + v[m, 2]) + i
            petal = step(0.02, -0.02, r[m] - 0.3 - 0.13 * np.cos(w * 5))
            c[m] = over(over(c[m], petals, petal), heart, step(0.13, 0.1, r[m]))
        return c
    f.main = main
    return f


def shorts(color, end=5.75, details=()):
    def shape(p):
        d = P.legs(p)
        return d - 0.13 * step(8.6, end, p[:, 1])
    c = Cloth(shape, [l for l in P.leg_lines() if min(q[1] for q in l[0]) > end - 0.6], color, [Detail(lambda p: p[:, 1] - end - 0.2, rgb_int(color, 0.82), 0.03), Detail(line([(0.75, 10.6, 1.3), (1.2, 10.0, 1.3), (1.75, 9.7, 0.6)], 0.045), rgb_int(color, 0.6), -0.03), *details])
    f = c.folded
    c.folded = lambda p: smax(f(p), end + 0.05 * np.sin(p[:, 2] * 4) - p[:, 1], 0.05)
    return c


def trousers(color, details=()):
    c = Cloth(P.legs, P.leg_lines(), color, [Detail(lambda p: p[:, 1] - 1.55, rgb_int(color, 0.82), 0.04), Detail(line([(0.75, 10.6, 1.3), (1.2, 10.0, 1.3), (1.75, 9.7, 0.6)], 0.045), rgb_int(color, 0.6), -0.03), Detail(patch(0.8, 9.05, 0.45, 0.5, -1, both=True), rgb_int(color, 0.88), 0.04), *details])
    f = c.folded
    c.folded = lambda p: smax(f(p), 1.2 - p[:, 1], 0.05)
    return c


def suit_shape(p):
    d = smin(P.legs(p), P.torso(p) - 0.12, 0.3)
    for s in (-1, 1):
        q = P.arm_frame(s)[0](p)
        d = smin(d, chain(q, [(-0.15, 0.05, 0), (0, -0.5, 0), (0, -P.UPPER_ARM, 0), (0, -P.WRIST + 0.2, 0)], [0.8, 0.8, 0.7, 0.5], 0.1), 0.45)
    return d


def suit_lines():
    lines = P.torso_lines() + P.leg_lines()
    for s in (-1, 1):
        w = lambda *pts: [tuple(v) for v in P.arm_frame(s)[1](np.array(pts, np.float32))]
        for z in (1, -1):
            lines += [(w((-0.6, -2.6, z * 0.3), (0, -2.75, z * 0.7), (0.6, -2.5, z * 0.3)), 0.13), (w((-0.6, -3.5, z * 0.3), (0, -3.35, z * 0.65), (0.6, -3.6, z * 0.3)), 0.13), (w((-0.5, -4.6, z * 0.2), (0, -4.4, z * 0.55), (0.5, -4.7, z * 0.2)), 0.11)]
        lines += [([(s * 0.3, 10.6, 1.3), (s * 1.0, 10.9, 1.3), (s * 1.6, 10.6, 0.6)], 0.13), ([(s * 0.4, 10.7, -1.2), (s * 1.0, 10.4, -1.1), (s * 1.6, 10.7, -0.5)], 0.13)]
    return lines


def suit(color, details=(), split=None):
    """One piece from the neck to the ankles; with `split`, a top of colour `color` over trousers of another."""
    main = color
    if split:
        def main(p, n):
            return over(paint(len(p), color), split, step(9.42, 9.38, p[:, 1]) * (not_arms(p) < 0.6))
        details = [Detail(lambda p: np.maximum(9.4 - p[:, 1], np.abs(p[:, 1] - 11) - 1.6), color, 0.09), *details]
    c = Cloth(suit_shape, suit_lines(), main, [Detail(sleeve_band(5.42, 0.16), rgb_int(color, 0.8), 0.05), Detail(lambda p: p[:, 1] - 1.6, rgb_int(split or color, 0.82), 0.04), *details])
    f = c.folded

    def cut(p):
        d = f(p)
        for s in (-1, 1):
            q = P.arm_frame(s)[0](p)
            d = np.where(q[:, 0] > -1.6, smax(d, -(q[:, 1] + P.WRIST - 0.1), 0.05), d)
        return neck(smax(d, 1.2 - p[:, 1], 0.05), p)
    c.folded = cut
    return c


def vest_area(p):
    """A waistcoat with arm holes and a deep neck."""
    d = np.maximum(p[:, 1] - 14.9, 9.75 - p[:, 1])
    for s in (-1, 1):
        q = P.arm_frame(s)[0](p)
        d = np.maximum(d, 0.98 - np.hypot(q[:, 0] - 0.2, np.maximum(q[:, 1] - 0.45, 0)) - np.where(q[:, 1] > 1.6, 9, 0))
    v = np.where(p[:, 2] > 0, 0.2 + 0.36 * (p[:, 1] - 13.0) - np.abs(p[:, 0]), 0.85 - np.abs(p[:, 0]))
    return np.maximum(d, np.where(p[:, 1] > np.where(p[:, 2] > 0, 12.0, 14.3), v, -9))


def hi_vis(color=0xc8f03c, band=0xe4e9ef):
    within = lambda f: (lambda p: np.maximum(f(p), vest_area(p)))
    return [Detail(vest_area, color, 0.13), Detail(within(level(10.5, 0.19)), band, 0.17, 0.03), Detail(within(level(11.95, 0.19)), band, 0.17, 0.03),
            Detail(within(lambda p: np.maximum(np.abs(np.abs(p[:, 0]) - 1.05) - 0.17, 11.95 - p[:, 1])), band, 0.17, 0.03), Detail(within(zipper(13, 9.6, 0.06)), 0x5a6a20, 0.17, 0.03)]


def harness(color=0xffd23f):
    dark = 0x2a2d38
    return [
        Detail(trunk_band(12.0, 0.17), 0xe4e9ef, 0.03, 0.03), Detail(sleeve_band(3.9, 0.17), 0xe4e9ef, 0.03, 0.03), Detail(level(3.4, 0.18), 0xe4e9ef, 0.03, 0.03),
        Detail(zipper(), 0x8a4a2a, 0.02, 0.03),
        Detail(line([(0.95, 10.2, 1.4), (1.02, 12.2, 1.5), (1.05, 14.2, 0.95), (1.05, 14.9, -0.1), (0.8, 13.9, -1.25), (0.35, 12.3, -1.5), (0.9, 10.2, -1.3)], 0.24), color, 0.13),
        Detail(trunk_band(10.25, 0.24), color, 0.14), Detail(patch(0, 12.75, 1.0, 0.15), color, 0.14),
        Detail(lambda p: np.maximum(np.abs(p[:, 1] - 8.15 - 0.42 * (np.abs(p[:, 0]) - 1.0)) - 0.17, 0.15 - np.abs(p[:, 0])), color, 0.14),
        Detail(patch(1.02, 13.3, 0.3, 0.17, both=True), 0xb8bec9, 0.2), Detail(patch(0, 10.25, 0.3, 0.24), 0xb8bec9, 0.22), Detail(patch(-1.15, 11.15, 0.34, 0.5), dark, 0.32),
    ]


def ring_hook(p):
    """The ring on the chest that the cable clips to."""
    q = p - V(0, 12.7, 1.72)
    return np.sqrt((np.hypot(q[:, 0], q[:, 1]) - 0.36) ** 2 + q[:, 2] ** 2) - 0.1


def armour():
    dark, web = 0x3a3f4c, 0x596172
    plate = lambda p: np.maximum(np.maximum(np.abs(p[:, 0]) - 1.28 + 0.4 * np.maximum(p[:, 1] - 12.9, 0), np.abs(p[:, 1] - 12.25) - 1.55), 0.2 - np.abs(p[:, 2]))
    return [
        Detail(zipper(), 0x15161d, 0.02, 0.03), Detail(line([(0.95, 13.2, 1.3), (1.05, 14.3, 0.95), (1.05, 14.95, -0.1), (0.95, 13.6, -1.3)], 0.26), web, 0.14),
        Detail(plate, dark, 0.32), Detail(trunk_band(11.4, 0.22), web, 0.2), Detail(trunk_band(9.95, 0.22), 0x17181f, 0.14),
        *[Detail(patch(x, 11.35, 0.33, 0.55), web, 0.62) for x in (-0.8, 0, 0.8)], *[Detail(patch(x, 11.72, 0.33, 0.17), 0x6b7488, 0.68) for x in (-0.8, 0, 0.8)],
        Detail(patch(1.05, 5.0, 0.52, 0.75, 1, 0.25, True), 0x17181f, 0.2), Detail(patch(1.55, 7.3, 0.4, 0.7), web, 0.3), Detail(sleeve_band(1.1, 0.3, (1,)), 0xa8322c, 0.03),
    ]


def pack(p):
    d = box(p, (0, 12.3, -2.25), (1.35, 1.75, 0.72), 0.35)
    d = smin(d, box(p, (0, 11.6, -3.0), (0.95, 0.8, 0.3), 0.2), 0.06)
    d = smin(d, cap(p, (-1.25, 14.35, -2.1), (1.25, 14.35, -2.1), 0.42), 0.04)
    for s in (-1, 1):
        d = smin(d, np.maximum(np.abs(p[:, 0] - s * 0.7) - 0.12, box(p, (0, 12.3, -2.25), (1.42, 1.82, 0.79), 0.35)), 0.04)
    return d


def pack_color(p, n):
    c = paint(len(p), 0x3f4552)
    c = over(c, 0x596172, (p[:, 1] > 13.9) * 1.0)
    return over(c, 0x23262f, step(0.14, 0.11, np.abs(np.abs(p[:, 0]) - 0.7)))


def sailor_collar(light=0xf7f3ea, trim=0x1f3f8f):
    """A square flap on the back that runs to a knot in front."""
    def area(p):
        x = np.abs(p[:, 0])
        back = np.maximum(np.maximum(x - 1.35, 12.7 - p[:, 1]), p[:, 2] + 0.1)
        front = np.maximum(np.maximum(np.abs(x - 0.42 * (p[:, 1] - 12.5) - 0.18) - 0.38, 12.55 - p[:, 1]), -p[:, 2] - 0.15)
        return np.maximum(np.minimum(back, front), p[:, 1] - 15.2)
    inner = lambda k: (lambda p: np.abs(area(p) + k) - 0.03)
    return [Detail(area, light, 0.1), Detail(inner(0.13), trim, 0.1, 0.02), Detail(lambda p: np.maximum(ell(p, (0, 12.55, 1.4), (0.3, 0.27, 0.6)), -p[:, 2]), 0xd8262b, 0.22),
            Detail(line([(0.02, 12.4, 1.6), (0.2, 11.8, 1.6), (0.32, 11.2, 1.6)], 0.17), 0xd8262b, 0.14)]


# --------------------------------------------------------------------------- bare legs and shoes

def bare_legs(p):
    d = None
    for s in (-1, 1):
        e = chain(p, [(s * 0.86, 7.4, 0.02), (s * 1.0, P.KNEE, 0.05), (s * 1.12, 3.0, -0.08), (s * 1.16, 1.0, -0.08)], [0.8, 0.54, 0.47, 0.33])
        e = smin(e, ell(p, (s * 1.08, 3.65, -0.26), (0.5, 0.95, 0.5)), 0.2)
        e = smin(e, ell(p, (s * 1.0, P.KNEE, 0.42), (0.3, 0.36, 0.22)), 0.15)
        d = e if d is None else np.minimum(d, e)
    sock = np.abs(p[:, 1] - 1.65) - 0.4
    return d - 0.05 * step(0.04, -0.04, sock)


def legs_color(skin, sock=0xf7f3ea, ring=None):
    def f(p, n):
        c = paint(len(p), skin)
        c = over(c, rgb(skin) * V(0.98, 0.72, 0.66), 0.4 * np.exp(-((p[:, 1] - P.KNEE) / 0.35) ** 2) * (p[:, 2] > 0.1))
        c = over(c, sock, step(2.07, 2.03, p[:, 1]))
        return c if ring is None else over(c, ring, step(0.09, 0.06, np.abs(p[:, 1] - 1.85)))
    return f


def trainers(p):
    return smax(P.boots(p), p[:, 1] - 1.38 + 0.12 * p[:, 2], 0.08)


def trainers_color(main, sole=0xf7f3ea, stripe=0xf7f3ea):
    base = P.boots_color(main, sole)

    def f(p, n):
        c = base(p, n)
        z = p[:, 2] + 0.5 * p[:, 1]
        side = np.abs(np.abs(p[:, 0]) - 1.2) > 0.36
        return over(c, stripe, side * step(0.11, 0.08, np.abs(z - 0.72)) * step(0.4, 0.44, p[:, 1]))
    return f
