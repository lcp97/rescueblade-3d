"""The little visitor: a big head on next to nothing, in a padded suit. Feet at y = 0, 26 high, facing +x."""
from .common import *
from .props import wear

COATS = {
    # skin, shade, suit, trim, antennae
    'green': (0x9ddb93, 0x4f9a78, 0x5d50b8, 0xffd23f, 0xff7ad0),
    'grey': (0xb9c2d0, 0x6d7a99, 0x2f7f8c, 0xff9d3c, 0x7dffea),
    'violet': (0xc6a0e8, 0x7a55b5, 0x33384f, 0x8dff7a, 0xffe27a),
    # Rare.
    'gold': (0xffd873, 0xd08a2c, 0x8f1f3a, 0xfff2c4, 0x7dffea),
}
H = V(-0.3, 22.2, 0)
EYE = V(4.35, 21.7, 3.0)
FACE = frame(EYE, (0.8, -0.02, 0.6), (-0.1, 1, 0.38))


def head(p):
    a = mirrored(p)
    d = ell(a, (-0.7, 23.4, 0), (6.1, 4.9, 6.3))
    d = smin(d, ell(a, (0.6, 19.6, 0), (4.0, 3.8, 3.7)), 3.2)
    d = smin(d, ell(a, (2.0, 17.2, 0), (1.9, 1.3, 1.5)), 1.6)
    # Cheekbones, sockets, a hint of a nose, the folds of a big brain.
    d = smin(d, ell(a, (3.3, 19.3, 2.4), (1.5, 1.0, 1.4)), 1.2)
    q = FACE(a)
    d = smax(d, -(length(q / V(1.6, 2.0, 2.75)) - 1) * 1.6, 0.5)
    d = smin(d, ell(a, (4.2, 19.2, 0), (0.42, 0.7, 0.5)), 0.7)
    # Lower lip.
    d = smin(d, chain(a, [(3.75, 16.85, 0), (3.6, 16.95, 0.7)], [0.3, 0.16]), 0.4)
    # Ears: small cones; neck.
    d = smin(d, chain(a, [(-1.0, 20.6, 4.6), (-1.6, 21.4, 6.5), (-2.0, 22.8, 7.7)], [0.95, 0.7, 0.14]), 0.6)
    d = smax(d, -ell(a, (-0.9, 21.3, 6.4), (0.4, 0.8, 0.8)), 0.3)
    d = smin(d, cap(p, (0, 14.4, 0), (0.1, 18, 0), 0.95, 1.1), 0.8)
    top = d + 0.13 * bump(p[:, 2], 0.24) * step(24.5, 26, p[:, 1])
    ant = curve([(-0.2, 26.9, 1.8), (-0.9, 29.4, 2.5), (-0.4, 31.2, 3.5), (0.6, 32.0, 4.1)], 5)
    return smin(top, chain(a, ant, np.linspace(0.42, 0.24, len(ant))), 0.5)


def head_color(p, n, coat):
    skin, dark, _, _, lamp = COATS[coat]
    a = mirrored(p)
    c = over(flat(p, skin), dark, 0.75 * step(0.1, -0.95, n[:, 1]))
    c = over(c, dark, 0.3 * step(-1, -5, p[:, 0]))
    b, _, w = cells(p, 1.9, 2)
    c = over(c, dark, 0.45 * step(0.3, 0.2, b) * step(0.45, 0.5, w) * step(22.5, 25, p[:, 1]))
    c = over(c, 0xf2808a, 0.32 * np.exp(-length(a - V(3.7, 18.9, 2.9)) ** 2 / 1.6))
    c = over(c, rgb(dark) * 0.5, 0.75 * step(1.32, 1.0, length(FACE(a) / V(3, 2.0, 2.75))) * (p[:, 0] > 1))
    # A crooked smile and two nostrils.
    y = p[:, 1] - 17.5 - 0.17 * p[:, 2] ** 2 - 0.1 * p[:, 2]
    c = over(c, 0x24302f, 0.95 * step(0.17, 0.09, np.abs(y)) * step(1.9, 1.75, np.abs(p[:, 2])) * (p[:, 0] > 1.5))
    c = over(c, rgb(dark) * 0.45, step(0.17, 0.11, np.hypot((p[:, 1] - 18.95) * 0.7, a[:, 2] - 0.27)) * (p[:, 0] > 2))
    c = over(c, rgb(dark) * 0.6, 0.6 * step(0.5, 0.2, length(a - V(-0.8, 21.3, 6.5)) - 0.3))
    return over(c, np.minimum(rgb(lamp) * 0.7 + 0.2, 1), 0.7 * step(29.5, 32, p[:, 1]))


