"""The giant squid: head and mantle in one file, one long arm (used five times) in another. The eyes are at
y = 0 and look along +x; the mantle leans back and up. The arm lies along +x with its suckers on +y."""
from .common import *
from .props import captain, captain_color, wear

COATS = {
    # skin, dark of the back, pale inner side, spots, eyes
    'crimson': (0xdb4c62, 0x7d1f49, 0xffd6c6, 0xf9a08c, 0xf6b52a),
    'violet': (0x8f58c4, 0x3e2478, 0xf0d2f2, 0xd9a2f0, 0xb8f04a),
    'amber': (0xe8853a, 0x8f3018, 0xffe6bf, 0xffcf6a, 0x48c8e0),
    # Rare ones.
    'ghost': (0xdde6ee, 0x8fa6c4, 0xffffff, 0x58c8ff, 0xff4a62),
    'abyss': (0x22356e, 0x0c1433, 0x8fb0e8, 0x5cffd8, 0x5cffd8),
}
TILT = 0.72
UP = V(-np.cos(TILT), np.sin(TILT), 0)
MANTLE = frame((0, 0, 0), UP, (np.sin(TILT), np.cos(TILT), 0))
EYE = V(5.4, 1.2, 12.6)
EYE_R = 7.8
FIN = smooth_outline([(44, 0), (47, 9), (55, 24), (64, 33), (72, 31), (80, 18), (88, 7), (93, 0), (70, -6)], 4)


def mantle_field(p):
    q = MANTLE(p)
    d = loft(q, [(9, 0, 15.5, 15.5, 16), (13, 0, 19.4, 19, 20), (20, 0, 20.8, 20.4, 21.4), (32, 0, 20.8, 20.6, 21.4), (46, 0, 19, 19, 19.4), (60, 0, 15, 15, 15.4), (74, 0, 9.4, 9.4, 9.8), (86, 0, 4, 4, 4.4), (92, 0, 1, 1, 1.2)])
    # The rim of the mantle rolls out over the head.
    r = np.hypot(q[:, 1], q[:, 2])
    d = smin(d, np.hypot(q[:, 0] - 13.5 - 1.6 * np.cos(np.arctan2(q[:, 2], q[:, 1]) * 3), r - 18.6) - 2.0, 3)
    # Fins: two wavy wings near the tip.
    z = np.abs(q[:, 2])
    w = q[:, 1] - 1.7 * np.sin(q[:, 0] * 0.21) * step(6, 26, z) - 0.006 * z ** 2
    fin = sheet(q[:, 0], z, w, FIN, 2.0, 8)
    return smin(d, np.where(z > -1, fin, 9), 4)


def crown():
    """Eight short arms round the mouth, their tips curled."""
    out = []
    for i in range(8):
        a = (i + 0.5) / 8 * 2 * np.pi
        c, s = np.cos(a), np.sin(a)
        k = 1 + 0.18 * np.sin(i * 2.3)
        at = lambda r, y, t=0.0: (2 + c * r - s * t, y, s * r + c * t)
        out.append((curve([at(8, -8), at(12.5, -15), at(18 * k, -21), at(24 * k, -21.5, 2), at(27.5 * k, -17.5, 4), at(25.6 * k, -14, 5.4), at(22.6 * k, -15.4, 5)], 4), a))
    return out


CROWN = crown()


