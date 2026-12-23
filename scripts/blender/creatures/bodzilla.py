"""Bodzilla, up to the waist in the sea at y = 0: heavy hips and shoulders, a crocodile's jaw under an angry
brow, maple-leaf plates down the back. The mouth is at y = 112, the jaw's hinge at (11, 110)."""
from .common import *
from .props import lifebuoy, lifebuoy_color, shades, shades_color, wear

HINGE = (11, 110, 0)
NECK = (10, 86, 0)
EYE = V(27.2, 125.0, 10.8)
EYE_R = 5.4
ARM = (11, 65, 23)
ELBOW = (16, 47, 33)
HAND = (35, 50, 27)
TAIL = [(-38, -28, 0), (-72, -21, 6), (-98, -8, 16), (-118, 10, 20), (-128, 28, 16), (-130, 42, 10)]

COATS = {
    # hide, dark of the back, belly, glow of the plates, pattern
    'green': (0x5ba04c, 0x24563a, 0xeedd9c, 0x5fe0ff, 'blotch'),
    'violet': (0x8463bd, 0x3d2a72, 0xf2cbb0, 0xff7ad0, 'spots'),
    'orange': (0xf08c3c, 0x8a3320, 0xffe8b8, 0xffe04a, 'stripes'),
    'teal': (0x2f9ca6, 0x15506a, 0xe9efc2, 0x8dff7a, 'rings'),
}
# y, middle x, reach forward, reach back, half width
TRUNK = [
    (-62, -17, 40, 40, 38), (-20, -15, 42, 40, 40), (5, -12, 41.5, 38, 38.5), (24, -8, 37.5, 35, 34.5), (42, -4, 31, 31, 29.5), (56, 0, 28, 26, 26),
    (70, 5, 21.5, 21, 20), (82, 8, 16.5, 17, 16.2), (94, 10, 14, 15, 14.3), (104, 9.5, 12.5, 14, 13.6), (114, 9, 11, 13, 12.5), (121, 9, 6, 9, 8),
]


def arms_only(a):
    d = chain(a, [(7, 66, 19), (13, 56, 29), ELBOW, (26, 47.5, 32), HAND], [11.5, 9.4, 7.2, 6.6, 4.9], 4)
    d = smin(d, ell(a, (15, 57, 30), (8, 9, 7)), 4)
    d = smin(d, ell(a, (22, 48, 33.5), (8.5, 6, 5.6)), 3)
    # Palm and fingers, hanging a little.
    d = smin(d, ell(a, (39, 49.5, 25.8), (6.4, 4.4, 5.8)), 3)
    for pts, r in FINGERS:
        d = smin(d, chain(a, pts, r, 1.0), 1.6)
    return d


FINGERS = [
    ([(42, 50.5, 29.5), (47, 50, 31.0), (50, 46.5, 31.2)], [2.7, 2.5, 2.1]),
    ([(43, 51, 26), (48.6, 50.6, 26.3), (51.6, 47, 26.2)], [2.8, 2.6, 2.2]),
    ([(42, 50.5, 22.6), (47, 50, 21.4), (49.8, 46.6, 21)], [2.6, 2.4, 2.0]),
    ([(37, 48.5, 21.5), (39.5, 45.5, 18.6), (41.6, 43, 18)], [2.5, 2.2, 1.9]),
]


def trunk_only(a):
    d = loft(a, TRUNK, 2.15, axis=1)
    d = smin(d, ell(a, (13, 58, 10.5), (13.5, 11, 11.5)), 7)
    d = smin(d, ell(a, (1, 65, 19), (15, 14.5, 11)), 8)
    d = smin(d, cap(a, (1, 88, 7), (0, 70, 17), 8, 9), 8)
    # Shoulder blade, belly, thighs that break the water.
    d = smin(d, ell(a, (-14, 58, 13), (10, 15, 10)), 8)
    d = smin(d, ell(a, (6, 8, 0), (26, 28, 26)), 10)
    d = smin(d, ell(a, (5, -10, 29), (28, 34, 18), rot('z', -0.3)), 4.5)
    d = smin(d, ell(a, (24, 4, 31), (13, 14, 11)), 7)
    return d


