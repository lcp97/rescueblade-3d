"""The marlin, the fish of the reef and the starfish. Fish look along +x."""
from .common import *
from .props import wear

# --------------------------------------------------------------------------- marlin

MARLIN = {
    # back, flank, belly, bars, fins
    'blue': (0x1d4fae, 0x4aa8e4, 0xf1f6f3, 0x9be4ff, 0x16357f),
    'striped': (0x243a78, 0x7f9fd0, 0xf6f4ea, 0x1b2550, 0x2a2f6a),
    'black': (0x23262f, 0x5a6478, 0xdde2e6, 0x39404f, 0x15171e),
    # Rare.
    'gold': (0xc97a14, 0xffc93c, 0xfff3c4, 0xfff0a0, 0xe0641e),
}
M_EYE = V(14.4, 1.5, 2.6)
M_ROWS = [(-21, 0, 0.9, 0.9, 0.9), (-18, 0, 1.3, 1.3, 1.3), (-15, 0, 2.0, 2.0, 1.3), (-10, 0, 3.4, 3.4, 2.2), (-4, 0, 5.0, 5.0, 3.3), (2, 0, 6.2, 6.0, 4.0), (7, 0.1, 6.5, 6.0, 4.1), (12, 0.2, 5.4, 5.0, 3.6), (16, 0.3, 3.4, 3.4, 2.7), (18.6, 0.5, 1.9, 2.0, 1.7), (21, 0.8, 1.0, 1.0, 1.0), (26, 1.05, 0.6, 0.55, 0.62), (33.4, 1.4, 0.12, 0.12, 0.12)]
SAIL = [(12.4, 4.6), (11.2, 9.0), (9.6, 13.8), (8.0, 14.4), (6.2, 11.2), (3.2, 9.4), (-1, 8.6), (-6, 7.2), (-7.6, 5.4), (-7.6, 3), (12, 3)]
M_TAIL = [(-15.6, 0.6), (-19, 2.6), (-22.4, 7), (-25.6, 12.6), (-26.6, 12.2), (-23.6, 6), (-22, 2), (-21.4, 0), (-22, -2), (-23.6, -6), (-26.6, -12.2), (-25.6, -12.6), (-22.4, -7), (-19, -2.6), (-15.6, -0.6)]


def marlin_body(p):
    a = mirrored(p)
    d = loft(p, M_ROWS, 2.0)
    d = smin(d, cap(p, (16, -0.9, 0), (22.4, 0.05, 0), 1.0, 0.25), 0.5)
    # Gill cover, mouth, brow.
    g = np.sqrt((p[:, 0] - 14.5) ** 2 + (p[:, 1] * 0.95 - 0.2) ** 2)
    d = d + 0.35 * bump(g - 5.4, 0.3) * (p[:, 0] < 13)
    y = p[:, 1] - np.interp(p[:, 0], [12, 15, 19, 23], [-2.0, -1.1, -0.35, 0.25])
    d = d + 0.45 * bump(y, 0.2) * step(12.4, 13.4, p[:, 0]) * (p[:, 0] < 23)
    d = smin(d, chain(a, [(17, 2.4, 1.9), (14.8, 3.35, 2.7), (12.4, 3.0, 3.5)], [0.3, 0.55, 0.25]), 0.7)
    d = smax(d, -(length(a - M_EYE) - 1.25), 0.3)
    # Keels at the root of the tail.
    return smin(d, ell(a, (-17.4, 0, 1.2), (2.2, 0.35, 0.8)), 0.4)


def sail(p):
    return sheet(p[:, 0], p[:, 1], p[:, 2], SAIL, 0.55, 1.4)


def marlin_fins(p):
    d = sheet(p[:, 0], p[:, 1], p[:, 2], M_TAIL, 0.75, 1.6)
    d = np.minimum(d, sheet(p[:, 0], p[:, 1], p[:, 2], [(-3, -3.6), (-7.2, -8.4), (-8.6, -8.6), (-8, -5.6), (-9.6, -3), (-9.4, -2)], 0.75, 1.2))
    d = np.minimum(d, sheet(p[:, 0], p[:, 1], p[:, 2], [(-12, 2), (-13.4, 3.7), (-15, 4), (-14.6, 1.4)], 0.6, 0.6))
    return d


