"""The odd cow, who has not understood what is going on. Looks along +x, hoofs at y = -15.6."""
from .common import *
from .props import shades, shades_color, wear

COATS = {
    # coat, patches, muzzle, horns, hoofs
    'holstein': (0xfaf5ea, 0x2b2528, 0xf2a7a0, 0xeadcba, 0x3a3030),
    'jersey': (0xc98d55, 0x7a4a2c, 0x3d2c2a, 0xeadcba, 0x2a2220),
    'red': (0xfaf0e0, 0xb0512c, 0xf0ae9c, 0xf0e2c0, 0x4a362c),
    # Rare.
    'strawberry': (0xff9fb6, 0xffffff, 0xd9486a, 0xfff2c8, 0x7a2a44),
}
HEAD = frame((15.2, 7.4, 0), (0.93, -0.36, 0), (0.36, 0.93, 0))
EYE = V(3.0, 1.7, 2.35)
LEGS = [(8.2, 1), (8.2, -1), (-8.4, 1), (-8.4, -1)]


def trunk(p):
    a = mirrored(p)
    d = loft(p, [(-13.2, 1.2, 1.4, 1.6, 1.4), (-12.2, 1.0, 4.4, 4.4, 4.0), (-9.4, 0.6, 6.0, 5.6, 5.9), (-5, 0, 6.1, 6.6, 6.5), (0, -0.4, 6.0, 7.2, 7.0), (5, 0, 6.2, 6.6, 6.4), (8.6, 0.9, 6.2, 6.0, 5.3), (11.4, 2.6, 5.4, 5.6, 3.8), (14, 4.8, 4.0, 4.8, 2.9), (16.2, 6.6, 2.4, 2.8, 2.2)], 2.25)
    # Hip bones, shoulders, thighs, the dewlap, a spine that shows.
    d = smin(d, ell(a, (-9.4, 4.6, 3.6), (2.4, 1.8, 1.8)), 1.8)
    d = smin(d, ell(a, (-8.8, -1.6, 4.0), (4.0, 5.4, 2.6)), 1.6)
    d = smin(d, ell(a, (7.8, -0.6, 3.9), (3.0, 5.0, 2.4)), 1.6)
    d = smin(d, ell(a, (12.4, -1.0, 0), (2.4, 3.4, 0.9)), 2)
    d = smin(d, cap(p, (-11, 6.2, 0), (9, 6.6, 0), 0.6), 0.8)
    # Udder.
    d = smin(d, ell(p, (-5.2, -7.6, 0), (3.6, 2.5, 3.1)), 0.9)
    for x in (-6.7, -3.9):
        d = smin(d, chain(a, [(x, -9.0, 1.4), (x - 0.1, -11.2, 1.6)], [0.75, 0.42]), 0.4)
    # Tail.
    t = curve([(-12.6, 4.6, 0), (-15.2, 5.0, 0.2), (-17.2, 2.2, 0.6), (-17.6, -1.6, 1.0), (-18.6, -4.6, 1.2)], 5)
    d = smin(d, chain(p, t, np.linspace(0.85, 0.42, len(t))), 0.6)
    tuft = chain(p, [(-18.3, -4, 1.2), (-18.9, -6.2, 1.2), (-18.6, -8.6, 1.1)], [0.6, 1.25, 0.1], 0.2)
    return np.minimum(d, tuft)


def legs(p):
    d = None
    for x, s in LEGS:
        front = x > 0
        k = 0.5 if front else -0.7
        z = 3.5
        q = p * V(1, 1, s)
        e = chain(q, [(x, -2.5, z), (x + (0.1 if front else 0.5), -6.2, z), (x + (0.15 if front else -0.35), -9.2, z), (x, -12.6, z)], [2.7, 1.7, 1.28, 1.05], 0.5)
        e = smin(e, ell(q, (x + (0.5 if front else -0.5), -9.2, z), (1.2, 1.25, 1.2)), 0.5)
        e = smin(e, ell(q, (x, -12.8, z), (1.25, 0.9, 1.2)), 0.4)
        hoof = loft(q - V(0, 0, z), [(-15.6, x + 0.25, 1.9, 1.6, 1.65), (-14.8, x + 0.2, 1.75, 1.5, 1.55), (-13.1, x, 1.35, 1.3, 1.3)], 2.2, axis=1)
        hoof = smax(hoof, -(np.abs(q[:, 2] - z) - 0.14 - 0.3 * step(1.4, 2.0, q[:, 0] - x) * (q[:, 1] < -13.6) + 3 * (q[:, 0] < x + 0.7)), 0.1)
        e = np.minimum(e, hoof)
        d = e if d is None else np.minimum(d, e)
    return d