def skull(p):
    a = mirrored(p)
    d = ell(a, (14, 119.5, 0), (15.5, 12, 14.2))
    d = smin(d, loft(a, [(14, 118, 10, 8, 14), (26, 118.2, 8.6, 8, 13), (38, 117.6, 6.6, 7, 11.6), (48, 117, 5.4, 6, 10), (54, 116.6, 5, 5, 7.6), (58, 116, 3.4, 3.6, 4.6), (59.6, 115.6, 1.2, 1.4, 1.6)], 2.5), 5)
    d = smin(d, chain(a, [(8, 128, 7), (20, 132.6, 10.8), (30, 130.6, 11.6), (37, 125, 8.6)], [3.4, 4.6, 4.2, 2.2], 2), 3.5)
    d = smin(d, ell(a, (12, 114, 10), (9, 8, 6.4)), 5)
    # Bridge of the nose, with ridges, and the nostrils.
    d = smin(d, chain(a, [(24, 127, 4.5), (38, 124.4, 4.6), (50, 122, 4.4)], [2.4, 2.2, 1.8], 2), 3)
    d = smin(d, ell(a, (53.6, 120.8, 4.8), (5, 3.6, 3.8)), 2.5)
    d = smax(d, -ell(a, (57, 122, 6), (2.6, 1.5, 1.7), rot('y', 0.5)), 1)
    # Pouch under the eye, then its hollow.
    d = smin(d, chain(a, [(18, 119.6, 13.4), (26, 118.6, 14.2), (33, 120, 12.4)], [1.4, 1.9, 1.3], 1), 2.4)
    d = smax(d, -ell(a, (29.6, 125.0, 12.6), (6.6, 5.0, 5.4)), 1.8)
    # Lips, wavy over the teeth, and the roof of the mouth.
    lip = [(x, 111.9 + 0.8 * np.sin(x * 0.42), z) for x, z in ((12, 14.2), (20, 14), (28, 13.4), (36, 12.4), (44, 11.2), (51, 9.4), (56, 6.6), (58.6, 2.8), (59, 0))]
    d = smin(d, chain(a, lip, [2.1] * 9, 0.5), 2)
    d = smax(d, np.where(p[:, 0] > 14, 110.4 - p[:, 1], -9), 1.2)
    d = smax(d, -ell(p, (32, 109.6, 0), (24, 5.4, 9.6)), 1.5)
    return d


def hide(p):
    a = mirrored(p)
    d = smin(trunk_only(a), arms_only(a), 5)
    # The throat makes room for the jaw.
    d = smin(d, np.maximum(skull(p), 100 - p[:, 1]), 5)
    for (y, k) in ((101, 1.0), (93, 1.2), (85, 1.0)):
        d = d + 0.55 * k * bump(p[:, 1] - y + 0.22 * (p[:, 0] - 10), 1.1) * (a[:, 2] < 40) * step(-8, 4, p[:, 0])
    return d


def belly_width(y):
    return np.interp(y, [-60, 0, 30, 56, 72, 86, 104, 112], [27, 25, 20.5, 16, 12, 9.4, 9.6, 10.5])


def belly(p):
    """0 .. 1: the pale scutes in front."""
    mid = np.interp(p[:, 1], [r[0] for r in TRUNK], [r[1] for r in TRUNK])
    on = step(0.8, -0.8, np.abs(p[:, 2]) - belly_width(p[:, 1])) * step(2, 6, p[:, 0] - mid) * step(108.5, 106.5, p[:, 1])
    a = mirrored(p)
    return on * step(1, 3, arms_only(a))


def scute(p):
    """Height within a scute 9 px high: they hang a little in the middle."""
    y = p[:, 1] + 0.012 * p[:, 2] ** 2
    return (y / np.interp(p[:, 1], [0, 60, 100], [10.5, 8, 5.6])) % 1