def pecs(p):
    q = frame((8.6, -2.4, 3.3), (-0.72, -0.36, 0.6), (0, 1, 0.45))(mirrored(p))
    return sheet(q[:, 0], q[:, 2], q[:, 1], [(-0.8, -1.4), (4, -1.7), (9, -0.9), (12.6, 0.8), (8, 1.1), (3, 1.2), (-0.8, 1.2)], 0.38, 0.8)


def rays(p, about, k):
    a = np.arctan2(p[:, 1] - about[1], p[:, 0] - about[0])
    return np.sin(a * k)


def marlin_color(p, n, coat):
    back, flank, belly, bars, fin = MARLIN[coat]
    y = p[:, 1] + 0.25 * np.sin(p[:, 0] * 0.4)
    c = over(flat(p, belly), flank, step(-2.2, -0.4, y))
    c = over(c, back, step(0.6, 2.4, y))
    m = p[:, 0] < 13.5
    s = np.sin(p[:, 0] * 1.05 + 0.18 * np.abs(p[:, 1]))
    c = over(c, bars, 0.75 * step(0.62, 0.9, s) * step(-2.6, -0.8, y) * step(5.6, 3.8, y) * m * step(-16, -13, p[:, 0]))
    c = over(c, 0xffffff, 0.35 * bump(y - 0.1, 0.35) * m)
    c = over(c, back, 0.9 * step(17, 21, p[:, 0]))
    a = mirrored(p)
    c = over(c, rgb(back) * 0.45, 0.7 * step(2.0, 1.3, length(a - M_EYE)))
    g = np.sqrt((p[:, 0] - 14.5) ** 2 + (p[:, 1] * 0.95 - 0.2) ** 2)
    c = over(c, rgb(back) * 0.5, 0.55 * bump(g - 5.3, 0.28) * (p[:, 0] < 13))
    v = p[:, 1] - np.interp(p[:, 0], [12, 15, 19, 23], [-2.0, -1.1, -0.35, 0.25])
    return over(c, 0x12172c, 0.85 * step(0.26, 0.12, np.abs(v)) * step(12.4, 13.4, p[:, 0]) * (p[:, 0] < 23.5))


def fin_color(p, n, coat):
    fin, flank = MARLIN[coat][4], MARLIN[coat][1]
    r = np.where(p[:, 0] < -15, rays(p, (-13, 0), 34), rays(p, (2, -22), 90))
    c = over(flat(p, fin), flank, 0.4 * step(0.3, 0.9, r))
    b, _, _ = cells(p, 2.6, 2)
    return over(c, MARLIN[coat][3], 0.7 * step(0.2, 0.13, b) * (p[:, 1] > 5) * (p[:, 0] > -10))


def lure(p):
    """The one that got away: a hook in the lip, a float and a bit of line."""
    hook = curve([(19.4, -0.2, 0.9), (20.8, -1.4, 1.7), (20.2, -3.6, 2.0), (18.2, -3.8, 1.8), (17.8, -2.4, 1.6)], 5)
    d = chain(p, hook, np.linspace(0.28, 0.16, len(hook)))
    line = curve([(19.4, -0.2, 0.9), (15, -5, 3.6), (9, -8.6, 5), (3, -9.6, 5.6), (-3, -12.6, 6), (-9, -12, 6.6)], 5)
    d = np.minimum(d, chain(p, line, np.full(len(line), 0.15)))
    return np.minimum(d, ell(p, (4, -10, 5.5), (1.9, 1.3, 1.3)))


def lure_color(p, n, coat):
    c = over(flat(p, 0xf4f1e6), 0xb9c2cf, (p[:, 0] > 17) * 1.0)
    f = ell(p, (4, -10, 5.5), (1.9, 1.3, 1.3)) < 0.2
    return over(c, 0xe8402e, f * step(4.1, 3.9, p[:, 0]))


def patch(p):
    """An eyepatch, on the left."""
    q = p - V(14.4, 1.5, -2.6)
    d = ell(q, (0.1, 0, -0.75), (1.75, 1.55, 0.75))
    body = loft(p, M_ROWS, 2.0)
    band = smax(np.abs(body - 0.05) - 0.16, np.abs(p[:, 0] - 14.4 + 0.35 * (p[:, 1] - 1.5)) - 0.3, 0.05)
    return np.minimum(d, band)