def eyes(p):
    q = FACE(mirrored(p))
    return (length(q / V(1.45, 1.85, 2.6)) - 1) * 1.6


def eye_color(p, n, coat):
    q = FACE(mirrored(p))
    c = over(flat(p, 0x15101f), {'gold': 0x7a1f4a}.get(coat, 0x3a2f8a), 0.8 * step(0.3, -1.6, q[:, 1]))
    c = over(c, 0xffffff, step(1.05, 0.9, np.hypot((q[:, 1] - 0.72) / 0.42, (q[:, 2] - 0.9) / 0.62)) * (q[:, 0] > 0))
    return over(c, 0xbfd8ff, 0.8 * step(1.1, 0.9, np.hypot((q[:, 1] + 0.7) / 0.18, (q[:, 2] + 0.8) / 0.32)) * (q[:, 0] > 0))


def suit(p):
    a = mirrored(p)
    d = loft(p, [(5.6, 0, 1.7, 1.7, 2.1), (7, 0, 2.5, 2.4, 2.9), (8.6, 0.1, 2.5, 2.3, 2.8), (11, 0.1, 2.4, 2.2, 2.7), (13, 0, 2.1, 2.0, 2.8), (14.6, 0, 1.6, 1.6, 2.1), (15.4, 0, 1.2, 1.2, 1.3)], 2.1, axis=1)
    d = smin(d, ell(a, (0, 13.6, 2.2), (1.35, 1.3, 1.35)), 0.7)
    # Padded rolls round the middle, belt with a buckle, collar ring, a pack with two bottles.
    for y in (10.1, 11.3, 12.5):
        d = d + 0.09 * bump(p[:, 1] - y, 0.16)
    r = np.sqrt((p[:, 0] / 2.75) ** 2 + (p[:, 2] / 3.05) ** 2) - 1
    d = np.minimum(d, smax(np.abs(r) * 2.7 - 0.22, np.abs(p[:, 1] - 8.4) - 0.5, 0.2))
    d = np.minimum(d, box(p, (2.75, 8.4, 0), (0.35, 0.72, 0.85), 0.2))
    d = smin(d, ring(p, (0, 15.1, 0), 1.45, 0.5), 0.15)
    d = smin(d, box(p, (-2.5, 11.4, 0), (0.75, 2.0, 1.7), 0.4), 0.2)
    d = np.minimum(d, cap(a, (-3.0, 9.8, 0.95), (-3.0, 13, 0.95), 0.8))
    return np.minimum(d, ell(p, (2.35, 12.4, 0), (0.4, 0.95, 0.95)))


def suit_color(p, n, coat):
    skin, _, main, trim, lamp = COATS[coat]
    a = mirrored(p)
    c = over(flat(p, main), 0x140f2a, 0.3 * step(0.2, -0.9, n[:, 1]))
    for y in (10.1, 11.3, 12.5):
        c = over(c, rgb(main) * 0.55, 0.7 * bump(p[:, 1] - y, 0.12))
    c = over(c, trim, step(0.62, 0.55, np.abs(p[:, 1] - 8.4)) * step(1.98, 2.1, np.hypot(p[:, 0], p[:, 2])))
    c = over(c, 0xf7f3e4, step(0.0, 0.06, p[:, 0] - 2.86) * (np.abs(p[:, 1] - 8.4) < 0.5) * (a[:, 2] < 0.62))
    c = over(c, trim, step(0.66, 0.6, ring(p, (0, 15.1, 0), 1.45, 0.0)))
    c = over(c, 0xcdd6e4, step(0.9, 0.84, chain(a, [(-3.0, 9.8, 0.95), (-3.0, 13, 0.95)], [0, 0])) * (p[:, 0] < -2.6))
    c = over(c, trim, step(0.9, 0.84, chain(a, [(-3.0, 9.8, 0.95), (-3.0, 13, 0.95)], [0, 0])) * (np.abs(p[:, 1] - 12.4) < 0.25) * (p[:, 0] < -2.6))
    # Badge: a planet with a ring.
    y, z = p[:, 1] - 12.4, p[:, 2]
    on = p[:, 0] > 2.0
    c = over(c, 0x1b1836, step(1.0, 0.92, np.hypot(y, z)) * on)
    c = over(c, lamp, step(0.5, 0.44, np.hypot(y, z)) * on)
    return over(c, 0xffffff, on * step(0.13, 0.08, np.abs(np.hypot((y - 0.35 * z) / 0.32, z / 0.82) - 0.9)) * ((np.hypot(y, z) > 0.46) | (y < 0.3 * z)))


