"""Things the odd animal wears. Each is sculpted about a unit in size, looking along +x, and then put on."""
from .common import *


def wear(name, shape, color, at, fwd, up, s, bone, tris, gloss=0.0, box_=1.75, density=0.9, cell=0.045):
    """A piece the game can show or hide, `s` times its unit size, on a bone."""
    fr = frame(at, fwd, up)
    lo, hi = tuple(float(a) - box_ * s for a in at), tuple(float(a) + box_ * s for a in at)
    return Part(name, lambda p: shape(fr(p) / s) * s, lo, hi, cell * s, lambda p, n, coat: color(fr(p) / s), bone, tris, gloss, line=0.6, group=name, density=density)


def lifebuoy(q):
    return ring(q, (0, 0, 0), 0.75, 0.25)


def lifebuoy_color(q):
    a = np.arctan2(q[:, 2], q[:, 0])
    return over(flat(q, 0xfbf7ec), 0xe8402e, step(0.02, 0.12, np.sin(a * 4)))


def shades(q):
    """Sunglasses, one unit from the middle to a hinge, their middle at the origin."""
    a = mirrored(q)
    # The front bends round the face.
    x = a[:, 0] + 0.22 * a[:, 2] ** 2
    lens = box(np.stack([x, a[:, 1] + 0.1 * (a[:, 2] - 0.5), a[:, 2]], -1), (0, 0, 0.53), (0.05, 0.27, 0.41), 0.05)
    rounded = outline(a[:, 2], a[:, 1], smooth_outline([(0.14, 0.24), (0.52, 0.3), (0.96, 0.27), (0.92, -0.08), (0.62, -0.32), (0.28, -0.26)], 4))
    lens = smax(np.abs(x) - 0.06, rounded, 0.03) if len(q) else lens
    d = np.minimum(lens, smax(np.abs(x) - 0.09, np.abs(rounded) - 0.045, 0.03))
    d = smin(d, chain(a, [(0.01, 0.15, 0), (0.0, 0.17, 0.2)], [0.055, 0.055]), 0.03)
    return np.minimum(d, chain(a, [(-0.2, 0.2, 0.98), (-0.75, 0.2, 1.0), (-1.05, 0.05, 0.99)], [0.06, 0.05, 0.05]))


def shades_color(q):
    a = mirrored(q)
    rounded = outline(a[:, 2], a[:, 1], smooth_outline([(0.14, 0.24), (0.52, 0.3), (0.96, 0.27), (0.92, -0.08), (0.62, -0.32), (0.28, -0.26)], 4))
    c = flat(q, 0x17131f)
    glass = step(-0.03, -0.05, rounded) * (q[:, 0] > -0.35)
    c = over(c, rgb(0x3a2a5c), glass * step(0.2, -0.3, q[:, 1]))
    k = q[:, 2] * 0.8 + q[:, 1]
    stripe = np.maximum(np.abs(np.mod(k + 0.02, 0.86) - 0.4) < 0.07, np.abs(np.mod(k + 0.02, 0.86) - 0.56) < 0.025)
    return over(c, 0xcfe6ff, 0.85 * glass * stripe)


def captain(q):
    """A captain's cap for a head of radius 1; its rim at y = 0."""
    r = np.hypot(q[:, 0], q[:, 2])
    band = smax(np.abs(r - 0.9) - 0.09, np.abs(q[:, 1] - 0.16) - 0.2, 0.06)
    top = ell(q, (0.02, 0.56, 0), (1.26, 0.36, 1.26), rot('z', 0.12))
    top = smax(top, 0.34 - q[:, 1], 0.08)
    d = smin(np.minimum(band, top), ell(q, (0, 0.4, 0), (0.92, 0.2, 0.92)), 0.05)
    y = q[:, 1] + 0.06 + 0.5 * (q[:, 0] - 0.85) + 0.18 * q[:, 2] ** 2
    peak = smax(np.abs(y) * 0.85 - 0.045, np.maximum(np.hypot(q[:, 0] - 0.45, q[:, 2] * 1.05) - 0.98, 0.72 - q[:, 0]), 0.05)
    d = np.minimum(d, peak)
    badge = ell(q, (0.99, 0.42, 0), (0.09, 0.2, 0.2))
    return np.minimum(d, np.minimum(badge, ring(q, (0, 0.05, 0), 0.99, 0.04)))


def captain_color(q):
    c = flat(q, 0xfbf8f0)
    c = over(c, 0x27325c, (q[:, 1] < 0.36) * 1.0)
    y = q[:, 1] + 0.06 + 0.5 * (q[:, 0] - 0.85) + 0.18 * q[:, 2] ** 2
    c = over(c, 0x14131c, (np.abs(y) < 0.09) * (np.hypot(q[:, 0], q[:, 2]) > 1.02) * (q[:, 1] < 0.12))
    c = over(c, 0xf7c23a, (ring(q, (0, 0.05, 0), 0.99, 0.055) < 0) * 1.0)
    return over(c, 0xf7c23a, (ell(q, (0.99, 0.42, 0), (0.11, 0.22, 0.22)) < 0) * 1.0)


def santa(q):
    """A red hat with a bobble that hangs to one side; its rim at y = 0."""
    fur = ring(q, (0, 0.05, 0), 0.88, 0.2)
    c = curve([(0, 0.1, 0), (-0.06, 0.6, 0.02), (-0.2, 1.05, 0.18), (-0.5, 1.2, 0.62), (-0.66, 0.92, 0.98)], 4)
    d = chain(q, c, np.interp(np.linspace(0, 1, len(c)), [0, 0.3, 0.6, 1], [0.86, 0.66, 0.42, 0.18]), 0.08)
    d = smax(d, -q[:, 1], 0.05)
    return np.minimum(np.minimum(d, fur), length(q - V(-0.7, 0.8, 1.08)) - 0.25)


def santa_color(q):
    c = over(flat(q, 0xd8262e), 0x8f1424, 0.5 * step(0.2, 0.9, np.sin(q[:, 1] * 9 + q[:, 2] * 5)))
    white = np.minimum(ring(q, (0, 0.05, 0), 0.88, 0.22), length(q - V(-0.7, 0.8, 1.08)) - 0.27)
    return over(c, 0xfdfaf4, (white < 0) * 1.0)