def marlin():
    def w(p):
        return blend(-p[:, 0], ('body', 0, 1), ('tail', 5, 5), ('tail1', 11.5, 3.5), ('fin', 17, 2.2))
    parts = [
        Part('body', marlin_body, (-22, -7.5, -5), (34, 7.5, 5), 0.2, marlin_color, w, 1500, 0.4, density=1.0),
        Part('sail', sail, (-9, 1.5, -1), (14, 15.5, 1), 0.15, fin_color, w, 300, 0.2, line=0.6, density=0.75),
        Part('fins', marlin_fins, (-28, -13.5, -1.5), (0, 13.5, 1.5), 0.15, fin_color, w, 520, 0.2, line=0.6, density=0.75),
        Part('pecs', pecs, (-3, -9, -11.5), (11, 0.5, 11.5), 0.15, fin_color, lambda p: {'pec0': (p[:, 2] < 0) * 1.0, 'pec1': (p[:, 2] >= 0) * 1.0}, 240, 0.2, line=0.5, density=0.6),
        Part('eyes', lambda p: length(mirrored(p) - M_EYE) - 1.35, (12.6, 0, -4.4), (16.2, 3.2, 4.4), 0.11, eyeball_color(0xffffff, 0xf2c230, M_EYE, 1.35, (0.4, 0, 0.92), (0.5, 0.5), 0.82), 'body', 200, 0.9, line=0, density=2.2, loose=True),
        Part('lure', lure, (-10, -13.5, 0), (22, 0.6, 7.6), 0.13, lure_color, 'body', 380, 0.4, line=0.2, group='lure', density=0.7),
        Part('patch', patch, (11.5, -5, -4.6), (17.5, 6, 4.4), 0.12, plain(0x17141c, 0.12), 'body', 320, 0.15, line=0.3, group='patch', density=0.6),
    ]
    bones = {'body': ((0, 0, 0), None), 'tail': ((-5, 0, 0), 'body'), 'tail1': ((-11, 0, 0), 'tail'), 'fin': ((-17.4, 0, 0), 'tail1'), 'pec0': ((8.6, -2.4, -3.3), 'body'), 'pec1': ((8.6, -2.4, 3.3), 'body')}
    return Creature(parts, bones, 2.8, tuple(MARLIN), 768)


# --------------------------------------------------------------------------- the reef

def small_fish(rows, dorsal, anal, tail, eye, r, wide, paint, thick=0.12, extra=None):
    """A little fish 9 px long: body, fins and eyes in one piece."""
    e = V(*eye)

    def f(p):
        a = mirrored(p)
        d = loft(p, rows, 2.0)
        fins = np.minimum(sheet(p[:, 0], p[:, 1], p[:, 2], dorsal, thick, 0.4), sheet(p[:, 0], p[:, 1], p[:, 2], tail, thick, 0.4))
        fins = np.minimum(fins, sheet(p[:, 0], p[:, 1], p[:, 2], anal, thick, 0.4))
        d = smin(d, fins, 0.25)
        q = frame((e[0] - 1.5, e[1] - 1.1, wide), (-0.75, -0.35, 0.56), (0, 1, 0.3))(a)
        d = smin(d, sheet(q[:, 0], q[:, 2], q[:, 1], [(-0.2, -0.35), (1.3, -0.6), (1.7, 0), (1.2, 0.5), (-0.2, 0.35)], 0.1, 0.3), 0.1)
        if extra:
            d = np.minimum(d, extra(p))
        return smin(d, length(a - e) - r, 0.06)

    def color(p, n, coat):
        a = mirrored(p)
        c = paint(p, a, n)
        d = length(a - e)
        front = np.hypot(a[:, 0] - e[0] - 0.08, a[:, 1] - e[1])
        eye_ = d < r + 0.05
        c = over(c, 0xffffff, eye_ * 1.0)
        c = over(c, 0x14101c, eye_ * step(r * 0.66, r * 0.56, front))
        c = over(c, 0xffffff, eye_ * step(r * 0.26, r * 0.18, np.hypot(a[:, 0] - e[0] - 0.2 * r, a[:, 1] - e[1] - 0.26 * r)))
        # A line for the mouth.
        return c
    return f, color


