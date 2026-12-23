"""The whale: a humpback with a broad smile, looking along +x, its back just out of the water at y = 0."""
from .common import *
from .props import captain, captain_color, wear

COATS = {
    # back, deep shade, belly, marks
    'blue': (0x3f789a, 0x234a68, 0xf4eedd, 0x9cc7d8),
    'slate': (0x59606f, 0x2c303d, 0xe9e6e0, 0xa8aebb),
    'orca': (0x262a38, 0x11131c, 0xffffff, 0xffffff),
    # Rare: the old white one, with her scars.
    'white': (0xf3f1ec, 0xb4bccb, 0xffffff, 0xc9938c),
}
EYE = V(43.0, -0.6, 18.3)
ROWS = [
    # x, middle, up, down, half width
    (70, -4.5, 0.6, 0.8, 1.2), (68.4, -4, 5, 4.4, 9), (64, -3, 9.4, 8.4, 14), (56, -2, 13.6, 12.6, 18), (44, -1, 16.8, 16.4, 20.6), (30, 0, 18, 18.6, 21.8), (12, 0, 18.4, 18.6, 21.6),
    (-8, 0.4, 16.6, 16, 18.6), (-28, 0.8, 12.6, 12, 13), (-46, 0.6, 8.2, 8, 7.4), (-60, 0.2, 5.2, 5.2, 4.2), (-72, 0, 3.2, 3.2, 3.0), (-80, 0, 1, 1, 1.4),
]
FLUKE = [*map(tuple, smooth_outline([(-68, -3), (-68, 3), (-75, 14), (-85, 26), (-93, 33.5), (-93, 24), (-90, 12), (-85.5, 1.6), (-84, 0), (-80, -6)], 5))]
FLIPPER = [*map(tuple, smooth_outline([(0, -4), (4.6, 3), (5.4, 12), (3.2, 21), (-1.6, 30), (-8.6, 37), (-9.6, 34), (-7.8, 26), (-6.4, 16), (-6, 7), (-5.4, -4)], 5))]
FIN = [*map(tuple, smooth_outline([(-14, 10), (-19, 18), (-26, 23.4), (-32.4, 24.4), (-31, 19), (-32.6, 13), (-36, 8), (-25, 4)], 5))]
# The flipper's own axes: x forward, z out from the shoulder.
_out = V(-0.22, -0.42, 0.88)
_out = _out / np.linalg.norm(_out)
SHOULDER = V(25, -9.5, 17.5)
FL = frame(SHOULDER, _out, (0.1, 0.9, 0.4))


def mouth_line(x):
    """Height of the lips: it rises in a smile towards the eye."""
    return -5.2 - 2.2 * np.sin(np.clip((69 - x) / 26, 0, 1) * np.pi) + 5.0 * np.clip((50 - x) / 13, 0, 1) ** 2 * (x > 34)


def flippers(a):
    q = FL(a)
    u, v, w = -q[:, 2], q[:, 0], q[:, 1]
    # Knobs along the front edge.
    u = u - 0.7 * np.maximum(np.sin(v * 0.85), 0) * step(0, 4, u) * step(2, 8, v)
    return sheet(u, v, w + 0.012 * v ** 2 - 1.5, FLIPPER, 2.5, 4.5)


def flukes(p):
    z = np.abs(p[:, 2])
    y = p[:, 1] - 0.0035 * z ** 2 - 0.4 * np.sin(z * 0.2)
    return sheet(p[:, 0], z, y, FLUKE, 2.0, 5)


def skin(p):
    a = mirrored(p)
    d = loft(p, ROWS, 2.15)
    # Lower jaw: broader than the upper one, with a groove for the lips.
    y = p[:, 1] - mouth_line(p[:, 0])
    front = step(33, 39, p[:, 0])
    d = d - 1.1 * front * step(0.6, -0.8, y) * step(-13, -3, y)
    d = d + 1.1 * front * bump(y, 0.75)
    # Brow, blowhole ridge, a dimple at the end of the smile.
    d = smin(d, chain(a, [(50, 3.8, 18), (43, 6.2, 19.4), (36, 4.0, 20.4)], [1, 1.8, 1], 1), 2.6)
    d = smax(d, -(length(a - EYE) - 3.2), 0.8)
    d = smin(d, ell(a, (36.4, 1.2, 21.0), (2.2, 2.6, 1.2)), 1.6)
    d = smin(d, ell(p, (39, 16.6, 0), (6.4, 2.4, 3.8)), 2.5)
    d = smax(d, -ell(a, (38.4, 18.8, 1.2), (2.2, 1.6, 0.55), rot('y', 0.25)), 0.4)
    # Fin and the knuckles behind it.
    d = smin(d, sheet(p[:, 0], p[:, 1], p[:, 2], FIN, 1.7, 4), 3)
    for k in range(6):
        d = smin(d, ell(p, (-38 - k * 5.2, 9.6 - k * 1.05, 0), (2, 1.6 - k * 0.12, 1.3)), 1.2)
    # Knobs on the upper jaw.
    for x, h, z in KNOBS:
        d = smin(d, length(a - V(x, h, z)) - 0.95, 0.7)
    d = smin(d, flippers(a), 3)
    return smin(d, flukes(p), 2.5)