def hide_relief(p):
    size = np.where(p[:, 1] > 108, 3.0, np.where(p[:, 0] > 30, 3.4, 5.2))
    best, second, who = np.zeros(len(p)), np.zeros(len(p)), None
    out = np.zeros(len(p), np.float32)
    for s in (3.0, 3.4, 5.2):
        m = size == s
        if m.any():
            b, c, _ = cells(p[m], s)
            out[m] = 0.13 * s * np.sqrt(np.clip((c - b) * 2.2, 0, 1))
    w = belly(p)
    t = scute(p)
    band = 1.1 * (1 - t) * step(0, 0.12, t)
    return out * (1 - w) * (0.55 + 0.45 * step(20, -20, p[:, 0])) + band * w


def hide_color(p, n, coat):
    base, dark, pale, glow, pattern = COATS[coat]
    a = mirrored(p)
    c = flat(p, base)
    best, second, who = cells(p, 5.2)
    c = over(c, np.minimum(rgb(base) * 1.22 + 0.03, 1), 0.55 * step(0.45, 1, who))
    # Darker down the back and on top of the head, with the pattern of the coat reaching down the flanks.
    back = step(6, -26, p[:, 0] - np.interp(p[:, 1], [r[0] for r in TRUNK], [r[1] for r in TRUNK]) + 6)
    back = np.where(p[:, 1] > 112, step(125, 131, p[:, 1]) * 0.75, back)
    far = np.where(p[:, 0] < -60, step(-0.1, 0.9, n[:, 1]), 0)
    back = np.maximum(back, far)
    if pattern == 'blotch':
        mark = step(0.15, 0.4, noise(p, 15, 2) + 0.9 * back - 0.45)
    elif pattern == 'spots':
        b, _, w = cells(p, 13, 3)
        mark = np.maximum(step(0.36, 0.28, b) * step(0.25, 0.3, w) * step(-0.2, 0.3, back + 0.15), 0.75 * back)
    elif pattern == 'stripes':
        s = np.sin(p[:, 1] * 0.33 + 1.2 * np.sin(a[:, 2] * 0.12) + np.where(p[:, 0] < -50, p[:, 0] * 0.28, p[:, 0] * 0.05))
        mark = step(0.35, 0.6, s + 0.55 * back - 0.25) * step(0.02, 0.35, back + 0.12)
    else:
        b, _, w = cells(p, 17, 5)
        mark = np.maximum(bump(b - 0.3, 0.07) + 0.8 * step(0.13, 0.08, b), 0) * step(-0.2, 0.3, back + 0.2)
        mark = np.maximum(mark, 0.6 * back)
    b = belly(p)
    c = over(c, dark, 0.85 * mark * (1 - b))
    c = over(c, rgb(dark) * 0.75, 0.38 * step(0.3, 0.05, second - best) * (1 - b))
    # Belly.
    t = scute(p)
    under = over(flat(p, pale), rgb(pale) * V(0.74, 0.6, 0.5), 0.85 * step(0.2, 0.02, t) + 0.25 * step(0.55, 1, t))
    c = c + (under - c) * b[:, None]
    edge = np.abs(a[:, 2] - belly_width(p[:, 1])) * (p[:, 0] > 0) * (p[:, 1] < 107)
    c = over(c, rgb(dark), 0.4 * step(1.6, 0.4, edge) * step(4, 7, p[:, 0]) * step(1, 3, arms_only(a)) * (edge > 0))
    # Face: pale lips, warm cheeks, dark round the eyes and in the nostrils, the inside of the mouth.
    head = p[:, 1] > 108
    c = over(c, np.minimum(rgb(base) * 0.6 + rgb(pale) * 0.45, 1), 0.75 * step(114.6, 112.6, p[:, 1]) * head * step(15, 27, p[:, 0]))
    e = length(a - V(27.5, 125, 12.5))
    c = over(c, rgb(dark) * 0.7, 0.8 * step(8.0, 5.4, e) * head)
    c = over(c, 0x2a1418, step(2.4, 1.3, length((a - V(57.0, 122, 6)) / V(1.3, 0.9, 0.9))))
    mouth = head * step(-0.15, -0.5, n[:, 1]) * step(111.6, 111.1, p[:, 1] - 0.14 * np.maximum(11.5 - a[:, 2], 0)) * (p[:, 0] > 15)
    inside = over(flat(p, 0xc2405a), 0x7c1f38, 0.6 + 0.4 * np.sin(p[:, 0] * 1.5) - 0.6 * step(20, 45, p[:, 0]))
    c = c + (inside - c) * (mouth * step(13.2, 12.0, a[:, 2] + np.maximum(p[:, 0] - 30, 0) * 0.13))[:, None]
    # An old scar over the left brow.
    q = p - V(33, 129, -9.5)
    s = np.abs(q @ V(0.75, 0.62, -0.2)) + 0.05 * np.abs(q[:, 1])
    c = over(c, 0xf3b9a6, 0.85 * step(1.0, 0.5, s) * step(6.5, 5.5, length(q)) * (p[:, 2] < 0) * head)
    # Wet and dark at the waterline.
    return c * (1 - 0.35 * step(9, -4, p[:, 1] + 2 * np.sin(np.arctan2(p[:, 2], p[:, 0]) * 7)))[:, None]