def _clown(p, a, n):
    c = over(flat(p, 0xff8a24), 0xd95a12, 0.6 * step(0.2, 1.8, p[:, 1]))
    for x, w in ((1.55, 0.5), (-0.9, 0.55), (-3.1, 0.3)):
        d = np.abs(p[:, 0] - x - 0.25 * np.cos(p[:, 1] * 1.3))
        c = over(c, 0x1a1420, step(w + 0.22, w + 0.12, d))
        c = over(c, 0xffffff, step(w + 0.04, w - 0.04, d))
    return over(c, 0x1a1420, step(-4.9, -5.15, p[:, 0]) + step(2.0, 2.3, np.abs(p[:, 1])) * 0.9)


def _tang(p, a, n):
    c = over(flat(p, 0x2f6be0), 0x5fb0ff, 0.5 * step(0, -1.6, p[:, 1]))
    x, y = p[:, 0], p[:, 1]
    hook = np.minimum(np.abs(y - 1.15 + 0.10 * (x - 1) ** 2 * (x > 1)) - 0.35, np.abs(np.hypot(x + 0.4, (y + 0.1) * 1.2) - 1.15) - 0.24)
    c = over(c, 0x14173a, step(0.06, -0.06, hook) * (x < 2.6) * (x > -3.0))
    return over(c, 0xffd633, step(-3.1, -3.4, x) + step(0.3, 0, np.abs(y) - 0.3 - 0.32 * (-2.4 - x)) * (x < -2.6))


def _butterfly(p, a, n):
    c = over(flat(p, 0xffe14a), 0xfff7d8, step(0.6, 2.4, p[:, 0]))
    c = over(c, 0x1c1826, step(0.42, 0.3, np.abs(p[:, 0] - 2.35 + 0.1 * p[:, 1])))
    s = np.sin((p[:, 0] - 0.7 * np.abs(p[:, 1])) * 5)
    c = over(c, 0xe8862a, 0.5 * step(0.5, 0.9, s) * step(1.4, 0.8, p[:, 0]))
    c = over(c, 0x1c1826, step(0.5, 0.42, np.hypot(p[:, 0] + 2.0, p[:, 1] - 1.75)))
    return over(c, 0xffffff, step(0.62, 0.55, np.hypot(p[:, 0] + 2.0, p[:, 1] - 1.75)) * step(0.45, 0.52, np.hypot(p[:, 0] + 2.0, p[:, 1] - 1.75)))


def _silver(p, a, n):
    c = over(flat(p, 0xeaf2f6), 0x3f78a8, step(0.35, 0.9, p[:, 1]))
    c = over(c, 0x6fd3e8, 0.8 * bump(p[:, 1] - 0.3, 0.16))
    b, _, _ = cells(p, 0.5, 2)
    c = over(c, 0xffffff, 0.35 * step(0.3, 0.2, b))
    return over(c, 0xffcf52, step(-3.3, -3.6, p[:, 0]))


def _angel(p, a, n):
    c = over(flat(p, 0xff6f61), 0x7a3fd0, step(1.6, -1.6, p[:, 0]))
    s = np.sin(p[:, 1] * 4.4 + 0.6 * np.sin(p[:, 0] * 1.4))
    c = over(c, 0xffd6e6, 0.5 * step(0.7, 0.95, s) * (p[:, 0] < 1.6))
    return over(c, 0x5fe8ff, 0.9 * step(-2.6, -3.4, p[:, 0]) + 0.8 * step(2.2, 3.2, np.abs(p[:, 1])))


def _king(p, a, n):
    c = over(flat(p, 0xffc62e), 0xfff2ac, 0.8 * step(0.3, -1.5, p[:, 1]))
    b, s, _ = cells(p * V(1, 1, 0.6), 0.75, 4)
    c = over(c, 0xd98312, 0.5 * step(0.2, 0.02, s - b) * (p[:, 0] < 2))
    return over(c, 0xff5a4a, (crown_field(p) < 0.03) * step(0.17, 0.12, np.abs(p[:, 1] - 2.25)) * (np.sin(np.arctan2(p[:, 2], p[:, 0] - 1.2) * 5) > 0.7))


def crown_field(p):
    q = p - V(1.2, 2.1, 0)
    r = np.hypot(q[:, 0], q[:, 2])
    a = np.arctan2(q[:, 2], q[:, 0])
    top = 0.42 + 0.5 * np.abs(((a / (2 * np.pi) * 5) % 1) - 0.5) * 2
    return smax(np.abs(r - 0.78 - 0.15 * q[:, 1]) - 0.11, np.maximum(-0.25 - q[:, 1], (q[:, 1] - top) * 0.7), 0.05)