def limb(pts, r, fingers):
    def f(p):
        a = mirrored(p)
        d = chain(a, curve(pts, 4), np.interp(np.linspace(0, 1, 4 * (len(pts) - 1) + 1), np.linspace(0, 1, len(r)), r), 0.1)
        for q, k in fingers:
            d = smin(d, chain(a, q, k, 0.15), 0.3)
        return d
    return f


ARM = [(0, 13.9, 2.5), (0.2, 11.6, 3.7), (0.5, 9.6, 4.3), (1.3, 7.4, 4.3)]
arms = limb(ARM, [1.05, 0.72, 0.62, 0.5], [
    ([(1.4, 7.2, 4.3), (2.1, 6.0, 3.7), (2.3, 4.8, 3.5)], [0.5, 0.36, 0.42]),
    ([(1.4, 7.2, 4.3), (2.2, 5.8, 4.4), (2.5, 4.4, 4.4)], [0.5, 0.36, 0.44]),
    ([(1.4, 7.2, 4.3), (1.8, 5.9, 5.0), (2.0, 4.7, 5.3)], [0.5, 0.36, 0.42]),
    ([(1.2, 7.3, 4.0), (1.0, 6.4, 3.2), (1.3, 5.7, 2.9)], [0.45, 0.33, 0.36]),
])


def arm_color(p, n, coat):
    skin, dark, main, trim, _ = COATS[coat]
    c = over(flat(p, skin), dark, 0.6 * step(0.2, -1, n[:, 1]) + 0.35 * step(5.2, 4.3, p[:, 1]))
    c = over(c, main, step(9.5, 9.7, p[:, 1]))
    return over(c, trim, step(0.45, 0.35, np.abs(p[:, 1] - 9.7)))


def arm_field(p):
    # A cuff at the elbow.
    return smin(arms(p), ring((mirrored(p) - V(0.45, 9.7, 4.28)) @ rot('x', 0.2), (0, 0, 0), 0.62, 0.26), 0.1)


def legs(p):
    a = mirrored(p)
    d = chain(a, [(0, 7.0, 1.35), (0.45, 3.9, 1.6), (0.1, 1.5, 1.7)], [1.3, 0.85, 0.75], 0.2)
    boot = smin(ell(a, (0.9, 0.85, 1.75), (1.95, 0.95, 1.15)), cap(a, (0.05, 1.2, 1.7), (0.05, 2.2, 1.7), 1.0), 0.4)
    return np.minimum(d, smax(boot, 0.02 - p[:, 1], 0.15))


def leg_color(p, n, coat):
    _, _, main, trim, _ = COATS[coat]
    c = flat(p, main)
    c = over(c, trim, step(2.5, 2.4, p[:, 1]))
    return over(c, 0x2c2a38, step(0.42, 0.36, p[:, 1]))


def two(name, far, at, soft, sign=-1):
    """Weights of a pair of limbs: `far` takes over below y = at."""
    def f(p):
        k = step(at + soft, at - soft, p[:, 1])
        s = p[:, 2] > 0
        return {name + '0': ~s * (1 - k), name + '1': s * (1 - k), far + '0': ~s * k, far + '1': s * k}
    return f