def hide_weights(p):
    a = mirrored(p)
    head = step(80, 99, p[:, 1] + 0.15 * (p[:, 0] - 10))
    arm = step(-4, 7, trunk_only(a) - arms_only(a)) * (p[:, 1] < 84)
    fore = step(12, 24, a[:, 0] - 0.35 * (a[:, 1] - 47)) * arm
    out = {'body': (1 - head) * (1 - arm), 'head': head * (1 - arm)}
    for s, i in ((-1, '0'), (1, '1')):
        side = p[:, 2] * s > 0
        out['arm' + i] = arm * side * (1 - fore)
        out['elbow' + i] = arm * side * fore
    return out


def jaw(p):
    a = mirrored(p)
    d = loft(a, [(2, 107, 3, 6, 8.6), (10, 106.6, 4.6, 9.4, 12.6), (22, 106.6, 4.6, 8.8, 12), (34, 106.8, 4.2, 7.4, 10.6), (44, 107.2, 3.8, 6.6, 8.9), (50, 107.6, 3.2, 6, 6.8), (54, 108, 2.2, 4, 3.8), (55.4, 108.4, 0.8, 1, 1.2)], 2.4)
    d = smax(d, np.maximum(p[:, 1] - 111.3, -9), 1.4)
    lip = [(x, 109.9 - 0.6 * np.sin(x * 0.42), z) for x, z in ((13, 12.2), (22, 11.7), (30, 10.9), (38, 9.7), (46, 7.9), (51, 5.8), (53.6, 2.9), (54.2, 0))]
    d = smin(d, chain(a, lip, [1.9] * 8, 0.5), 1.8)
    d = smax(d, -ell(p, (31, 112.6, 0), (21, 5.6, 8)), 1.2)
    # A beard of small horns.
    for x, z, l in ((14, 11.6, 7), (22, 10.8, 5.6), (30, 9.4, 4.4), (37, 7.6, 3.4)):
        d = smin(d, cap(a, (x, 102.6, z), (x - 2.6, 101 - l, z + 1.6), 1.9, 0.3), 1.2)
    return d


def jaw_color(p, n, coat):
    base, dark, pale, _, _ = COATS[coat]
    a = mirrored(p)
    c = flat(p, base)
    best, second, who = cells(p, 3.4)
    c = over(c, rgb(dark), 0.4 * step(0.3, 0.05, second - best))
    under = over(flat(p, pale), rgb(pale) * V(0.74, 0.6, 0.5), 0.8 * step(0.18, 0.02, (p[:, 0] / 6) % 1))
    c = c + (under - c) * (step(0.1, -0.35, n[:, 1]) * step(11.5, 9.5, a[:, 2]))[:, None]
    c = over(c, np.minimum(rgb(base) * 0.6 + rgb(pale) * 0.45, 1), 0.7 * step(106.4, 108, p[:, 1]) * step(15, 27, p[:, 0]))
    wide = np.interp(p[:, 0], [10, 30, 46, 55], [11, 9.8, 7, 2.6])
    c = over(c, 0xb0324c, step(0.0, 0.35, n[:, 1] + 0.3 * (p[:, 1] < 109)) * step(wide, wide - 1.2, a[:, 2]) * (p[:, 0] > 8))
    return c