SPECIES = {
    'clown': small_fish([(-3.6, 0, 0.55, 0.55, 0.3), (-2, 0, 1.1, 1.1, 0.65), (0.4, 0, 1.7, 1.7, 1.05), (2.2, 0, 1.45, 1.45, 1.0), (3.6, 0, 0.8, 0.8, 0.65), (4.2, 0, 0.2, 0.25, 0.25)], [(1.8, 1.2), (0.9, 2.5), (-0.6, 2.1), (-1.8, 2.5), (-2.6, 1.0)], [(-0.8, -1.2), (-1.4, -2.5), (-2.6, -2.0), (-2.6, -0.8)], [(-3.2, 0.4), (-4.8, 1.5), (-5.5, 0.8), (-5.6, 0), (-5.5, -0.8), (-4.8, -1.5), (-3.2, -0.4)], (2.5, 0.5, 0.72), 0.45, 0.85, _clown),
    'tang': small_fish([(-3.2, 0, 0.35, 0.35, 0.2), (-2, 0, 1.2, 1.2, 0.45), (0, 0, 2.0, 2.0, 0.75), (2, 0, 1.75, 1.75, 0.7), (3.4, -0.1, 0.85, 0.85, 0.45), (4.1, -0.25, 0.2, 0.2, 0.2)], [(2.0, 1.5), (0.6, 2.7), (-1.6, 2.4), (-2.7, 0.7)], [(1.0, -1.7), (-0.6, -2.6), (-1.9, -2.2), (-2.7, -0.7)], [(-2.9, 0.3), (-4.6, 1.9), (-4.9, 1.6), (-4.4, 0), (-4.9, -1.6), (-4.6, -1.9), (-2.9, -0.3)], (2.6, 0.5, 0.42), 0.42, 0.62, _tang),
    'butterfly': small_fish([(-2.9, 0, 0.4, 0.4, 0.2), (-1.8, 0, 1.7, 1.7, 0.4), (0, 0, 2.5, 2.4, 0.65), (1.8, 0, 1.8, 1.7, 0.6), (3.0, -0.2, 0.75, 0.7, 0.4), (4.4, -0.5, 0.18, 0.18, 0.15)], [(1.4, 1.9), (0.2, 3.1), (-1.8, 3.2), (-2.7, 1.9), (-2.7, 0.5)], [(0.4, -2.0), (-0.8, -3.0), (-2.2, -2.7), (-2.7, -0.5)], [(-2.7, 0.35), (-4.0, 1.0), (-4.3, 0), (-4.0, -1.0), (-2.7, -0.35)], (2.4, 0.4, 0.42), 0.4, 0.55, _butterfly),
    'silver': small_fish([(-3.9, 0, 0.25, 0.25, 0.15), (-2, 0, 0.75, 0.75, 0.4), (0.6, 0, 1.15, 1.25, 0.62), (2.6, 0, 0.9, 1.0, 0.55), (4.2, 0, 0.35, 0.4, 0.3), (4.6, 0, 0.12, 0.12, 0.12)], [(0.6, 0.9), (0, 1.9), (-1.0, 1.0), (-1, 0.6)], [(-1, -0.8), (-1.5, -1.5), (-2.4, -0.7), (-2.4, -0.4)], [(-3.6, 0.2), (-5.3, 1.6), (-5.4, 1.3), (-4.6, 0), (-5.4, -1.3), (-5.3, -1.6), (-3.6, -0.2)], (3.3, 0.2, 0.36), 0.34, 0.5, _silver),
    'angel': small_fish([(-2.9, 0, 0.45, 0.45, 0.2), (-1.8, 0, 1.6, 1.6, 0.45), (0.2, 0, 2.2, 2.2, 0.72), (2.0, 0, 1.7, 1.7, 0.65), (3.3, -0.1, 0.85, 0.85, 0.45), (4.0, -0.2, 0.2, 0.2, 0.2)], [(1.6, 1.8), (0.2, 2.9), (-1.8, 3.7), (-3.9, 4.2), (-2.8, 2.4), (-2.6, 0.6)], [(0.6, -1.9), (-0.8, -2.9), (-2.2, -3.6), (-3.8, -4.0), (-2.8, -2.2), (-2.6, -0.6)], [(-2.7, 0.35), (-4.3, 1.2), (-4.5, 0), (-4.3, -1.2), (-2.7, -0.35)], (2.55, 0.45, 0.44), 0.42, 0.6, _angel),
    # The rare one: the king of the reef.
    'king': small_fish([(-3.4, 0, 0.5, 0.5, 0.3), (-2, 0, 1.2, 1.2, 0.6), (0.4, 0, 2.0, 2.0, 1.1), (2.2, 0, 1.75, 1.75, 1.05), (3.6, 0, 0.9, 0.95, 0.65), (4.2, 0, 0.2, 0.25, 0.25)], [(-0.2, 1.5), (-1.2, 2.7), (-2.8, 2.6), (-2.6, 0.8)], [(-0.4, -1.6), (-1.2, -2.7), (-2.6, -2.2), (-2.6, -0.8)], [(-3.0, 0.4), (-5.0, 2.6), (-6.4, 2.8), (-5.4, 0.8), (-5.0, 0), (-5.4, -0.8), (-6.4, -2.8), (-5.0, -2.6), (-3.0, -0.4)], (2.55, 0.5, 0.78), 0.5, 0.9, _king, extra=crown_field),
}