def _on(x, y):
    """Half width of the bare body at a place."""
    lo, hi = 0.0, 24.0
    for _ in range(24):
        m = (lo + hi) / 2
        if loft(V(x, y, m)[None], ROWS, 2.15)[0] < 0:
            lo = m
        else:
            hi = m
    return lo


KNOBS = [(x, h, _on(x, h) + 0.1) for x, h in ((64, -0.6), (59, 1.6), (54, 3.2), (61.5, 3.6), (56, 6.6), (50, 7.8), (58, 9), (51.5, 11.4), (45, 11), (65, 3))]


def pleats(p):
    """The throat's grooves: 0 .. 1 within a pleat."""
    a = np.arctan2(p[:, 2], -(p[:, 1] - 3))
    return np.abs(((a * 5.4) % 1) - 0.5) * 2


def pale(p):
    x, y = p[:, 0], p[:, 1]
    edge = np.interp(x, [-72, -45, -15, 10, 30, 40, 70], [-3.4, -4.6, -9.6, -8.4, -6.6, -5.8, -5.4]) + 0.9 * np.sin(x * 0.16) * (x < 34)
    lips = np.where(x > 36, mouth_line(x) - 0.4, edge)
    return step(0.6, -0.6, y - np.minimum(edge + 2, lips))


def relief(p):
    g = pale(p) * step(-16, 0, p[:, 0]) * step(66, 58, p[:, 0])
    return -0.75 * g * step(0.72, 1, pleats(p)) + 0.07 * noise(p, 2.4)


def color(p, n, coat):
    back, deep, under, mark = COATS[coat]
    a = mirrored(p)
    c = over(flat(p, back), deep, 0.75 * step(0.15, 1, n[:, 1]) + 0.2 * noise(p, 21, 3))
    c = over(c, np.minimum(rgb(back) * 1.25 + 0.04, 1), 0.5 * step(0.35, -0.3, n[:, 1]))
    b, _, w = cells(p, 5.4, 3)
    if coat == 'orca':
        # The patch behind the eye and the saddle behind the fin.
        c = over(c, mark, step(1.05, 0.95, length(((a - V(33, 5.4, 20)) @ rot('z', 0.25)) / V(8.2, 3.2, 9))))
        c = over(c, 0x8a91a3, 0.8 * step(1.1, 0.8, length((a - V(-31, 13, 5)) / V(11, 6, 9))))
    else:
        c = over(c, mark, 0.6 * step(0.24, 0.16, b) * step(0.45, 0.5, w) * step(-0.5, 0.2, n[:, 1]))
    if coat == 'white':
        for x, y, z, u in ((14, 14, 14, 0.5), (18, 12, 15.4, 0.5), (22, 9.6, 17, 0.5), (-14, 10, -12, -0.7), (52, 9, -13, 1.2)):
            q = p - V(x, y, z)
            s = np.abs(q[:, 0] * np.cos(u) + q[:, 1] * np.sin(u))
            c = over(c, mark, 0.8 * step(0.62, 0.3, s) * step(8, 6, length(q)))
    g = pale(p)
    c = c + (over(flat(p, under), rgb(under) * V(0.62, 0.66, 0.76), step(0.68, 1, pleats(p)) * step(-16, 0, p[:, 0])) - c) * g[:, None]
    # Flippers and flukes: pale underneath.
    fl = flippers(a) < 0.6
    tail = (p[:, 0] < -66) & (np.abs(p[:, 2]) > 3)
    c = over(c, back, fl * step(-0.4, 0.1, n[:, 1]) * g)
    low = (fl | tail) * step(-0.05, -0.4, n[:, 1])
    b2, _, w2 = cells(p, 3.2, 8)
    c = c + (over(flat(p, under), back, 0.8 * step(0.35, 0.25, b2) * step(0.6, 0.65, w2)) - c) * low[:, None]
    # Lips, a dark rim round the eye, warm cheeks, blowholes.
    y = p[:, 1] - mouth_line(p[:, 0])
    c = over(c, 0x16202c, 0.92 * step(0.85, 0.5, np.abs(y)) * step(35.6, 37, p[:, 0]))
    c = over(c, rgb(deep) * 0.7, 0.75 * step(4.8, 3.6, length(a - EYE)))
    c = over(c, 0xf08a8a, 0.4 * np.exp(-length(a - V(40.5, -5.6, 20.5)) ** 2 / 9))
    c = over(c, 0x0d1118, step(1.15, 0.9, length(((a - V(38.4, 18.8, 1.2)) @ rot('y', 0.25)) / V(2.2, 1.8, 0.6))))
    return c


def weights(p):
    a = mirrored(p)
    x = p[:, 0]
    f = step(3, -1, flippers(a)) * step(18, 21.5, a[:, 2] - 0.35 * (a[:, 1] + 9))
    s = p[:, 2] > 0
    out = blend(-x, ('body', 0, 1), ('tail', 26, 14), ('tail1', 50, 11), ('flukes', 71, 6))
    out = {k: v * (1 - f) for k, v in out.items()}
    out['flip0'], out['flip1'] = f * ~s, f * s
    return out