def by_side(name):
    return lambda p: {name + '0': (p[:, 2] < 0) * 1.0, name + '1': (p[:, 2] >= 0) * 1.0}


def bulbs(p):
    return length(mirrored(p) - V(0.9, 32.3, 4.35)) - 0.95


def eye3(p):
    return ell(p, (4.9, 25.5, 0), (0.9, 1.5, 1.5))


def eye3_color(p, n, coat):
    y, z = p[:, 1] - 25.5, p[:, 2]
    r = np.hypot(y, z)
    c = over(flat(p, 0xfff6dc), 0xff5a9a, step(0.95, 0.88, r))
    c = over(c, 0x15101f, step(0.52, 0.45, r))
    return over(c, 0xffffff, step(0.25, 0.18, np.hypot(y - 0.35, z + 0.3)))


def bow(q):
    a = mirrored(q)
    d = ell(a, (0, 0, 0.62), (0.26, 0.46, 0.5))
    d = smin(d, chain(a, [(0, 0, 0.1), (0, 0.32, 0.98)], [0.2, 0.2]), 0.1)
    d = smin(d, chain(a, [(0, 0, 0.1), (0, -0.32, 0.98)], [0.2, 0.2]), 0.1)
    return np.minimum(d, length(q / V(1, 1, 0.9)) - 0.27)


def bow_color(q):
    c = over(flat(q, 0xe5304a), 0x7f1230, 0.6 * step(0.4, 0.1, np.abs(q[:, 2])))
    return over(c, 0xffffff, step(0.13, 0.1, cells(q, 0.42, 3)[0] * 0.42) * 1.0)


def alien():
    parts = [
        Part('head', head, (-7.5, 13.2, -8.6), (6.2, 33, 8.6), 0.13, head_color, 'head', 1500, 0.22, density=1.35, hidden=lambda p: p[:, 1] < 14.7),
        Part('eyes', eyes, (0.5, 17.5, -6.8), (7.5, 26, 6.8), 0.12, eye_color, by_side('eye'), 420, 0.95, line=0, density=1.5, hidden=lambda p: FACE(mirrored(p))[:, 0] < -0.55, loose=True),
        Part('suit', suit, (-4.6, 5, -4.3), (3.6, 16.2, 4.3), 0.12, suit_color, 'body', 900, 0.3, density=1.1),
        Part('arms', arm_field, (-1.6, 3.6, -6.3), (3.6, 15.2, 6.3), 0.1, arm_color, two('arm', 'elbow', 9.8, 1.0), 900, 0.15, line=0.7),
        Part('legs', legs, (-1.6, -0.2, -3.4), (3.3, 8.6, 3.4), 0.1, leg_color, two('leg', 'knee', 4.0, 0.9), 520, 0.25, line=0.8),
        Part('bulbs', bulbs, (-0.4, 31, -5.7), (2.2, 33.6, 5.7), 0.13, lambda p, n, coat: over(flat(p, COATS[coat][4]), 0xffffff, 0.6 * step(0.4, 1, n[:, 1])), 'head', 160, 0.3, 0.75, line=0, density=0.7),
        Part('eye3', eye3, (3.5, 23.5, -2), (6.2, 27.4, 2), 0.1, eye3_color, 'head', 160, 0.9, line=0.4, group='eye3', density=1.2, loose=True),
        wear('bow', bow, bow_color, (2.0, 15.1, 0), (1, 0.1, 0), (0, 1, 0), 2.0, 'body', 260, box_=1.25, gloss=0.2),
    ]
    bones = {'body': ((0, 8, 0), None), 'head': ((0, 16, 0), 'body')}
    for s, i in ((-1, '0'), (1, '1')):
        bones['arm' + i] = ((0, 14, 2.2 * s), 'body')
        bones['elbow' + i] = ((0.45, 9.8, 4.2 * s), 'arm' + i)
        bones['leg' + i] = ((0, 7, 1.3 * s), 'body')
        bones['knee' + i] = ((0.45, 4.0, 1.6 * s), 'leg' + i)
        bones['eye' + i] = (tuple((EYE * V(1, 1, s)).tolist()), 'head')
    return Creature(parts, bones, 1.45, tuple(COATS), 768)
