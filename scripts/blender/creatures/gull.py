"""The seagull: gliding, looking along +x, its wings spread level. Each wing turns at the shoulder and at the wrist."""
from .common import *
from .props import captain, captain_color, shades, shades_color, wear

COATS = {
    # head and belly, back, wing tips, speckles, beak, legs, eye
    'adult': (0xfdfcf7, 0xa3b0c2, 0x272a35, None, 0xffb62e, 0xffa04a, 0xf7cf3c),
    'dark': (0xfdfcf7, 0x3c414f, 0x1b1c24, None, 0xffc23a, 0xf5b84a, 0xf3e08a),
    'young': (0xd9c7ab, 0x9a7f62, 0x3a2d26, 0x6d5443, 0x5a4a44, 0xd8a08a, 0x5b3a22),
    # Rare.
    'rose': (0xffd9de, 0xf58fa6, 0x8c2f55, None, 0x3a2a34, 0xf56a86, 0xffe27a),
    'gold': (0xffe58a, 0xf2b32c, 0xa8621a, None, 0xff8a2a, 0xff9a3a, 0x2a1a12),
}
WRIST = 7.4
EYE = V(6.55, 2.35, 0.92)

# The wing from above: x and z, front edge out to the tip and back along the feathers.
LEAD = [(1.6, 0.0), (2.6, 2.0), (4.3, 4.6), (5.0, 7.0), (4.3, 8.8), (2.4, 11.0), (-0.4, 13.0), (-3.6, 14.8)]


def fingers():
    pts = [(-4.1, 14.7)]
    for x, z, nx, nz in ((-3.0, 13.4, -5.0, 13.4), (-3.4, 12.3, -5.3, 12.0), (-3.4, 11.1, -5.2, 10.7), (-3.4, 10.0, -5.0, 9.5), (-3.4, 8.9, -4.7, 8.2)):
        pts += [(x, z), (nx + 0.1, nz + 0.3), (nx, nz - 0.1)]
    z = 7.4
    while z > 0.4:
        pts += [(-3.5, z), (-4.1, z - 0.3), (-4.0, z - 0.75)]
        z -= 0.95
    return pts + [(-3.4, 0)]


WING = [*[tuple(v) for v in curve([(x, z, 0) for x, z in LEAD], 4)[:, :2]], *fingers()]


def arch(z):
    return 1.4 + 1.5 * np.sin(np.clip(z, 0, 15) / 14 * np.pi * 0.72)


def wings(p):
    z = np.abs(p[:, 2]) - 1.2
    x = p[:, 0]
    y = p[:, 1] - arch(z)
    lead = np.interp(z, [b for _, b in LEAD], [a for a, _ in LEAD])
    back = np.clip((lead - x) / 7, 0, 1)
    e = outline(x, z, WING)
    # Thick in front, a blade behind; cambered.
    t = np.where(z < 9, 0.62, 0.62 - 0.07 * (z - 9)) * (1 - back) ** 1.5 * np.sqrt(np.clip(back * 7 + 0.05, 0, 1)) + 0.15
    y = y - 0.5 * np.sin(np.clip(back * 1.15, 0, 1) * np.pi) * step(15, 6, z)
    d = smax(np.abs(y) * 0.92 - t, e, 0.12)
    return np.where(z > -1.2, d, 5)


def feather_lines(p):
    """0 at the edge of a feather, 1 on it; also how far back the row starts."""
    z = np.abs(p[:, 2]) - 1.2
    # Flight feathers fan out towards the tip.
    fan = z + np.clip(z - 6.5, 0, 9) * 0.05 * p[:, 0]
    f = np.abs(((fan / 0.95) % 1) - 0.5) * 2
    row2 = np.abs((((fan + 0.4) / 1.1) % 1) - 0.5) * 2
    return f, row2


def wing_relief(p):
    f, g = feather_lines(p)
    z = np.abs(p[:, 2]) - 1.2
    lead = np.interp(z, [b for _, b in LEAD], [a for a, _ in LEAD])
    k = (lead - p[:, 0]) / 7
    long = 0.07 * step(0, 0.3, 1 - f) * step(0.42, 0.55, k + 0.03 * g)
    cover = 0.05 * step(0.0, 0.25, 1 - g) * step(0.5, 0.42, k) + 0.07 * step(0.56, 0.5, k + 0.05 * g ** 2)
    return long + cover