def reeffish():
    parts = [
        Part(k, f, (-7, -4.8, -2.6), (5.2, 4.9, 2.6), 0.075, color, 'body', 330 if k != 'king' else 520, 0.25, line=0, group=k, density=1.0)
        for k, (f, color) in SPECIES.items()
    ]
    return Creature(parts, {'body': ((0, 0, 0), None)}, 0.5, ('plain',), 512, relief=False)


# --------------------------------------------------------------------------- starfish

def starfish_field(arms, deep, fat):
    def f(p):
        r = np.hypot(p[:, 0], p[:, 2])
        a = np.arctan2(p[:, 2], p[:, 0])
        u = np.abs(((a / (2 * np.pi) * arms) % 1) - 0.5) * 2
        e = (r - (deep + (3.5 - deep) * u ** fat)) * 0.6
        # A ridge along each arm.
        h = 1.15 - 0.2 * r - 0.55 * (1 - u) * step(0.3, 1.8, r)
        return smax(e, np.maximum(p[:, 1] - np.maximum(h, 0.25), -p[:, 1] - 0.15), 0.4)
    return f


def starfish_color(arms, face=False):
    """Not a colour but how to mix one: red = shade, green = pale dots and rim, blue = ink."""
    def f(p, n, coat):
        r = np.hypot(p[:, 0], p[:, 2])
        a = np.arctan2(p[:, 2], p[:, 0])
        u = np.abs(((a / (2 * np.pi) * arms) % 1) - 0.5) * 2
        dots = 0 * r
        for d in (0.95, 1.55, 2.1, 2.6):
            t = (1 - u) * np.pi / arms
            dots = np.maximum(dots, step(0.24, 0.14, np.hypot(r - d, r * t)))
        shade = 0.62 + 0.38 * step(0.0, 0.8, p[:, 1])
        ink = 0 * r
        if face:
            x, z = p[:, 0], p[:, 2]
            dots = dots * (r > 1.5)
            for s in (-1, 1):
                e = np.hypot(x - 0.35, z - s * 0.45)
                dots = np.maximum(dots, step(0.38, 0.32, e))
                ink = np.maximum(ink, step(0.22, 0.16, np.hypot(x - 0.4, z - s * 0.42)))
            ink = np.maximum(ink, step(0.12, 0.06, np.abs(np.hypot(x - 0.1, z) - 0.72)) * (x < -0.2))
        return np.stack([shade, dots, ink], -1) * step(-0.12, 0.1, p[:, 1])[:, None] * V(0, 1, 1) + np.stack([shade, 0 * r, 0 * r], -1)
    return f


def starfish():
    kinds = {'plump': (5, 1.35, 1.25, False), 'slim': (5, 0.95, 2.0, False), 'sun': (9, 1.9, 1.3, False), 'smile': (5, 1.5, 1.2, True)}
    parts = [
        Part(k, starfish_field(n, deep, fat), (-3.9, -0.3, -3.9), (3.9, 1.6, 3.9), 0.06, starfish_color(n, face), 'body', 1100 if face else 420, 0, line=0, group=k)
        for k, (n, deep, fat, face) in kinds.items()
    ]
    # No texture: painted corner by corner.
    return Creature(parts, {'body': ((0, 0, 0), None)}, 0.4, ('plain',), 0)