def patches(p, seed=0.0):
    return noise(p + V(3.1, 0.7, 0) + seed, 7.4, 4) + 0.35 * noise(p, 3.4, 2)


def hair_relief(p):
    return 0.012 * np.sin(p[:, 0] * 5 + 2 * np.sin(p[:, 1] * 1.4)) * np.sin(p[:, 1] * 2.2 + p[:, 2] * 1.7)


def coat_color(p, coat, face=False):
    main, mark, _, _, _ = COATS[coat]
    c = flat(p, main)
    if coat == 'jersey':
        # Darker to the front, the legs and along the back; pale under the belly.
        c = over(c, mark, 0.7 * step(4, 14, p[:, 0]) + 0.5 * step(-8, -13, p[:, 1]) + 0.25 * step(3, 7, p[:, 1]))
        return over(c, 0xf0d4a8, 0.7 * step(-3.5, -7, p[:, 1]) * step(-8.6, -7.8, p[:, 1]))
    if coat == 'strawberry':
        b, _, w = cells(p, 3.4, 6)
        q = b + 0.05 * np.sin(np.arctan2(p[:, 1], p[:, 2]) * 3)
        c = over(c, 0xe5486e, 0.35 * step(2, 7, p[:, 1]))
        return over(c, mark, 0.95 * step(0.24, 0.19, q))
    m = patches(p)
    edge = step(0.12, 0.2, m)
    c = over(c, rgb(mark) * 1.5, 0.4 * bump(m - 0.14, 0.05))
    return over(c, mark, edge)


def trunk_color(p, n, coat):
    _, mark, pink, _, _ = COATS[coat]
    c = coat_color(p, coat)
    udder = step(0.9, 0.3, np.minimum(ell(p, (-5.2, -7.9, 0), (3.4, 2.2, 2.9)), np.where(p[:, 1] < -8.4, 0, 9)))
    c = over(c, 0xf6b4ac, udder)
    c = over(c, 0xd97a78, step(-10.6, -11.4, p[:, 1]) * udder)
    tuft = (p[:, 1] < -3.9) & (p[:, 0] < -16)
    c = over(c, rgb(mark if coat != 'strawberry' else 0xe5486e) * (0.8 + 0.3 * np.sin(p[:, 2:3] * 9 + p[:, 0:1] * 7)).mean() , tuft * 1.0)
    return over(c, 0x3a2430, 0.25 * step(-0.2, -1, n[:, 1]))


def leg_color(p, n, coat):
    main, mark, _, _, hoof = COATS[coat]
    c = coat_color(p, coat)
    if coat in ('holstein', 'red'):
        c = over(c, main, step(-6.5, -8, p[:, 1]))
    c = over(c, hoof, step(-12.95, -13.1, p[:, 1]))
    return over(c, 0xffffff, 0.18 * step(-13.1, -14, p[:, 1]) * step(0.2, 0.8, n[:, 0]))