def wing_color(p, n, coat):
    body, back, tip, dots, _, _, _ = COATS[coat]
    z = np.abs(p[:, 2]) - 1.2
    f, g = feather_lines(p)
    lead = np.interp(z, [b for _, b in LEAD], [a for a, _ in LEAD])
    k = (lead - p[:, 0]) / 7
    top = step(-0.25, 0.1, n[:, 1])
    c = flat(p, body)
    c = c + (rgb(back) - c) * (top * step(0.02, 0.1, k))[:, None]
    c = over(c, rgb(back) * 0.8, 0.5 * top * step(0.5, 0.56, k + 0.05 * g ** 2))
    if dots:
        c = over(c, dots, 0.7 * top * step(0.55, 0.8, np.sin(p[:, 0] * 4.4 + g * 2) * 0.5 + 0.5))
    # White trailing edge, dark tips with a white mirror.
    edge = outline(p[:, 0], z, WING)
    c = over(c, body, step(-0.75, -0.45, edge) * step(9, 8, z) * (p[:, 0] < -2) * (dots is None))
    dark = step(8.6, 9.6, z - 0.22 * p[:, 0]) * np.where(top > 0.5, 1, 0.55)
    c = over(c, tip, dark)
    c = over(c, body, step(1.0, 0.75, np.hypot((z - 12.9) / 0.9, (p[:, 0] + 2.2) / 0.9)) * (dots is None))
    line = step(0.86, 0.98, f) * step(0.45, 0.55, k)
    return over(c, rgb(tip), 0.28 * line * (1 - 0.6 * dark))


def body(p):
    a = mirrored(p)
    d = loft(p, [(-7.6, 0.9, 0.25, 0.25, 0.6), (-6.2, 0.75, 0.55, 0.55, 1.2), (-3.8, 0.35, 1.25, 1.35, 1.8), (-1, 0, 1.95, 2.05, 2.25), (1.6, 0.05, 1.95, 2.0, 2.2), (3.4, 0.7, 1.65, 1.75, 1.75), (4.6, 1.35, 1.45, 1.45, 1.45), (5.8, 1.8, 1.35, 1.3, 1.35), (6.9, 1.75, 0.95, 0.9, 0.95), (7.6, 1.6, 0.4, 0.45, 0.45)])
    # A puffed chest, cheeks and a cross brow.
    d = smin(d, ell(a, (2.2, -0.7, 0), (2.4, 1.7, 1.9)), 0.9)
    d = smin(d, ell(a, (5.6, 1.35, 0.7), (0.9, 0.75, 0.8)), 0.5)
    d = smin(d, chain(a, [(7.25, 2.35, 0.5), (6.7, 2.95, 0.98), (5.9, 3.0, 1.15)], [0.2, 0.26, 0.14]), 0.3)
    d = smax(d, -(length(a - EYE) - 0.52), 0.15)
    # The tail: a fan.
    z = a[:, 2]
    e = outline(p[:, 0], z, [(-5.5, 0), (-5.5, 1.0), (-9.4, 2.4), (-10.3, 2.3), (-10.2, 1.75), (-10.6, 1.6), (-10.5, 1.0), (-10.9, 0.8), (-10.8, 0.25), (-11.0, 0), (-11, -1), (-5, -1)])
    tail = smax(np.abs(p[:, 1] - 0.85 + 0.03 * z * z) - 0.14, e, 0.1)
    return smin(d, tail, 0.5)


def body_relief(p):
    # Small feathers lying backwards in rows.
    a = np.arctan2(p[:, 2], p[:, 1] - 0.6)
    row = np.floor(p[:, 0] / 0.7)
    u = np.abs(((a * 2.6 + 0.5 * (row % 2)) % 1) - 0.5) * 2
    t = (p[:, 0] / 0.7) % 1
    return 0.05 * step(0, 0.35, t - 0.32 * (1 - u) ** 2) * step(6, 4, p[:, 0]) * step(-7, -5, p[:, 0]) + 0.05 * (np.abs(((np.abs(p[:, 2]) * 1.45) % 1) - 0.5) * 2 < 0.85) * (p[:, 0] < -7)