def head_field(p):
    a = mirrored(p)
    d = ell(a, (0, -1, 0), (15.6, 14.6, 16))
    d = smin(d, cap(a, (-9, 7, 0), (0, 0, 0), 14.4, 14.6), 6)
    d = smin(d, ell(a, (3, -9.5, 0), (12.6, 9.6, 12.6)), 5)
    # Rings of muscle round the eyes, a frown over them.
    fr = frame(EYE, (0.62, 0.05, 0.78), (0, 1, 0))
    q = fr(a)
    d = smin(d, np.hypot(np.hypot(q[:, 1], q[:, 2]) - 7.8, q[:, 0] - 0.4) - 1.7, 2)
    d = smin(d, chain(a, [(14.6, 5.2, 3.6), (13.8, 9.2, 9.8), (7.6, 10.8, 16.4), (0, 9, 19)], [1.8, 2.8, 2.7, 1.2], 1), 2.4)
    d = smax(d, -(length(a - EYE) - EYE_R + 0.6), 0.6)
    for c, _ in CROWN:
        t = np.linspace(0, 1, len(c))
        d = smin(d, chain(p, c, 4.7 * (1 - t) ** 0.7 + 0.8), 2.2)
    # The siphon under the rim of the mantle.
    s = cap(p, (-10, -6, 0), (-15.5, -13.5, 0), 5, 4.2)
    s = smax(s, -cap(p, (-14, -11.5, 0), (-19, -18, 0), 2.7), 0.8)
    return smin(d, s, 2.5)


def skin_field(p):
    # A furrow where the head goes into the mantle.
    return smin(mantle_field(p), head_field(p), 1.2)


def skin_relief(p):
    b, s, _ = cells(p, 3.2)
    return 0.16 * np.sqrt(np.clip((s - b) * 2, 0, 1)) + 0.12 * np.sin(length(p - V(2, -30, 0)) * 1.1) * step(-4, -14, p[:, 1])


def freckles(p, n, c, coat, back, k=1.0):
    """The colour cells of a squid: small and large dots, more of them on the back."""
    skin, dark, pale, spot, _ = COATS[coat]
    for s, seed, lo in ((9.5 * k, 1, 0.45), (4.4 * k, 4, 0.35)):
        b, _, w = cells(p, s, seed)
        r = 0.14 + 0.2 * w
        c = over(c, dark, 0.7 * step(r + 0.05, r - 0.03, b) * step(lo, lo + 0.06, w) * step(-0.25, 0.35, back))
    b, _, w = cells(p, 13 * k, 7)
    if coat in ('ghost', 'abyss'):
        c = over(c, spot, bump(b - 0.27, 0.05) + step(0.13, 0.09, b))
    else:
        c = over(c, spot, 0.75 * step(0.3, 0.22, b) * step(0.55, 0.6, w))
    return c


def skin_color(p, n, coat):
    skin, dark, pale, spot, _ = COATS[coat]
    a = mirrored(p)
    q = MANTLE(p)
    c = flat(p, skin)
    c = over(c, np.minimum(rgb(skin) * 1.18 + 0.05, 1), 0.6 * step(0, 0.7, noise(p, 16, 3)))
    on_mantle = step(11, 14, q[:, 0])
    back = np.where(on_mantle > 0.5, q[:, 1] / 18, n[:, 1])
    c = over(c, dark, 0.62 * step(0.1, 1.1, back + 0.25 * noise(p, 13)) + 0.35 * step(66, 92, q[:, 0]))
    c = over(c, pale, 0.8 * step(-0.35, -0.95, back) * on_mantle)
    c = freckles(p, n, c, coat, back)
    # The rim of the mantle, the edge of the fins, the rings round the eyes.
    c = over(c, pale, 0.45 * bump(q[:, 0] - 12.4, 1.1) * (np.hypot(q[:, 1], q[:, 2]) > 17))
    c = over(c, pale, 0.4 * step(-2.2, -0.4, outline(q[:, 0], np.abs(q[:, 2]), FIN)) * (np.abs(q[:, 2]) > 17) * (q[:, 0] > 44))
    e = length(a - EYE)
    c = over(c, rgb(dark) * 0.7, 0.85 * step(10, 7.8, e))
    # Short arms: pale inside.
    low = p[:, 1] < -10
    if low.any():
        m = np.flatnonzero(low)
        inner = np.zeros(len(m))
        for k, t in CROWN:
            d = chain(p[m], k, np.full(len(k), 4.0))
            rad = n[m] @ V(np.cos(t), 0, np.sin(t))
            inner = np.maximum(inner, (d < 2) * step(0.15, 0.7, 0.75 * n[m][:, 1] - rad * 0.6) * step(12, 17, np.hypot(p[m, 0] - 2, p[m, 2])))
        c[m] = over(c[m], pale, 0.85 * inner)
    mouth = length((p - V(2, -17, 0)) / V(1, 1.4, 1))
    c = over(c, rgb(dark) * 0.6, step(11, 7, mouth))
    s = cap(p, (-14, -11.5, 0), (-19, -18, 0), 2.9)
    return over(c, rgb(dark) * 0.5, (s < 0) * 1.0)