def tongue(p):
    q = p - V(0, 0.02, 0) * (p[:, :1] - 32) ** 2 * 0
    d = ell(q, (30, 108.6, 0), (17.6, 2.7, 6))
    return smax(d, -cap(p, (14, 112, 0), (45, 111.4, 0), 1.1), 1.2)


def tongue_color(p, n, coat):
    return over(flat(p, 0xf0748c), 0xc64a68, 0.8 * step(1.6, 0.2, np.abs(p[:, 2])) + 0.3 * step(0.5, 1, cells(p, 1.6)[0] * 1.4))


UPPER = [(19, 14.1, 4.2), (23.5, 14, 5.6), (28, 13.6, 4.6), (32.5, 13.1, 6.2), (37, 12.4, 4.8), (41.4, 11.8, 5.6), (46.2, 10.9, 9), (51, 9.3, 5.4), (55, 6.6, 5), (57.8, 2.7, 4.4)]
LOWER = [(21, 11.2, 3.4), (25.8, 11, 4.4), (30.2, 10.6, 3.6), (34.8, 9.9, 4.8), (39.2, 9.3, 3.8), (43.6, 8.4, 5.6), (48.6, 6.8, 4), (51.8, 4.4, 3.8), (53.4, 1.6, 3.2)]


def teeth(up):
    def f(p):
        a = mirrored(p)
        d = None
        for x, z, l in (UPPER if up else LOWER):
            y = 111.0 if up else 109.6
            z, l = (z - 0.7, l - 1.2) if up else (z, l)
            s = -1 if up else 1
            e = chain(a, [(x, y, z), (x - 0.1, y + s * l * 0.6, z * 0.995), (x - 0.7, y + s * l, z * 0.97)], [1.6, 1.1, 0.25], 0.3)
            d = e if d is None else np.minimum(d, e)
        return d
    return f


def tooth_color(p, n, coat):
    root = np.minimum(np.abs(p[:, 1] - 111.4), np.abs(p[:, 1] - 110.4))
    return over(flat(p, 0xfffbee), 0xe2bf83, 0.8 * step(1.8, 0.2, root))


def horns(p):
    a = mirrored(p)
    big = curve([(7, 127, 8.5), (0, 133, 11.6), (-7, 139, 12.6), (-9.5, 147, 11)], 5)
    low = curve([(3, 119, 12.4), (-5, 120.4, 17), (-11, 124, 19), (-14, 129, 18.4)], 5)
    d = chain(a, big, np.linspace(1, 0.08, len(big)) ** 0.8 * 3.6)
    d = np.minimum(d, chain(a, low, np.linspace(1, 0.08, len(low)) ** 0.8 * 2.8))
    # A small one on the nose and a pair of spikes over the brow.
    d = np.minimum(d, cap(p, (45, 122, 0), (43.4, 128.4, 0), 2.6, 0.3))
    return np.minimum(d, cap(a, (17, 133, 11.6), (13, 139, 14), 1.9, 0.25))


def horn_relief(p):
    return 0.22 * np.sin(length(p - V(10, 124, 0)) * 2.4)


def horn_color(p, n, coat):
    c = over(flat(p, 0xf4e6c4), 0xa87f52, 0.75 * step(17, 9, length((p - V(10, 121, 0)) * V(1, 1, 0.9))) * (p[:, 0] < 30))
    return over(c, 0xa87f52, 0.35 * step(0.5, 0.9, np.sin(length(p - V(10, 124, 0)) * 2.4)))


def claws(p):
    a = mirrored(p)
    d = None
    for pts, r in FINGERS:
        x, y, z = pts[-1]
        e = chain(a, [(x - 0.4, y + 0.6, z), (x + 2.4, y - 2.6, z), (x + 2.6, y - 6.4, z * 0.99)], [r[-1] * 0.92, 1.5, 0.25], 0.5)
        d = e if d is None else np.minimum(d, e)
    return d


def claw_color(p, n, coat):
    return over(flat(p, 0xf6ead0), 0x5a4232, 0.8 * step(45, 48.5, p[:, 1]))


def eyes(p):
    return length(mirrored(p) - EYE) - EYE_R