def body_color(p, n, coat):
    white, back, tip, dots, _, _, _ = COATS[coat]
    a = mirrored(p)
    c = flat(p, white)
    c = over(c, back, step(0.2, 0.55, n[:, 1] - 0.08 * (p[:, 0] - 0)) * step(3.0, 1.2, p[:, 0]) * step(-6.6, -5.2, p[:, 0]))
    c = over(c, rgb(white) * V(0.78, 0.82, 0.9), 0.7 * step(-0.1, -0.9, n[:, 1]))
    if dots:
        b, _, w = cells(p, 0.95, 2)
        c = over(c, dots, 0.65 * step(0.42, 0.3, b) * step(0.25, 0.3, w))
        c = over(c, tip, 0.8 * step(-9.2, -9.7, p[:, 0]))
    c = over(c, 0x6a5a66, 0.6 * step(0.85, 0.55, length(a - EYE)))
    return c


def beak(p):
    a = mirrored(p)
    up = curve([(6.7, 1.75, 0), (8.0, 1.85, 0), (9.3, 1.7, 0), (10.0, 1.25, 0), (10.05, 0.8, 0)], 4)
    d = chain(p * V(1, 1, 1.12), up, np.interp(np.linspace(0, 1, len(up)), [0, 0.5, 0.8, 1], [0.78, 0.56, 0.42, 0.1]))
    d = smax(d, 1.32 - 0.02 * p[:, 0] - p[:, 1] - 2 * step(9.3, 9.8, p[:, 0]), 0.08)
    return smax(d, -ell(a, (7.9, 1.95, 0.5), (0.4, 0.1, 0.14)), 0.05)


def lower(p):
    low = curve([(6.6, 1.1, 0), (8.0, 1.02, 0), (9.1, 1.02, 0), (9.55, 1.15, 0)], 4)
    d = chain(p * V(1, 1, 1.12), low, np.interp(np.linspace(0, 1, len(low)), [0, 0.5, 0.8, 1], [0.6, 0.45, 0.4, 0.1]))
    return smax(d, p[:, 1] - 1.28, 0.08)


def beak_color(p, n, coat):
    c = flat(p, COATS[coat][4])
    c = over(c, 0xffffff, 0.25 * step(0.3, 1, n[:, 1]))
    if coat in ('adult', 'dark', 'gold'):
        c = over(c, 0xe8302a, step(0.5, 0.36, length((p - V(8.95, 0.8, 0)) * V(1, 1, 0.2))) * (p[:, 1] < 1.26))
    if coat == 'young':
        c = over(c, 0x1c1a20, step(8.4, 9, p[:, 0]))
    return c


def legs(p):
    """Tucked up under the tail; turned down by a right angle at the hip they stand."""
    a = mirrored(p)
    d = chain(a, [(-1.6, -1.5, 0.85), (-3.4, -1.55, 0.9), (-5.6, -1.4, 0.95)], [0.42, 0.24, 0.24], 0.1)
    foot = outline(p[:, 1] + 1.4, a[:, 2], [(-0.15, 0.6), (-2.3, -0.05), (-2.0, 0.5), (-2.6, 0.95), (-2.0, 1.4), (-2.3, 1.95), (-0.15, 1.3), (0.5, 1.1), (0.5, 0.8)])
    x = p[:, 0] + 5.75 + 0.1 * np.cos(np.abs(a[:, 2] - 0.95) * 6) * (p[:, 1] < -1.4)
    return smin(d, smax(np.abs(x) - 0.13, foot, 0.08), 0.15)


def herring(q):
    """Its lunch, across the beak."""
    d = loft(np.stack([q[:, 2], q[:, 1], q[:, 0]], -1), [(-1.15, 0, 0.03, 0.03, 0.03), (-0.75, 0, 0.1, 0.1, 0.07), (-0.1, 0, 0.27, 0.27, 0.15), (0.45, 0, 0.27, 0.25, 0.16), (0.85, 0, 0.13, 0.14, 0.1), (0.98, 0, 0.04, 0.04, 0.04)])
    fin = sheet(q[:, 2], q[:, 1], q[:, 0], [(-0.75, 0), (-1.45, 0.4), (-1.25, 0), (-1.45, -0.4)], 0.07, 0.1)
    return smin(d, np.minimum(fin, sheet(q[:, 2], q[:, 1], q[:, 0], [(0.3, 0.2), (-0.25, 0.46), (-0.3, 0.18)], 0.06, 0.1)), 0.05)