def skin_weights(p):
    q = MANTLE(p)
    m = step(8, 15, q[:, 0])
    fin = step(8, 24, np.abs(q[:, 2])) * step(42, 50, q[:, 0])
    fin = fin * step(-1, 3, np.abs(q[:, 2]) - np.interp(q[:, 0], [44, 60, 74, 92], [19, 15, 9.6, 1]))
    return {'head': 1 - m, 'mantle': m * (1 - fin), 'fin0': m * fin * (p[:, 2] < 0), 'fin1': m * fin * (p[:, 2] >= 0)}


def lids(p):
    q = mirrored(p) - EYE
    d = np.abs(length(q) - EYE_R - 0.5) - 0.4
    return smax(d, 0.3 * EYE_R - q @ V(-0.42, 0.9, 0.12), 0.4)


def by_side(name):
    return lambda p: {name + '0': (p[:, 2] < 0) * 1.0, name + '1': (p[:, 2] >= 0) * 1.0}


def beak(p):
    up = chain(p, curve([(2, -14, 0), (4, -20, 0), (3, -25.5, 0)], 4), np.linspace(4.2, 0.4, 9))
    low = chain(p, curve([(-1.5, -15, 0), (-1.5, -20, 0), (0.6, -23.6, 0)], 4), np.linspace(3.6, 0.4, 9))
    return np.minimum(up, low)


def squid():
    tip = UP * 89
    parts = [
        Part('skin', skin_field, (-86, -32, -40), (40, 70, 40), 0.55, skin_color, skin_weights, 6600, 0.32, relief=skin_relief),
        Part('eyes', lambda p: length(mirrored(p) - EYE) - EYE_R, (-4, -8, -22), (15, 10, 22), 0.5, eyeball_color(0xfff6dc, {k: v[4] for k, v in COATS.items()} | {'': 0xf6b52a}, EYE, EYE_R, (0.72, -0.04, 0.69), (0.5, 0.36), 0.76), by_side('eye'), 460, 0.9, line=0, density=1.8, loose=True),
        Part('lids', lids, (-6, -9, -23), (17, 12, 23), 0.45, lambda p, n, coat: over(flat(p, COATS[coat][0]), COATS[coat][1], 0.5), by_side('lid'), 420, 0.3, line=0, density=0.8, loose=True),
        Part('beak', beak, (-8, -28, -6), (9, -9, 6), 0.35, plain(0x3a2a30, 0.25), 'head', 160, 0.5, line=0.4, density=0.7),
        wear('captain', captain, captain_color, tuple(tip), (0.75, 0.62, 0.2), (-0.62, 0.78, 0), 7.2, 'mantle', 620, 0.1),
    ]
    bones = {'head': ((0, 0, 0), None), 'mantle': ((0, 0, 0), 'head')}
    for s, i in ((-1, '0'), (1, '1')):
        bones['fin' + i] = (tuple((UP * 64 + V(0, 0, 11 * s)).tolist()), 'mantle')
        bones['eye' + i] = (tuple((EYE * V(1, 1, s)).tolist()), 'head')
        bones['lid' + i] = (tuple((EYE * V(1, 1, s)).tolist()), 'head')
    return Creature(parts, bones, 6.0, tuple(COATS))


# --------------------------------------------------------------------------- the long arm