def lids(p):
    q = mirrored(p) - EYE
    d = np.abs(length(q) - EYE_R - 0.45) - 0.35
    # A cap that lies back over the eye; turned forward it shuts.
    return smax(d, 0.36 * EYE_R - q @ V(-0.5, 0.866, 0), 0.3)


def side_weights(*names):
    def f(p):
        s = p[:, 2] > 0
        out = {}
        for n in names:
            out[n + '0'] = (~s) * 1.0
            out[n + '1'] = s * 1.0
        return out
    return f


def tail(p):
    c = curve(TAIL, 5)
    t = np.linspace(0, 1, len(c))
    return chain(p, c, 24 * (1 - t) ** 0.9 + 1.4, 1.5)


def tail_weights(p):
    return blend(-p[:, 0] + 0.25 * p[:, 1], ('tail', 0, 1), ('tail1', 84, 14), ('tail2', 113, 12), ('tail3', 130, 8))


LEAF = [(-0.42, -0.3), (-0.5, 0.16), (-0.78, 0.36), (-0.5, 0.48), (-0.5, 0.8), (-0.2, 0.74), (-0.04, 1.16), (0.12, 0.72), (0.42, 0.7), (0.38, 0.4), (0.62, 0.2), (0.44, -0.3)]
# Along the back: y and size.
BACK = [(-7, 19), (13, 29), (37, 37), (60, 31), (78, 21), (92, 14), (103, 9.5)]


def leaves():
    out = []
    ys, mid, _, back, _ = np.array(TRUNK, np.float32).T
    at = lambda y: V(np.interp(y, ys, mid) - np.interp(y, ys, back), y, 0)
    for i, (y, s) in enumerate(BACK):
        o, along = at(y), at(y + 4) - at(y - 4)
        along /= np.linalg.norm(along)
        outw = V(-along[1], along[0], 0)
        out.append((o - outw * 1.5, along, outw + along * 0.3, s))
        if i < 5:
            for z in (-1, 1):
                side = V(5 + s * 0.12, 5, z * (6 + s * 0.34))
                out.append((o + side, along, outw + V(0, 0, z * 0.75) + along * 0.3, s * 0.52))
    c = curve(TAIL, 8)
    r = 24 * (1 - np.linspace(0, 1, len(c))) ** 0.9 + 1.4
    for k in range(9, 38, 5):
        d = c[k + 1] - c[k - 1]
        d = -d / np.linalg.norm(d)
        up = V(0, 1, 0) - d * d[1]
        up /= np.linalg.norm(up)
        if up[1] < 0:
            up = -up
        out.append((c[k] + up * r[k] * 0.9, d, up + d * 0.3, 4 + 0.8 * r[k]))
    return [(frame(o, a, u), s) for o, a, u, s in out]


def plate_field(which):
    kept = [x for i, x in enumerate(leaves()) if which(i)]

    def f(p):
        d = np.full(len(p), 60.0, np.float32)
        for fr, s in kept:
            q = fr(p) / s
            m = length(q - V(0, 0.4, 0)) < 1.1
            if m.any():
                d[m] = np.minimum(d[m], sheet(q[m, 0], q[m, 1], q[m, 2], LEAF, 0.085, 0.3) * s)
            d[~m] = np.minimum(d[~m], (length(q[~m] - V(0, 0.4, 0)) - 0.95) * s)
        return d
    return f


PLATES = leaves()


def plate_color(p, n, coat):
    base, dark, _, glow, _ = COATS[coat]
    best = np.full(len(p), 9.0)
    v, u = np.zeros(len(p)), np.zeros(len(p))
    for fr, s in PLATES:
        q = fr(p) / s
        d = length(q - V(0, 0.4, 0)) + 4 * np.abs(q[:, 2])
        m = d < best
        best[m], v[m], u[m] = d[m], q[m, 1], q[m, 0]
    c = over(flat(p, rgb(glow) * 0.72), rgb(dark) * 0.9, step(0.5, 0.0, v))
    c = over(c, rgb(glow) * 0.6 + 0.4, step(0.4, 0.95, v))
    # Veins from the foot to the points.
    a = np.arctan2(u, v + 0.25)
    return over(c, rgb(dark), 0.4 * step(0.8, 0.98, np.cos(a * 9)) * step(1.0, 0.3, v))