def head(p):
    q = HEAD(p)
    a = mirrored(q)
    d = loft(q, [(-3.4, 0, 1.5, 1.6, 1.4), (-2.4, 0.2, 2.7, 2.6, 2.5), (0, 0.4, 3.0, 2.9, 2.9), (2.6, 0.2, 2.6, 2.6, 2.6), (5, -0.3, 2.0, 2.2, 2.1), (7, -0.7, 1.9, 2.1, 2.3), (9, -0.9, 2.0, 2.1, 2.7), (10.4, -1.0, 1.6, 1.8, 2.3), (11.2, -1.1, 0.7, 0.9, 1.1)], 2.3)
    d = smin(d, chain(a, [(3.9, 2.6, 1.3), (3.0, 3.35, 2.3), (1.6, 3.2, 3.0)], [0.5, 0.75, 0.5]), 0.6)
    d = smax(d, -ell(a, (10.7, -0.2, 1.15), (0.7, 0.42, 0.55), rot('y', -0.5)), 0.25)
    # A mouth that chews on something.
    m = curve([(11.0, -1.75, 0), (10.6, -1.9, 1.4), (9.0, -1.75, 2.5), (7.2, -1.2, 2.45)], 5)
    d = smax(d, -chain(a, m, np.linspace(0.2, 0.08, len(m))), 0.15)
    d = smin(d, ell(a, (9.4, -2.7, 0), (1.5, 0.7, 1.6)), 0.5)
    d = smax(d, -(length(a - EYE) - 1.32), 0.25)
    # Ears hang out to the sides: cupped leaves.
    e = frame((0.0, 1.5, 3.0), (-0.25, 0.05, 1), (0.1, 1, 0))(a)
    ear = ell(e, (2.3, 0, 0), (2.5, 0.75, 1.35))
    ear = smax(ear, -ell(e, (2.6, 0, 1.0), (1.9, 0.5, 1.2)), 0.2)
    d = smin(d, ear, 0.5)
    # Forelock.
    for z, l in ((0, 2.6), (0.75, 2.2), (-0.8, 2.0)):
        d = smin(d, chain(q, [(-1.6, 3.2, z * 0.5), (0.6, 4.0, z), (l, 3.3, z * 1.4)], [0.55, 0.62, 0.12], 0.2), 0.25)
    return d


def head_color(p, n, coat):
    main, mark, pink, _, _ = COATS[coat]
    q = HEAD(p)
    a = mirrored(q)
    lock = step(0.35, 0.1, chain(q, [(-1.6, 3.2, 0), (0.6, 4.0, 0), (2.4, 3.3, 0)], [1.0, 1.25, 0.8])) * (q[:, 1] > 2.9)
    if coat == 'holstein':
        c = over(flat(p, mark), main, step(1.0, 0.75, a[:, 2] - 0.12 * np.maximum(q[:, 0] - 3, 0) + 0.15 * np.sin(q[:, 0] * 2)) * step(-1.5, 0, q[:, 0]))
    elif coat == 'red':
        c = over(flat(p, main), mark, np.maximum(step(1.7, 1.3, length(a - EYE)), step(-1.2, -2, q[:, 0])))
        c = over(c, mark, step(3.2, 3.6, a[:, 2]))
    elif coat == 'jersey':
        c = over(flat(p, main), mark, 0.7 * step(4.5, 1, q[:, 0]))
        c = over(c, 0xf3dcb8, step(5.6, 6.3, q[:, 0]) * step(7.8, 7.2, q[:, 0]))
    else:
        c = coat_color(p, coat)
    c = over(c, rgb(mark if coat != 'strawberry' else 0xe5486e) * 1.15, 0.85 * lock)
    c = over(c, pink, step(7.2, 7.9, q[:, 0] + 0.25 * np.sin(q[:, 1] * 2)))
    c = over(c, rgb(pink) * 0.55, step(0.95, 0.6, length((a - V(10.7, -0.2, 1.15)) / V(0.9, 0.55, 0.65))))
    m = curve([(11.0, -1.75, 0), (10.6, -1.9, 1.4), (9.0, -1.75, 2.5), (7.2, -1.2, 2.45)], 5)
    c = over(c, rgb(pink) * 0.42, step(0.24, 0.12, chain(a, m, np.zeros(len(m)))))
    c = over(c, 0xf6b4ac, 0.9 * step(0.4, 0.0, ell(frame((0.0, 1.5, 3.0), (-0.25, 0.05, 1), (0.1, 1, 0))(a), (2.6, 0, 1.0), (1.9, 0.5, 1.2))) * (a[:, 2] > 3.5))
    # Lashes.
    e = a - EYE
    return over(c, 0x241a1c, step(1.62, 1.45, length(e)) * step(0.5, 0.8, e[:, 1]) * (e[:, 0] > -1.2))