def herring_color(q):
    c = over(flat(q, 0xdfe9f2), 0x3f7fb8, step(0.02, 0.12, q[:, 1]))
    c = over(c, 0xffffff, 0.6 * bump(q[:, 1] - 0.02, 0.03))
    c = over(c, 0xffd23f, step(0.075, 0.06, np.hypot(q[:, 2] - 0.72, q[:, 1] - 0.05)))
    return over(c, 0x14131c, step(0.04, 0.03, np.hypot(q[:, 2] - 0.72, q[:, 1] - 0.05)))


def head_weights(p):
    h = step(2.8, 4.8, p[:, 0])
    t = step(-5.2, -7, p[:, 0])
    return {'body': (1 - h) * (1 - t), 'head': h, 'tail': t}


def wing_weights(p):
    z = np.abs(p[:, 2]) - 1.2
    t = step(WRIST - 1.6, WRIST + 1.4, z + 0.12 * p[:, 0])
    s = p[:, 2] > 0
    return {'wing0': ~s * (1 - t), 'wing1': s * (1 - t), 'tip0': ~s * t, 'tip1': s * t}


def gull():
    parts = [
        Part('body', body, (-11.4, -2.9, -2.8), (8.4, 3.8, 2.8), 0.1, body_color, head_weights, 760, 0.04, relief=body_relief, density=1.15),
        Part('wings', wings, (-5.9, 0.4, -16.4), (5.6, 4.1, 16.4), 0.085, wing_color, wing_weights, 1000, 0.03, relief=wing_relief, line=0.6, density=1.0),
        Part('beak', beak, (6, 0.5, -1), (10.6, 2.8, 1), 0.06, beak_color, 'head', 130, 0.3, line=0.5, density=1.2),
        Part('lower', lower, (6, 0.2, -1), (10, 1.5, 1), 0.06, beak_color, 'jaw', 70, 0.3, line=0.5, loose=True),
        Part('eyes', lambda p: length(mirrored(p) - EYE) - 0.62, (5.6, 1.5, -1.8), (7.4, 3.2, 1.8), 0.06, eyeball_color(0xffffff, {k: v[6] for k, v in COATS.items()} | {'': 0xf7cf3c}, EYE, 0.62, (0.55, 0.0, 0.83), (0.42, 0.42), 0.85), 'head', 140, 0.8, line=0, density=2, loose=True),
        Part('legs', legs, (-6.3, -4.3, -2.3), (-0.9, -0.6, 2.3), 0.06, lambda p, n, coat: over(flat(p, COATS[coat][5]), 0x7a3a2a, 0.3 * step(0.4, 0.9, np.cos((np.abs(p[:, 2]) - 0.95) * 6) * (p[:, 1] < -1.8))), 'legs', 220, 0.1, line=0.5, density=0.7, loose=True),
        wear('herring', herring, herring_color, (8.7, 1.15, 0), (1, 0, 0.12), (0, 1, 0), 2.3, 'head', 300, 0.5, density=0.8),
        wear('captain', captain, captain_color, (5.75, 3.05, 0), (1, 0.06, 0), (-0.06, 1, 0.12), 1.35, 'head', 420, 0.1),
        wear('shades', shades, shades_color, (7.35, 2.35, 0), (1, 0, 0), (0, 1, 0), 1.75, 'head', 360, 0.8),
    ]
    bones = {'body': ((0, 0, 0), None), 'head': ((3.6, 0.9, 0), 'body'), 'jaw': ((6.6, 1.25, 0), 'head'), 'tail': ((-6, 0.8, 0), 'body'), 'legs': ((-1.6, -1.4, 0), 'body')}
    for s, i in ((-1, '0'), (1, '1')):
        bones['wing' + i] = ((0, 1.4, 1.4 * s), 'body')
        bones['tip' + i] = ((0.6, float(arch(WRIST)), (WRIST + 1.2) * s), 'wing' + i)
    return Creature(parts, bones, 0.85, tuple(COATS), 768)