def bodzilla():
    H = 'head'
    parts = [
        Part('hide', hide, (-70, -61, -52), (62, 138, 52), 0.7, hide_color, hide_weights, 7600, 0.05, relief=hide_relief, line=1.0, density=1.0),
        Part('tail', tail, (-136, -56, -27), (-12, 47, 45), 0.8, hide_color, tail_weights, 1000, 0.05, relief=hide_relief, density=0.75, hidden=lambda p: p[:, 0] > -40),
        Part('jaw', jaw, (-1, 88, -17), (60, 113, 17), 0.45, jaw_color, 'jaw', 1200, 0.05, line=0.9, relief=lambda p: 0.35 * np.sqrt(np.clip(np.subtract(*cells(p, 3.4)[1::-1]) * 2, 0, 1)) * (p[:, 1] < 108), density=1.3),
        Part('tongue', tongue, (11, 104, -8), (49, 113, 8), 0.4, tongue_color, 'jaw', 160, 0.5, line=0, loose=True),
        Part('upper teeth', teeth(True), (15, 103, -16), (60, 115, 16), 0.3, tooth_color, H, 700, 0.35, line=0.25),
        Part('lower teeth', teeth(False), (15, 108, -15), (58, 118, 15), 0.3, tooth_color, 'jaw', 600, 0.35, line=0.25, loose=True),
        Part('horns', horns, (-18, 115, -23), (49, 150, 23), 0.4, horn_color, H, 600, 0.2, line=0.6, relief=horn_relief),
        Part('claws', claws, (35, 34, -34), (57, 50, 34), 0.35, claw_color, side_weights('elbow'), 420, 0.3, line=0.4),
        Part('eyes', eyes, (20, 118, -18), (34, 132, 18), 0.35, eyeball_color(0xfff3b8, {'': 0xf2a51e, 'violet': 0x7dff6a, 'orange': 0x3fb8d8, 'teal': 0xff7a3a}, EYE, EYE_R, (0.9, -0.03, 0.44), (0.26, 0.62), 0.78, True), side_weights('eye'), 380, 0.9, line=0, density=2.2, loose=True),
        Part('lids', lids, (18, 117, -19), (35, 133, 19), 0.3, lambda p, n, coat: over(flat(p, COATS[coat][0]), COATS[coat][1], 0.55), side_weights('lid'), 420, 0.05, line=0, loose=True),
        Part('plates', plate_field(lambda i: True), (-140, -20, -26), (6, 118, 34), 0.5, plate_color, plate_weights, 1900, 0.25, line=0.6, group='plates', density=0.9),
        # Off some ship, hung on a horn.
        wear('lifebuoy', lifebuoy, lifebuoy_color, (-3.6, 136.2, 12.2), (0.75, 0.65, 0), (-0.63, 0.73, -0.25), 9.8, H, 420, gloss=0.3),
        wear('shades', shades, shades_color, (34.6, 126.4, 0), (1, 0, 0), (0.05, 1, 0), 17.5, H, 520, gloss=0.8),
    ]
    bones = {
        'body': ((0, 0, 0), None), 'head': (NECK, 'body'), 'jaw': (HINGE, 'head'),
        'tail': ((-46, -14, 0), 'body'), 'tail1': ((-84, -15, 11), 'tail'), 'tail2': ((-111, 3, 19), 'tail1'), 'tail3': ((-125, 21, 17), 'tail2'),
    }
    for s, i in ((-1, '0'), (1, '1')):
        side = lambda v: (float(v[0]), float(v[1]), float(v[2]) * s)
        bones['arm' + i] = (side(ARM), 'body')
        bones['elbow' + i] = (side(ELBOW), 'arm' + i)
        bones['eye' + i] = (side(EYE), 'head')
        bones['lid' + i] = (side(EYE), 'head')
    return Creature(parts, bones, 9.0, tuple(COATS))


def plate_weights(p):
    on_tail = p[:, 0] < -57
    t = tail_weights(p)
    head = step(84, 98, p[:, 1]) * ~on_tail
    out = {k: w * on_tail for k, w in t.items()}
    out['head'] = head
    out['body'] = (1 - head) * ~on_tail
    return out