def lids(p):
    q = mirrored(HEAD(p)) - EYE
    d = np.abs(length(q) - 1.44) - 0.1
    # She is not really awake: they cover the upper third.
    return smax(d, 0.84 - q @ V(0.25, 0.95, 0.1), 0.08)


def horns(p):
    a = mirrored(HEAD(p))
    c = curve([(-1.6, 3.0, 1.6), (-2.0, 4.2, 3.4), (-1.0, 6.0, 4.4), (0.2, 7.4, 4.0)], 5)
    return chain(a, c, np.linspace(1, 0.1, len(c)) ** 0.8 * 0.95)


def horn_color(p, n, coat):
    q = HEAD(p)
    return over(flat(p, COATS[coat][3]), 0x4a3a34, 0.85 * step(6.0, 7.2, q[:, 1]))


def head_eyes(p):
    return length(mirrored(HEAD(p)) - EYE) - 1.32


def eye_paint():
    f = eyeball_color(0xffffff, 0x6b4226, EYE, 1.32, (0.7, -0.1, 0.71), (0.52, 0.46), 0.74)
    return lambda p, n, coat: f(HEAD(p), n, coat)


def bell(p):
    c = V(12.0, 2.6, 0)
    q = (p - c) @ rot('z', 0.62)
    band = np.sqrt((np.sqrt((q[:, 0] / 1.0) ** 2 * 0 + q[:, 1] ** 2 + (q[:, 2] * 1.5) ** 2) - 5.75) ** 2)
    band = smax(band - 0.28, np.abs(q[:, 0]) - 0.75, 0.15)
    b = p - V(15.0, -4.4, 0)
    r = np.hypot(b[:, 0], b[:, 2])
    y = b[:, 1]
    prof = np.interp(y, [-2.2, -1.8, 0, 1.2, 1.9], [2.1, 1.85, 1.45, 1.1, 0.3])
    d = smax(smax(r - prof, y - 1.8, 0.4), -2.1 - y, 0.1) * 0.9
    d = smax(d, -smax(r - prof + 0.3, y - 1.2, 0.2), 0.1)
    d = np.minimum(d, length(b - V(0, -2.2, 0)) - 0.6)
    return np.minimum(np.minimum(band, d), ring(b, (0, 2.1, 0), 0.5, 0.2, axis=2))


def bell_color(p, n, coat):
    b = p - V(15.0, -4.4, 0)
    c = flat(p, 0xd23a32)
    gold = (length(b) < 3.6) & (b[:, 1] < 2.8) & (b[:, 0] > -2.4)
    c = over(c, 0xf5bf3a, gold * 1.0)
    return over(c, 0x9a6a1a, gold * (bump(b[:, 1] + 1.3, 0.14) + 0.7 * step(0.7, 0.5, length(b - V(0, -2.2, 0)))))


BLOOMS = []
for _k in range(9):
    _a = _k / 9 * 2 * np.pi
    _out = rot('z', -0.35) @ V(np.cos(_a), 0.55, np.sin(_a))
    _c = V(-0.6, 3.5, 0) + rot('z', -0.35) @ V(2.6 * np.cos(_a), 0.2, 2.6 * np.sin(_a))
    BLOOMS.append((frame(_c, _out, (0.1, 1, 0.2)), 1.12 - 0.16 * (_k % 2), (0xffffff, 0xffd23f, 0xf27a9a)[_k % 3]))


def daisies(p):
    """A wreath of flowers between the horns."""
    q = HEAD(p)
    d = ring((q - V(-0.6, 3.5, 0)) @ rot('z', -0.35), (0, 0, 0), 2.5, 0.28)
    for own, r, _ in BLOOMS:
        e = own(q)
        flat_ = np.hypot(e[:, 1], e[:, 2])
        petals = r * (0.66 + 0.34 * np.sqrt(np.abs(np.cos(2.5 * np.arctan2(e[:, 1], e[:, 2])))))
        bloom = smax(flat_ - petals, np.abs(e[:, 0] - 0.1 - 0.22 * flat_) - 0.15, 0.12)
        d = np.minimum(d, 0.75 * np.minimum(bloom, ell(e, (0.2, 0, 0), (0.24, 0.36 * r, 0.36 * r))))
    return d