def lids(p):
    q = mirrored(p) - EYE
    d = np.abs(length(q) - 3.5) - 0.25
    return smax(d, 1.3 - q @ V(-0.2, 0.95, -0.1), 0.25)


def barnacles(p):
    d = np.full(len(p), 30.0, np.float32)
    for (x, y, z), out, r in SHELLS:
        q = frame((x, y, z), out, (0.3, 0.9, 0.2) if abs(out[1]) < 0.8 else (1, 0, 0))(p)
        h = q[:, 0]
        e = np.hypot(q[:, 1], q[:, 2])
        a = np.arctan2(q[:, 1], q[:, 2])
        rad = r * (1.15 - 0.5 * np.clip(h / r, -0.3, 1)) * (1 + 0.06 * np.cos(a * 7))
        s = smax(e - rad, np.abs(h - 0.3 * r) - 0.75 * r, 0.12 * r)
        s = smax(s, -np.maximum(e - 0.38 * r, 0.4 * r - h), 0.1 * r)
        d = np.minimum(d, s * 0.85)
    return d


SHELLS = []
for _x, _y, _r in ((62, -9.6, 1.5), (59.4, -11.4, 1.1), (59.8, -8.4, 0.9), (53, 5.4, 1.2), (50.6, 4.2, 0.85), (27, 9.4, 1.3), (24.4, 11, 0.95), (25, 7.8, 0.8)):
    for _s in (1, -1):
        _p = V(_x + (0 if _s > 0 else 2.2), _y, _on(_x, _y) * _s)
        SHELLS.append((_p, V(0.15 + (_x > 55) * 0.5, _y * 0.05, _s), _r))


def star(p):
    """A starfish that came along for the ride."""
    q = frame((52, 13.4, 5.6), (0.24, 0.9, 0.34), (1, 0, 0))(p)
    a = np.arctan2(q[:, 2], q[:, 1])
    r = np.hypot(q[:, 1], q[:, 2])
    u = np.abs(((a / (2 * np.pi) * 5) % 1) - 0.5) * 2
    e = (r - (1.9 + 3.6 * u ** 1.7)) * 0.62
    h = 1.5 - 0.2 * r - 0.5 * (1 - u) * step(0.5, 2.5, r)
    return smax(e, np.abs(q[:, 0]) - np.maximum(h, 0.3), 0.5)


def star_color(p, n, coat):
    b, _, _ = cells(p, 0.95, 1)
    return over(over(flat(p, 0xff7a3c), 0xffd9a0, step(0.3, 0.2, b)), 0xb33a1c, 0.4 * step(0.6, -0.2, n[:, 1]))


def side(name):
    return lambda p: {name + '0': (p[:, 2] < 0) * 1.0, name + '1': (p[:, 2] >= 0) * 1.0}


def whale():
    parts = [
        Part('skin', skin, (-96, -34, -53), (72, 27, 53), 0.62, color, weights, 6200, 0.42, relief=relief),
        Part('eyes', lambda p: length(mirrored(p) - EYE) - 3.2, (39, -5, -22), (47, 4, 22), 0.25, eyeball_color(0xfdfaf2, 0x5b7f9c, EYE, 3.2, (0.42, 0.05, 0.9), (0.52, 0.52), 0.8), side('eye'), 320, 0.9, line=0, density=2.4, loose=True),
        Part('lids', lids, (38.6, -5, -22.6), (47.4, 4.4, 22.6), 0.2, lambda p, n, coat: over(flat(p, COATS[coat][0]), COATS[coat][1], 0.5), side('lid'), 320, 0.4, line=0, density=0.8, loose=True),
        Part('barnacles', barnacles, (20, -14, -24), (66, 14, 24), 0.2, lambda p, n, coat: over(flat(p, 0xe6dfca), 0x6d6a62, 0.8 * step(-0.1, 0.5, noise(p, 0.9))), 'body', 700, 0.05, line=0.35, density=0.6),
        Part('star', star, (45, 8, -1), (59, 18, 12), 0.2, star_color, 'body', 360, 0.1, line=0.4, group='star'),
        wear('captain', captain, captain_color, (55, 11.2, 0), (0.93, -0.36, 0), (0.36, 0.93, 0.08), 8.2, 'body', 620, 0.1),
    ]
    bones = {'body': ((0, 0, 0), None), 'tail': ((-24, 0.6, 0), 'body'), 'tail1': ((-48, 0.5, 0), 'tail'), 'flukes': ((-70, 0, 0), 'tail1')}
    for s, i in ((-1, '0'), (1, '1')):
        bones['flip' + i] = ((25, -9.5, 17.5 * s), 'body')
        bones['eye' + i] = (tuple((EYE * V(1, 1, s)).tolist()), 'body')
        bones['lid' + i] = (tuple((EYE * V(1, 1, s)).tolist()), 'body')
    return Creature(parts, bones, 7.0, tuple(COATS))