LENGTH = 130.0
JOINTS = 24


def arm_radius(x):
    t = np.clip(x / LENGTH, 0, 1)
    # Swells to a club before the tip.
    return 8.4 * (1 - t) ** 0.8 + 1.3 + 1.5 * bump(t - 0.82, 0.09)


CUPS = []
_x = 9.0
while _x < LENGTH - 3:
    _r = float(arm_radius(np.array(_x)))
    CUPS.append((_x, _r))
    _x += _r * 0.98


def arm_field(p):
    r = arm_radius(p[:, 0])
    y, z = p[:, 1], p[:, 2]
    d = np.sqrt((y * np.where(y > 0, 1.12, 1)) ** 2 + z * z) - r
    d = np.sqrt(np.maximum(d, 0) ** 2 + np.maximum(np.maximum(-p[:, 0], p[:, 0] - LENGTH), 0) ** 2) + np.minimum(d, 0)
    d = np.maximum(d, -p[:, 0])
    for i, (x, r) in enumerate(CUPS):
        near = np.abs(p[:, 0] - x) < r
        if near.any():
            for s in (-1, 1):
                q = p[near] - V(x + s * 0.18 * r, r * 0.8, s * r * 0.4)
                c = ring(q, (0, 0, 0), 0.3 * r, 0.12 * r)
                c = smax(c, -(length(q - V(0, 0.16 * r, 0)) - 0.2 * r), 0.04 * r)
                d[near] = smin(d[near], c, 0.08 * r)
    return d


def arm_color(p, n, coat):
    skin, dark, pale, spot, _ = COATS[coat]
    r = arm_radius(p[:, 0])
    y = p[:, 1] / r
    c = over(flat(p, skin), dark, 0.6 * step(0.3, -1.0, y + 0.3 * noise(p, 13)) + 0.3 * step(100, 130, p[:, 0]))
    c = freckles(p, n, c, coat, -y, 0.8)
    c = over(c, pale, 0.9 * step(0.42, 0.62, y))
    for x, k in CUPS:
        m = np.abs(p[:, 0] - x) < k
        for s in (-1, 1):
            e = length((p[m] - V(x + s * 0.18 * k, k * 0.86, s * k * 0.4)) * V(1, 0.6, 1)) / k
            t = over(c[m], np.minimum(rgb(pale) + 0.05, 1), step(0.46, 0.4, e))
            c[m] = over(t, rgb(skin) * 0.55, step(0.21, 0.13, e))
    return c


def arm_weights(p):
    t = np.clip(p[:, 0] / LENGTH * (JOINTS - 1), 0, JOINTS - 1 - 1e-4)
    i = np.floor(t).astype(int)
    f = t - i
    return {f'j{k}': (i == k) * (1 - f) + (i == k - 1) * f for k in range(JOINTS)}


CURL = 24.0


def curled(p):
    """Rolled up round its suckers. A straight arm would be left with a few long triangles, which cannot bend."""
    a, r = p[:, 0] / CURL, CURL - p[:, 1]
    return np.stack([r * np.sin(a), CURL - r * np.cos(a), p[:, 2]], -1).astype(np.float32)


def straightened(p):
    x, y = p[:, 0], CURL - p[:, 1]
    a = np.arctan2(x, y)
    a = np.where(a < -0.45, a + 2 * np.pi, a)
    return np.stack([a * CURL, CURL - np.hypot(x, y), p[:, 2]], -1).astype(np.float32)


def tentacle():
    # Finer towards the tip would be a waste: cells follow the suckers in the middle.
    parts = [Part('arm', arm_field, (-1, -11, -11), (LENGTH + 1.5, 11, 11), 0.34, arm_color, arm_weights, 2600, 0.32, line=1.0, held=(curled, straightened))]
    return Creature(parts, {f'j{k}': ((LENGTH * k / (JOINTS - 1), 0, 0), None) for k in range(JOINTS)}, 6.0, tuple(COATS), 512)