def daisy_color(p, n, coat):
    q = HEAD(p)
    c = flat(p, 0x5a9a3c)
    for own, r, col in BLOOMS:
        e = own(q)
        flat_ = np.hypot(e[:, 1], e[:, 2]) / r
        on = (flat_ < 1.06) & (np.abs(e[:, 0] - 0.1 - 0.22 * flat_ * r) < 0.3)
        between = np.abs(np.cos(2.5 * np.arctan2(e[:, 1], e[:, 2])))
        c = over(c, over(flat(p, col), rgb(col) * 0.72, step(0.45, 0.1, between)), 1.0 * on)
        c = over(c, 0xe89a20 if col != 0xffd23f else 0xa85a1a, on * step(0.42, 0.36, flat_))
    return c


def leg_weights(p):
    out = {}
    k = step(-8.6, -9.9, p[:, 1])
    for i, (x, s) in enumerate(LEGS):
        on = ((p[:, 0] > 0) == (x > 0)) & ((p[:, 2] > 0) == (s > 0))
        out[f'leg{i}'] = on * (1 - k)
        out[f'knee{i}'] = on * k
    return out


def trunk_weights(p):
    h = step(11, 16, p[:, 0])
    t = step(-13, -15, p[:, 0])
    e = step(-3, -5, p[:, 1])
    return {'body': (1 - h) * (1 - t), 'head': h, 'tail': t * (1 - e), 'tuft': t * e}


def cow():
    H = 'head'
    at = lambda v: tuple((V(*v) @ np.linalg.inv(_axes()) + V(15.2, 7.4, 0)).tolist())
    parts = [
        Part('trunk', trunk, (-20.5, -12, -8), (17.6, 8, 8), 0.2, trunk_color, trunk_weights, 1500, 0.05, relief=hair_relief),
        Part('legs', legs, (-12, -15.8, -6.6), (12, 0.8, 6.6), 0.17, leg_color, leg_weights, 1000, 0.05, line=0.9, density=0.8, hidden=lambda p: p[:, 1] > -0.8),
        Part('head', head, (8, -1.5, -8.8), (28, 14, 8.8), 0.14, head_color, H, 1500, 0.08, relief=hair_relief, line=0.8, density=1.5),
        Part('horns', horns, (8, 7, -6), (20, 18, 6), 0.12, horn_color, H, 260, 0.3, line=0.6, density=0.8),
        Part('eyes', head_eyes, (15, 5, -4.5), (22, 11, 4.5), 0.1, eye_paint(), H, 240, 0.9, line=0, density=2.2, loose=True),
        Part('lids', lids, (15, 5, -4.5), (22, 11.5, 4.5), 0.08, lambda p, n, coat: over(flat(p, COATS[coat][1] if coat != 'strawberry' else 0xe5486e), 0xffffff, 0.12), H, 260, 0.05, line=0, loose=True),
        Part('bell', bell, (8, -7.8, -4.6), (18.2, 9.5, 4.6), 0.15, bell_color, 'body', 620, 0.55, line=0.6, group='bell'),
        Part('daisies', daisies, (9, 7.4, -4.4), (19, 15.4, 4.4), 0.1, daisy_color, H, 960, 0.0, line=0.5, group='daisies'),
        wear('shades', shades, shades_color, at((4.5, 1.8, 0)), (0.93, -0.36, 0), (0.36, 0.93, 0), 3.9, H, 420, 0.8),
    ]
    bones = {'body': ((0, 0, 0), None), 'head': ((12.6, 4.4, 0), 'body'), 'tail': ((-13, 4.8, 0), 'body'), 'tuft': ((-17.5, -2.5, 1), 'tail')}
    for i, (x, s) in enumerate(LEGS):
        bones[f'leg{i}'] = ((x, -4, 3.6 * s), 'body')
        bones[f'knee{i}'] = ((x, -9.2, 3.5 * s), f'leg{i}')
    return Creature(parts, bones, 2.0, tuple(COATS), 1024)


def _axes():
    f = V(0.93, -0.36, 0)
    f = f / np.linalg.norm(f)
    u = V(-f[1], f[0], 0)
    return np.stack([f, u, np.cross(f, u)], -1)
