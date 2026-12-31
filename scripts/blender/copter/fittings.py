"""Everything on the helicopter that is not its painted skin: rotors, skids, hoist, engine deck, cockpit, cabin, lights."""
import numpy as np

from . import shape as S
from .bag import Bag, ball, box, disc, lathe, loft, plate, rod, sweep, tube
from .shell import lying

HULL, COWL = S.HULL, S.COWLING
BOTH = {'both': True}
R90 = np.pi / 2


def on(x, y, lift=0.0):
    return HULL.at(x, y, lift)


def engine_deck(b: Bag):
    # The seam between cowling and roof.
    x = np.linspace(15.2, -33, 44)
    foot = np.stack([COWL.point(x, np.ones(44))[:, 0], np.zeros(44), COWL.point(x, np.ones(44))[:, 2]], -1)
    top = []
    for p in foot:
        ways = np.linspace(0, 0.6, 160)
        r = HULL.point(np.full(160, p[0]), ways)
        top.append([p[0], np.interp(p[2], r[:, 2], r[:, 1]) + 0.05, p[2] + 0.1])
    b.add('body', 'rubber', *tube(top, 0.3, 44, 6), **BOTH)
    # Intakes: a raised lip round the mouth, a mesh of bars, a dark throat.
    ring = S.dense(S.INTAKE, 0.7)
    w = COWL.way(ring[:, 0], ring[:, 1])
    p, n = COWL.point(ring[:, 0], w), COWL.normal(ring[:, 0], w)
    b.add('body', 'body', *sweep(p, n, [(-0.35, -1.1), (-0.3, 0.35), (0.0, 0.75), (0.45, 0.7), (0.95, 0.25), (1.2, -0.05)]), smooth=70, **BOTH)
    mid = p.mean(0)
    q = p - n * 1.5
    m = len(q)
    b.add('body', 'black', np.vstack([q, q.mean(0)]), [(i, (i + 1) % m, m) for i in range(m)], **BOTH)
    for k in range(1, 6):
        xs = 4.0 + k * 1.15
        ys = np.array([14.2, 17.9 - 0.02 * k])
        inside = np.linspace(13.6, 18.2, 80)
        ok = S.polygon_distance(np.stack([np.full(80, xs + 0.3), inside], -1), S.INTAKE) < 0.05
        if ok.sum() < 5:
            continue
        ys = inside[ok][[0, -1]]
        a = COWL.at([xs + 0.3] * 3, np.linspace(*ys, 3), -0.35)
        b.add('body', 'metal', *tube(a, 0.17, 5, 5), **BOTH)
    for y in (15.3, 16.6):
        a = COWL.at([10.0, 7.5, 4.6], [y] * 3, -0.45)
        b.add('body', 'metal', *tube(a, 0.13, 6, 5), **BOTH)
    # Exhausts: heat-stained pipes with thick lips, in a collar.
    line = np.array([[-15.0, 15.2, 5.0], [-19.0, 16.4, 6.0], [-24.6, 17.9, 6.6]])
    b.add('body', 'steel', *tube(line, lambda t: 2.0 + 0.25 * t, 12, 20, caps=False), smooth=60, **BOTH)
    b.add('body', 'hot', *tube(line[1:] + (line[2] - line[1]) * [[0.5], [0.03]], 2.42, 0, 20, caps=False), smooth=60, **BOTH)
    d = (line[2] - line[1]) / np.linalg.norm(line[2] - line[1])
    end = line[2] + d * 0.15
    up = np.array([0, 1, 0]) - d * d[1]
    up /= np.linalg.norm(up)
    side = np.cross(d, up)
    rings = []
    for r, back in ((2.42, 0.1), (2.42, -0.12), (2.2, -0.2), (2.02, -0.05), (1.95, 0.5), (1.8, 4.5)):
        a = np.arange(20) / 20 * 2 * np.pi
        rings.append(end - d * back + r * (np.cos(a)[:, None] * up + np.sin(a)[:, None] * side))
    v, f = loft(rings[:4], caps=False)
    b.add('body', 'hot', v, f, smooth=60, **BOTH)
    v, f = loft(rings[3:], caps=False)
    a, c, e = v[f[0][0]], v[f[0][1]], v[f[0][2]]
    if np.cross(c - a, e - a) @ (a - end) > 0:
        f = [q[::-1] for q in f]
    b.add('body', 'soot', v, f, smooth=60, **BOTH)
    b.add('body', 'black', rings[5], [tuple(range(20)), tuple(range(20))[::-1]], **BOTH)
    b.add('body', 'dark', *tube([line[1] - d * 1.0, line[1] + d * 0.3], 2.65, 0, 20), smooth=60, **BOTH)
    # Mast fairing, swashplate with its scissors, and the actuators.
    b.add('body', 'trim', *lathe([[6.4, 19.4], [5.0, 20.4], [3.7, 21.0], [2.8, 21.5], [2.5, 21.7]], 28, 14), smooth=70)
    b.add('body', 'dark', *lathe([[2.5, 21.6], [2.6, 21.6], [2.4, 21.9], [1.5, 22.0]], 20))
    # Oil cooler grille and a lifting eye behind the mast, fire bottle, drain.
    b.add('body', 'dark', *box(4.6, 0.5, 5.2, 0.2), at=(-13.5, 20.0, 0), rot=[('z', 0.09)])
    for k in range(5):
        b.add('body', 'metal', *box(0.36, 0.3, 4.6, 0.08, 1), at=(-15.2 + k * 0.86, 20.12 + k * 0.075, 0), rot=[('z', 0.6)])
    b.add('body', 'chrome', *tube([[-10.0, 20.2, -0.7], [-10.0, 21.3, -0.6], [-10.0, 21.3, 0.6], [-10.0, 20.2, 0.7]], 0.16, 12, 6))
    # Anti-collision light on its stand.
    b.add('body', 'dark', *lathe([[1.5, 0], [1.4, 0.7], [1.1, 0.95]], 14), at=(-20, 17.9, 0))


def rotor(b: Bag):
    # Hub, about its own middle (the rotor turns at y = 23.5).
    b.add('hub', 'metal', *lathe([[1.25, -1.9], [1.25, -0.9], [2.4, -0.75], [2.7, -0.4], [2.7, 0.35], [2.3, 0.7], [0, 0.8]], 24))
    b.add('hub', 'chrome', *lathe([[1.05, -2.6], [1.05, -1.8]], 16))
    b.add('hub', 'body', *lathe([[2.35, 0.62], [2.42, 1.05], [2.2, 1.75], [1.5, 2.45], [0.6, 2.78], [0, 2.82]], 24, 16), smooth=70)
    b.add('hub', 'belly', *lathe([[2.44, 0.98], [2.52, 1.05], [2.52, 1.35], [2.4, 1.45]], 24))
    b.add('hub', 'chrome', *ball(0.42, 10, 7), at=(0, 2.85, 0))
    b.add('hub', 'dark', *lathe([[1.4, -1.75], [2.75, -1.7], [2.9, -1.5], [2.75, -1.3], [1.4, -1.25]], 24))
    # One arm; the game turns three more like it. x runs outwards.
    b.add('arm', 'metal', *box(4.2, 1.15, 2.5, 0.35, 3, (1, 0.86)), at=(3.6, 0.05, 0))
    b.add('arm', 'dark', *box(1.5, 1.7, 3.3, 0.5, 3), at=(6.2, 0.02, 0))
    b.add('arm', 'metal', *loft([oval(7.0, 1.15, 1.5), oval(7.7, 1.0, 1.42), oval(9.4, 0.66, 1.42), oval(9.9, 0.55, 1.3)]), smooth=55)
    for z in (-0.95, 0.95):
        b.add('arm', 'chrome', *disc(0.36, 1.95, 10, 0.08), at=(6.2, 0.05, z))
        b.add('arm', 'chrome', *disc(0.27, 1.45, 8, 0.06), at=(8.6, 0.05, z * 0.8))
    b.add('arm', 'rubber', *tube([[2.4, -0.15, -1.75], [6.0, -0.15, -1.95]], 0.46, 0, 10))
    b.add('arm', 'chrome', *tube([[4.9, -0.15, -1.9], [6.4, -0.15, -1.98]], 0.24, 0, 8))
    b.add('arm', 'chrome', *rod((2.5, -1.5, 1.6), (4.7, -0.1, 1.95), 0.2, 7))
    for p in ((2.5, -1.5, 1.6), (4.7, -0.1, 1.95)):
        b.add('arm', 'dark', *ball(0.42, 8, 6), at=p)
    blade(b)


def oval(x, h, w, n=14):
    q = np.arange(n) / n * 2 * np.pi
    return np.stack([np.full(n, x), 0.05 + h * np.sign(np.cos(q)) * np.abs(np.cos(q)) ** 0.7, w * np.sign(np.sin(q)) * np.abs(np.sin(q)) ** 0.7], -1)


def section(x, chord, thick, twist, y, z, n=8):
    """A wing section: round leading edge at -z, thin behind."""
    q = np.arange(2 * n) / (2 * n) * 2 * np.pi
    c = 0.5 - 0.5 * np.cos(q)  # 0 leading .. 1 trailing
    t = 1.45 * np.sqrt(np.maximum(c, 0)) * (1 - c) ** 0.8 * thick * np.sign(np.sin(q)) * np.where(np.sin(q) > 0, 0.62, 0.42)
    zz, yy = (c - 0.3) * chord, t
    s, k = np.sin(twist), np.cos(twist)
    return np.stack([np.full(2 * n, x), y + yy * k - zz * s, z + zz * k + yy * s], -1)


def blade(b: Bag):
    # Straight for most of its length, then forward and back again to a swept, narrow tip.
    xs = [8.6, 9.6, 11.2, 13.2, 17, 21, 25, 29, 33, 34.9, 36.2, 37.4, 39.5, 41.4, 43.0, 44.2, 45.0, 45.4]
    def ring(x):
        t = (x - 8.6) / 36.8
        root = S.smoothstep(8.6, 13.2, x)
        chord = (1.7 + 2.1 * root) * (1 - 0.1 * t)
        fore = -0.7 * S.smoothstep(33, 39.5, x) + 2.7 * S.smoothstep(39.0, 46.6, x)
        chord *= 1 + 0.08 * S.bump(x - 39.5, 3.0)
        chord *= 1 - 0.66 * S.smoothstep(41.0, 45.6, x)
        thick = (0.95 - 0.5 * root) * (1 - 0.3 * t)
        return section(x, chord, thick, 0.17 * (1 - t), 0.05 - 1.25 * t * t + 0.5 * S.smoothstep(42, 46, x) * 0.2, fore)
    rings = [ring(x) for x in xs]
    bands = [(0, 9, 'blade'), (9, 10, 'belly'), (10, 11, 'blade'), (11, len(xs) - 1, 'tip')]
    for i, j, role in bands:
        v, f = loft(rings[i:j + 1], caps=False)
        if j == len(xs) - 1:
            m = len(rings[0])
            f = f + [tuple((j - i) * m + k for k in range(m))[::1]]
        b.add('arm', role, v, f, smooth=50)
    # A strip of steel along the leading edge.
    edge = []
    for x in np.linspace(14, 34.4, 12):
        r = ring(x)
        edge.append(r[[14, 15, 0, 1, 2]] + (0, 0, -0.035) + (r[[14, 15, 0, 1, 2]] - r[4]) * 0.012)
    m = 5
    v = np.concatenate(edge)
    f = [(i * m + k, i * m + k + 1, (i + 1) * m + k + 1, (i + 1) * m + k) for i in range(len(edge) - 1) for k in range(m - 1)]
    a, c, d = v[f[1][0]], v[f[1][1]], v[f[1][2]]
    if np.cross(c - a, d - a)[2] > 0:
        f = [q[::-1] for q in f]
    b.add('arm', 'steel', v, f, smooth=70)
    # Trim tabs near the tip.
    b.add('arm', 'dark', *box(2.6, 0.12, 0.8, 0.03, 1), at=(31.5, -0.62, 2.45), rot=[('x', 0.05)])


def tail(b: Bag):
    fx, fy = S.FIN_AT
    # Stator vanes, the gearbox they hold, and its cover (about the duct's middle).
    b.add('fin', 'dark', *lathe([[1.9, -1.5], [2.05, -1.0], [1.95, 0.6], [1.3, 1.5], [0, 1.8]], 18, 12), rot=[('x', R90)], at=(0, 0, 1.0), smooth=70)
    for i in range(7):
        a = i / 7 * 2 * np.pi + 0.3
        c, s = np.cos(a), np.sin(a)
        ring = []
        for r in (1.6, 4.6, 7.75):
            k = np.arange(8) / 8 * 2 * np.pi
            w = 0.62
            p = np.stack([np.full(8, r), np.cos(k) * 0.24, 1.35 + np.sin(k) * w], -1)
            ring.append(np.stack([p[:, 0] * c - p[:, 1] * s, p[:, 0] * s + p[:, 1] * c, p[:, 2]], -1))
        b.add('fin', 'metal', *loft(ring), smooth=60)
    b.add('fin', 'belly', *lathe([[7.42, 2.3], [7.6, 2.85], [8.1, 3.16], [8.7, 3.16], [8.95, 2.98]], 40, caps=False), rot=[('x', R90)], smooth=70)
    b.add('fin', 'belly', *lathe([[7.42, 2.3], [7.6, 2.85], [8.1, 3.16], [8.7, 3.16], [8.95, 2.98]], 40, caps=False), rot=[('x', -R90)], smooth=70)
    # Lining of the duct.
    v, f = lathe([[7.42, -2.35], [7.42, -1.2], [7.42, 0.0], [7.42, 1.2], [7.42, 2.35]], 40, caps=False)
    b.add('fin', 'metal', v, [q[::-1] for q in f], rot=[('x', R90)], smooth=70)
    # Tail skid, and a cap for the light on the tip.
    b.add('fin', 'dark', *tube([[-7.4, -11.8, 0], [-8.4, -13.6, 0], [-10.4, -14.4, 0], [-12.6, -14.2, 0]], 0.38, 12, 8))
    b.add('fin', 'dark', *box(1.8, 0.5, 1.1, 0.2), at=(-12.4, 20.3, 0))
    # Shrouded rotor: ten blades at uneven angles, for the quiet.
    for i in range(10):
        a = i / 10 * 2 * np.pi + (i % 2) * 0.13
        rings = []
        for r, ch, tw in ((1.5, 1.5, 0.95), (3.0, 1.75, 0.8), (5.2, 1.7, 0.62), (7.15, 1.5, 0.48)):
            s = section(r, ch, 0.34, tw, 0, 0, 5)
            # Its axis of turning is z here.
            p = np.stack([s[:, 0], -s[:, 2], s[:, 1]], -1)
            rings.append(np.stack([p[:, 0] * np.cos(a) - p[:, 1] * np.sin(a), p[:, 0] * np.sin(a) + p[:, 1] * np.cos(a), p[:, 2]], -1))
        b.add('tailrotor', 'accent' if i % 5 == 0 else 'white', *loft(rings), smooth=50)
    b.add('tailrotor', 'dark', *lathe([[0, -1.15], [1.0, -1.05], [1.65, -0.6], [1.75, 0.5], [0, 0.6]], 18, 12), rot=[('x', -R90)], smooth=60)
    # Stabiliser with its end plates, and small fences where it meets the boom.
    rings = []
    for z in (2.4, 5.0, 8.0, 11.0, 13.2):
        t = (z - 2.4) / 10.8
        r = section(z, 7.2 - 2.0 * t, 1.25 - 0.45 * t, 0.0, 0, 0, 8)
        rings.append(np.stack([-41.6 - r[:, 2] - 2.0 * t, 9.6 + r[:, 1] + 0.3 * t, np.full(len(r), z)], -1))
    b.add('body', 'belly', *loft(rings), smooth=50, **BOTH)
    b.add('body', 'rubber', *box(6.4, 1.5, 0.5, 0.2), at=(-43.2, 9.6, 3.55), **BOTH)
    out = S.rounded([[4.4, -2.2], [1.2, -4.6], [-2.6, -4.9], [-4.4, -3.6], [-7.2, 5.4], [-7.0, 6.6], [-4.4, 6.7], [-0.6, 4.6]], [1, 1.2, 1, 1, 0.8, 0.8, 1, 1.6], 4)
    lean = [('x', 0.09)]
    for lo, hi, role in ((-9, 2.2, 'body'), (2.2, 3.2, 'belly'), (3.2, 9, 'stripe')):
        v, f = plate(cut(out, lo, hi), 0.95, 0.24, 2)
        b.add('body', role, v, f, at=(-44.4, 9.9, 13.6), rot=lean, **BOTH)


def cut(poly, lo, hi):
    """The part of a side view polygon between two heights."""
    p = [tuple(q) for q in poly]
    for level, keep_above in ((lo, True), (hi, False)):
        out = []
        for a, b in zip(p, p[1:] + p[:1]):
            ia, ib = (a[1] >= level) == keep_above, (b[1] >= level) == keep_above
            if ia:
                out.append(a)
            if ia != ib:
                t = (level - a[1]) / (b[1] - a[1])
                out.append((a[0] + (b[0] - a[0]) * t, level))
        p = out
    return np.array(p)


def skids(b: Bag):
    B = {'both': True}
    n = 'skids'
    b.add(n, 'dark', *tube([[-23.4, -14.7, 11.4], [-22, -14.95, 11.4], [-10, -15, 11.4], [8, -15, 11.4], [16, -14.8, 11.4], [20.4, -13.2, 11.4], [23.0, -10.2, 11.4], [23.6, -9.2, 11.4]], 1.05, 34, 12), smooth=60, **B)
    b.add(n, 'chrome', *ball(1.08, 12, 8), at=(-23.4, -14.7, 11.4), **B)
    b.add(n, 'chrome', *ball(1.08, 12, 8), at=(23.6, -9.2, 11.4), **B)
    for x, l in ((-14, 11), (6, 13)):
        b.add(n, 'grey', *box(l, 0.55, 1.9, 0.2), at=(x, -15.85, 11.4), **B)
    # Floats, packed in their covers and strapped down.
    for x in (12.2, -15.6):
        prof = [[0, -4.4], [1.0, -4.3], [1.62, -3.7], [1.75, -3.0], [1.75, -2.1], [1.75, -1.3], [1.75, -0.5], [1.75, 0.5], [1.75, 1.3], [1.75, 2.1], [1.75, 3.0], [1.62, 3.7], [1.0, 4.3], [0, 4.4]]
        b.add(n, 'accent', *lathe(prof, 14), rot=[('z', R90)], at=(x, -12.75, 11.7), smooth=60, **B)
        for dx in (-2.6, 0, 2.6):
            b.add(n, 'strap', *lathe([[1.7, -0.32], [1.86, -0.3], [1.86, 0.3], [1.7, 0.32]], 14, caps=False), rot=[('z', R90)], at=(x + dx, -12.75, 11.7), **B)
            b.add(n, 'chrome', *box(0.7, 0.5, 0.24, 0.08, 1), at=(x + dx, -12.4, 13.55), **B)
    # Step along the doors, with treads.
    b.add(n, 'dark', *box(18.4, 0.5, 2.7, 0.2), at=(-2.6, -12.5, 13.5), **B)
    for k in range(11):
        b.add(n, 'grey', *box(0.4, 0.2, 2.2, 0.06, 1), at=(-10.6 + k * 1.6, -12.2, 13.5), **B)
    for x in (-9.0, 4.4):
        b.add(n, 'dark', *rod((x, -12.6, 13.2), (x, -14.6, 11.6), 0.36, 7), **B)
    # The bows between them, with their fairings.
    for x in (-9.4, 9.0):
        half = [[x, -14.9, 11.4], [x + 0.2, -13.6, 11.3], [x + 0.4, -11.9, 9.9], [x + 0.5, -11.1, 6.6], [x + 0.5, -10.9, 0]]
        full = half + [[p[0], p[1], -p[2]] for p in half[-2::-1]]
        b.add(n, 'dark', *tube(full, 0.92, 30, 10, squash=1.5, up=(0, 1, 0)), smooth=60)
        b.add(n, 'metal', *lathe([[1.35, -1.2], [1.45, -0.8], [1.45, 0.8], [1.35, 1.2]], 12), at=(x, -14.95, 11.4), rot=[('z', R90)], **B)
        b.add(n, 'chrome', *disc(0.3, 3.2, 8, 0.06), at=(x, -14.4, 11.4), **B)


HOIST = np.array([-8.5, 0, 0])


def hoist(b: Bag):
    n = 'body'
    at = lambda *p: np.array(p, float) + HOIST
    foot = COWL.at(-8.5, 15.2)[2]
    # A bracket on the cowling, the arm over the door, a brace.
    b.add(n, 'dark', *box(4.2, 4.0, 0.7, 0.2), at=at(0, 15.0, foot + 0.1), rot=[('x', -0.12)])
    for dx in (-1.5, 1.5):
        for y in (13.7, 16.3):
            b.add(n, 'chrome', *ball(0.26, 6, 5), at=at(dx, y, foot + 0.5))
    b.add(n, 'belly', *tube([at(0, 15.9, foot), at(0, 17.7, foot + 2.6), at(0, 18.1, 15.4), at(0, 17.2, 19.4)], lambda t: 1.15 - 0.35 * t, 16, 12, squash=1.15, up=(0, 1, 0)), smooth=60)
    b.add(n, 'chrome', *rod(at(0, 13.4, foot + 0.4), at(0, 17.3, 15.6), 0.4, 8))
    b.add(n, 'dark', *rod(at(0, 13.4, foot + 0.4), at(0, 15.4, 13.2), 0.62, 10))
    # The winch itself: drum in a ribbed housing, motor, gearbox.
    b.add(n, 'accent', *lathe([[0, -2.9], [1.7, -2.8], [2.25, -2.2], [2.3, 0], [2.25, 2.2], [1.7, 2.8], [0, 2.9]], 20), rot=[('x', R90)], at=at(0, 15.1, 14.6), smooth=50)
    for z in (13.2, 14.6, 16.0):
        b.add(n, 'dark', *lathe([[2.2, -0.24], [2.46, -0.2], [2.46, 0.2], [2.2, 0.24]], 20), rot=[('x', R90)], at=at(0, 15.1, z))
    b.add(n, 'dark', *lathe([[0, -1.7], [1.0, -1.6], [1.15, -1.3], [1.15, 1.2], [0.8, 1.6], [0, 1.7]], 14), rot=[('z', R90)], at=at(3.2, 15.3, 14.2))
    b.add(n, 'metal', *box(1.0, 2.6, 2.6, 0.3), at=at(2.1, 15.2, 14.2))
    b.add(n, 'rubber', *tube([at(4.6, 15.4, 14.2), at(5.6, 16.0, 12.6), at(4.4, 16.4, foot + 0.6), at(3.4, 16.0, foot - 0.4)], 0.2, 14, 6))
    # The pulley the cable runs over, between two cheeks.
    for z in (-0.75, 0.75):
        b.add(n, 'accent', *plate(S.rounded([[-1.1, 3.4], [1.1, 3.4], [1.5, 0.2], [0.6, -1.2], [-0.6, -1.2], [-1.5, 0.2]], 0.6), 0.28, 0.08), at=at(0, 14.2, 19.5 + z))
    b.add(n, 'metal', *lathe([[1.2, -0.45], [1.42, -0.4], [1.1, 0], [1.42, 0.4], [1.2, 0.45]], 16), rot=[('x', R90)], at=at(0, 14.4, 19.5))
    b.add(n, 'chrome', *disc(0.36, 2.1, 10, 0.08), rot=[('x', R90)], at=at(0, 14.4, 19.5))
    b.add(n, 'dark', *lathe([[0.4, -1.1], [0.75, -1.0], [0.75, 0.6], [0.5, 1.0]], 12), at=at(0, 12.4, 19.5))


def outside(b: Bag):
    n = 'body'
    # Gutter over the doors, and the rail the cabin door runs on.
    track, up = lying(HULL, (23.2, 6.6), (17.2, 12.6), 1, 1, 8)
    rail, nr = lying(HULL, (0.8, 13.15), (-29.6, 12.35), 1, 1, 26)
    b.add(n, 'chrome', *tube(rail + nr * 0.28, 0.26, 16, 6), **BOTH)
    rail2, nr2 = lying(HULL, (-15.4, -3.4), (-28.0, 2.9), 1, 1, 14)
    b.add(n, 'chrome', *tube(rail2 + nr2 * 0.22, 0.24, 16, 6), **BOTH)
    for t in (0.0, 0.5, 1.0):
        x = -30.6 * t + 0.9
        b.add(n, 'dark', *box(0.9, 0.9, 0.7, 0.2), at=on(x, 13.15 - 0.8 * t, 0.2), **BOTH)
    # Handle and hinges of the front door, steps, a grab rail.
    p = [on(x, y, l) for x, y, l in ((6.2, -3.6, 0.05), (6.0, -3.6, 0.65), (4.2, -3.6, 0.65), (4.0, -3.6, 0.05))]
    b.add(n, 'chrome', *tube(p, 0.24, 14, 7), **BOTH)
    for x, y in ((23.0, 1.4), (22.4, -5.8)):
        b.add(n, 'dark', *box(1.5, 0.9, 0.5, 0.18), at=on(x, y, 0.1), rot=[('y', 0.42)], **BOTH)
    b.add(n, 'chrome', *tube([on(x, y, l) for x, y, l in ((-15.6, 6.2, 0), (-15.7, 5.9, 0.8), (-15.7, 1.4, 0.8), (-15.6, 1.1, 0))], 0.2, 14, 6), **BOTH)
    # Pitot tubes, wipers, mirrors, position lights.
    a = on(27.2, -2.4)
    b.add(n, 'chrome', *tube([a - (0.6, 0, 0.2), a + (0.4, 0.15, 1.3), a + (3.6, 0.2, 1.6), a + (4.6, 0.2, 1.6)], 0.19, 12, 6), **BOTH)
    q = HULL.way(np.array(27.7), np.array(-0.1))
    def screen(x, z, up):
        ways = np.linspace(0, 0.5, 300)
        r = HULL.point(np.full(300, x), ways)
        w = np.interp(z, r[:, 2], ways)
        return HULL.point(x, w) + HULL.normal(x, w) * up
    b.add(n, 'black', *tube([screen(28.4, 1.4, 0.3), screen(25.4, 2.3, 0.6), screen(22.2, 3.6, 0.42)], 0.15, 8, 6), **BOTH)
    b.add(n, 'rubber', *tube([screen(26.4, 2.9, 0.2), screen(22.2, 3.6, 0.24), screen(17.8, 4.0, 0.2)], 0.17, 8, 5), **BOTH)
    b.add(n, 'dark', *disc(0.55, 0.6, 12, 0.12), at=screen(28.4, 1.4, 0.15), **BOTH)
    m = on(25.6, -1.6)
    b.add(n, 'dark', *tube([m, m + (1.0, 0.6, 1.4), m + (0.9, 1.6, 1.8)], 0.17, 10, 6), **BOTH)
    b.add(n, 'dark', *lathe([[0, -0.5], [0.8, -0.35], [1.05, 0.1], [0, 0.12]], 14), rot=[('z', R90)], at=m + (0.9, 2.3, 1.9), **BOTH)
    b.add(n, 'lens', *disc(0.86, 0.06, 14), rot=[('z', R90)], at=m + (0.72, 2.3, 1.9), **BOTH)
    for side, role in ((1, 'starboard'), (-1, 'port')):
        p = on(-16.2, -4.6, 0.1) * (1, 1, side)
        b.add(n, 'dark', *ball(0.95, 12, 7, (1.5, 0.8, 0.45)), at=p)
        b.add(n, role, *ball(0.68, 12, 8, (1.45, 0.85, 0.9)), at=p + (0.1, 0, 0.22 * side))
    # Landing light and camera turret under the nose, searchlight on its gimbal.
    b.add(n, 'dark', *lathe([[2.5, 0.2], [2.62, 0.5], [2.5, 1.4], [1.7, 2.7], [0.8, 3.1], [0, 3.2]], 20, 12), at=(13, -14.4, 4.6), smooth=60)
    b.add(n, 'chrome', *lathe([[2.1, 0.1], [2.62, 0.0], [2.66, 0.35], [2.5, 0.45]], 20), at=(13, -14.4, 4.6), smooth=60)
    b.add(n, 'lamp', *disc(2.15, 0.2, 20), at=(13, -14.2, 4.6))
    for dz in (-2.85, 2.85):
        b.add(n, 'dark', *plate(S.rounded([[-0.7, -0.6], [0.7, -0.6], [0.8, 3.0], [-0.8, 3.0]], 0.4), 0.35, 0.08), at=(13, -13.4, 4.6 + dz))
    b.add(n, 'dark', *disc(1.3, 1.2, 14, 0.2), at=(13, -10.7, 4.6))
    b.add(n, 'dark', *box(1.4, 0.5, 6.0, 0.15), at=(13, -10.6 - 0.1, 4.6))
    b.add(n, 'white', *ball(2.35, 20, 13), at=(23.2, -11.9, -2.6))
    b.add(n, 'dark', *lathe([[1.5, -1.0], [1.75, -0.6], [1.7, 0.7], [1.3, 1.2]], 16), at=(23.2, -9.7, -2.6))
    b.add(n, 'dark', *lathe([[2.38, -0.4], [2.44, -0.36], [2.44, 0.36], [2.38, 0.4]], 22), rot=[('x', R90)], at=(23.2, -11.9, -2.6))
    b.add(n, 'lens', *disc(1.05, 0.5, 14, 0.1), rot=[('z', R90)], at=(25.35, -11.7, -2.9))
    b.add(n, 'red', *disc(0.42, 0.4, 10, 0.08), rot=[('z', R90)], at=(25.15, -10.75, -1.9))
    for z in (0.0,):
        b.add(n, 'chrome', *lathe([[1.3, 0], [1.4, 0.25], [1.2, 0.5]], 16), rot=[('z', -R90)], at=on(27.6, -8.4) * (1, 1, 0) + (0.2, 0.0, 0))
        b.add(n, 'lamp', *disc(1.12, 0.3, 16, 0.08), rot=[('z', -R90)], at=on(27.6, -8.4) * (1, 1, 0) + (0.45, 0, 0))
    # Wire cutters, aerials, a tail boom strake, a long wire.
    b.add(n, 'dark', *plate([[0, -0.6], [3.4, -1.6], [5.0, 3.6], [4.4, 4.2], [3.2, 1.9]], 0.5, 0.12), at=(14.4, 14.0, 0))
    b.add(n, 'chrome', *rod((17.7, 13.4, 0), (18.9, 17.0, 0), 0.12, 5))
    b.add(n, 'dark', *plate([[0, 0.5], [2.6, 0.7], [4.9, -3.6], [4.3, -4.0], [2.6, -1.0]], 0.5, 0.12), at=(22.6, -10.6, 0))
    b.add(n, 'belly', *plate(S.rounded([[0, -0.4], [3.4, -0.4], [1.3, 4.4], [0.1, 4.4]], 0.4), 0.42, 0.14), at=(-37.4, 12.5, 0))
    b.add(n, 'belly', *plate(S.rounded([[0, 0.4], [3, 0.4], [0.6, -3.0], [-0.4, -3.0]], 0.4), 0.42, 0.14), at=(-3.4, -12.0, 0))
    b.add(n, 'white', *lathe([[0, 1.0], [0.9, 0.85], [1.6, 0.3], [1.7, -0.3]], 16), at=(-28.2, 15.4, 0))
    b.add(n, 'chrome', *tube([[-33.6, 12.0, 2.2], [-33.8, 14.0, 2.3], [-35, 14.3, 2.3], [-48, 14.6, 2.0], [-49.2, 14.3, 1.9], [-49.4, 12.6, 1.7]], 0.13, 26, 5))
    b.add(n, 'chrome', *rod((-41, 12.2, 2.4), (-41, 14.4, 2.2), 0.12, 5))
    # Cargo hook under the belly.
    b.add(n, 'dark', *box(2.2, 0.8, 1.6, 0.25), at=(0.5, -12.4, 0))
    b.add(n, 'steel', *tube([[0.5, -12.8, 0], [1.2, -13.6, 0], [0.5, -14.3, 0], [-0.3, -13.8, 0]], 0.24, 12, 7))
    # Name plate of the makers of tie-downs: rings by the skids.
    for x in (17.6, -13.2):
        a = np.arange(12) / 12 * 2 * np.pi
        c = on(x, -8.8, 0.35)
        b.add(n, 'chrome', *tube(np.stack([c[0] + np.cos(a) * 0.6, c[1] - 0.4 + np.sin(a) * 0.6, np.full(12, c[2])], -1), 0.14, 0, 5, closed=True), **BOTH)


def seat(b: Bag, x, y, z):
    n = 'body'
    at = lambda *p: (x + p[0], y + p[1], z + p[2])
    b.add(n, 'seat', *box(5.4, 1.5, 5.2, 0.6, 3), at=at(0.7, 0, 0))
    b.add(n, 'seat', *box(1.5, 8.4, 5.0, 0.65, 3, (1, 0.8)), at=at(-2.6, 4.4, 0), rot=[('z', 0.16)])
    for s in (-1, 1):
        b.add(n, 'panel', *box(4.6, 1.3, 0.8, 0.35, 2), at=at(0.7, 0.75, s * 2.5))
        b.add(n, 'panel', *box(1.2, 6.4, 0.9, 0.4, 2), at=at(-1.9, 4.2, s * 2.3), rot=[('z', 0.16)])
    b.add(n, 'panel', *box(1.2, 2.1, 3.0, 0.5, 3), at=at(-3.7, 9.4, 0), rot=[('z', 0.12)])
    b.add(n, 'panel', *box(4.0, 2.8, 3.4, 0.3), at=at(0.3, -2.2, 0))


def cockpit(b: Bag):
    n = 'body'
    b.add(n, 'floor', *box(40, 0.8, 19.6, 0.2, 1), at=(3.6, -9.4, 0))
    for z in (-5.0, 5.0):
        seat(b, 7.2, -4.8, z)
        # Stick with its boot, pedals.
        b.add(n, 'rubber', *lathe([[1.3, 0], [1.0, 0.7], [0.35, 1.5]], 12), at=(14.4, -9.0, z))
        b.add(n, 'chrome', *tube([[14.4, -8, z], [14.7, -5, z], [13.4, -2.9, z]], 0.24, 10, 7))
        b.add(n, 'black', *box(0.8, 1.8, 0.8, 0.3), at=(13.3, -2.3, z), rot=[('z', 0.3)])
        for dz in (-1.2, 1.2):
            b.add(n, 'dark', *box(0.4, 1.9, 1.3, 0.15), at=(18.8, -7.4, z + dz), rot=[('z', -0.4)])
        # Collective, at the pilot's left.
        b.add(n, 'chrome', *rod((6.0, -7.0, z - 3.2), (10.4, -4.6, z - 3.2), 0.26, 7))
        b.add(n, 'black', *rod((9.6, -5.0, z - 3.2), (11.4, -4.0, z - 3.2), 0.5, 9))
    dashboard(b)
    # Overhead panel with its switches.
    b.add(n, 'panel', *box(5.4, 0.8, 3.6, 0.25), at=(11.6, 11.6, 0), rot=[('z', -0.16)])
    for i in range(4):
        for j in range(3):
            b.add(n, ('white', 'white', 'amber', 'green')[(i * 3 + j * 5) % 4], *box(0.45, 0.3, 0.4, 0.08, 1), at=(9.9 + i * 1.1, 11.0 + 0.17 * (1.6 - i), -1.0 + j), rot=[('z', -0.16)])
    # Door posts between the front and the cabin.
    b.add(n, 'lining', *box(1.4, 21.0, 0.9, 0.3), at=(2.0, 0.8, 11.5), **BOTH)


def dashboard(b: Bag):
    """The instrument panel under its hood. The screens face the seats, tilted up to the eyes."""
    n = 'body'
    tilt = 0.5
    PX, PY = 19.1, 0.4
    b.add(n, 'panel', *box(1.6, 5.4, 15.2, 0.5, 3, (1, 0.94)), at=(PX, PY, 0), rot=[('z', -tilt)])
    hood = [[4.2, -0.4], [4.4, -0.9], [0.6, -0.5], [-1.4, -0.55], [-1.75, -0.2], [-1.3, 0.2], [0.8, 0.45]]
    rings = []
    for z in np.linspace(-8.0, 8.0, 13):
        k = 1 - 0.32 * (abs(z) / 8.0) ** 3
        dip = -1.5 * (abs(z) / 8.0) ** 4
        arch = 0.35 * np.cos(z / 5.0 * np.pi - np.pi) * (abs(z) < 7.6)
        rings.append(np.array([[20.2 + x * k, 2.75 + y + dip + arch * (x < -1), z] for x, y in hood]))
    b.add(n, 'panel', *loft(rings), smooth=40)
    # Pedestal between the seats.
    b.add(n, 'panel', *box(8.4, 4.4, 3.2, 0.5, 3), at=(15.6, -7.2, 0), rot=[('z', 0.12)])
    for i in range(4):
        b.add(n, ('blue', 'dark', 'green', 'dark')[i], *box(1.2, 0.2, 2.2, 0.06, 1), at=(13.0 + i * 1.6, -4.85 + i * 0.19, 0), rot=[('z', 0.12)])
    for k, z in enumerate((-0.8, 0.8)):
        b.add(n, 'chrome', *rod((12.2, -5.2, z), (11.9, -3.6, z), 0.16, 6))
        b.add(n, 'red' if k else 'white', *ball(0.42, 9, 6), at=(11.9, -3.5, z))

    def on_panel(role, z, up, w, h, out=0.05, r=0.05, thick=0.16):
        v, f = box(thick, h, w, r, 1)
        v = v + (-0.8 - out, up, z)
        b.add(n, role, v, f, at=(PX, PY, 0), rot=[('z', -tilt)])

    for z in (-5.6, -2.0, 2.0, 5.6):
        on_panel('black', z, 0.45, 3.2, 2.9, 0.02, 0.12, 0.24)
        for k in range(5):
            on_panel('grey', z - 1.1 + k * 0.55, -1.25, 0.3, 0.2, 0.08)
    for z in (5.6, -5.6):
        # Artificial horizon with its scales.
        on_panel('sky', z, 0.95, 2.6, 1.3, 0.16)
        on_panel('earth', z, -0.2, 2.6, 1.0, 0.16)
        on_panel('white', z, 0.32, 1.5, 0.1, 0.24)
        on_panel('amber', z, 0.32, 0.5, 0.2, 0.28)
        for k in (-1, 1):
            on_panel('black', z + k * 1.12, 0.42, 0.34, 2.1, 0.24)
            on_panel('green', z + k * 1.12, 0.5, 0.2, 0.24, 0.3)
    for i, h in enumerate((1.4, 1.9, 1.6, 2.2, 1.2)):
        on_panel('amber' if i == 3 else 'green', 0.95 + i * 0.52, -0.65 + h / 2, 0.3, h, 0.18)
    on_panel('blue', -2.0, 0.45, 2.7, 2.4, 0.16)
    on_panel('earth', -1.7, 0.3, 1.5, 1.1, 0.22, 0.05)
    on_panel('green', -1.6, 0.4, 1.0, 0.7, 0.26, 0.05)
    on_panel('white', -1.9, 0.4, 0.3, 0.3, 0.32)
    for i in range(5):
        on_panel(('red', 'dark', 'amber', 'dark', 'dark')[i], -1.2 + i * 0.6, 2.25, 0.46, 0.28, 0.06)
    for i in range(9):
        on_panel('grey', -6.4 + i * 1.6, -2.05, 0.4, 0.4, 0.1, 0.15)


def cabin(b: Bag):
    n = 'body'
    # Rear wall, quilted, with four folding seats and their belts.
    b.add(n, 'lining', *box(0.8, 21.0, 21.0, 0.3), at=(-16.0, 1.6, 0))
    for z in (-7.5, -2.5, 2.5, 7.5):
        b.add(n, 'bench', *box(4.0, 1.2, 4.3, 0.5, 3), at=(-12.8, -4.6, z))
        b.add(n, 'bench', *box(1.2, 7.4, 4.1, 0.55, 3), at=(-14.8, -0.2, z))
        b.add(n, 'bench', *box(1.1, 1.9, 2.8, 0.45, 3), at=(-14.9, 4.8, z))
        for s in (-1, 1):
            b.add(n, 'accent', *box(0.2, 7.2, 0.38, 0.06, 1), at=(-14.1, -0.2, z + s * 1.1))
        b.add(n, 'chrome', *box(0.4, 0.7, 0.9, 0.1, 1), at=(-13.5, -3.7, z))
        b.add(n, 'metal', *rod((-13.0, -9, z), (-13.6, -5, z), 0.24, 6))
    # Stretcher along the port side, a folded blanket, straps, wheels.
    b.add(n, 'orange', *box(13.0, 0.9, 5.0, 0.4, 3), at=(-5.0, -5.4, -7.0))
    b.add(n, 'orange', *box(3.4, 0.7, 4.8, 0.3, 2), at=(-10.4, -4.6, -7.0), rot=[('z', -0.35)])
    b.add(n, 'white', *box(2.4, 1.1, 3.6, 0.45, 3), at=(-9.8, -3.8, -7.0), rot=[('z', -0.3)])
    b.add(n, 'white', *box(4.6, 0.5, 5.0, 0.2, 2), at=(-1.6, -4.8, -7.0))
    for dx in (-3.4, 2.4):
        b.add(n, 'strap', *box(0.8, 0.3, 5.3, 0.1, 1), at=(-4.2 + dx, -4.75, -7.0))
        for s in (-1, 1):
            b.add(n, 'chrome', *rod((-5 + dx * 1.4, -9, -7 + s * 1.9), (-5 + dx * 1.4, -5.8, -7 + s * 2.0), 0.2, 6))
    # First aid bag, oxygen, a coil of rope and a helmet on the wall.
    b.add(n, 'red', *box(3.4, 3.4, 4.0, 0.7, 3), at=(-1.2, -7.2, 6.0))
    b.add(n, 'white', *box(0.2, 1.9, 0.6, 0.05, 1), at=(-2.95, -7.0, 6.0))
    b.add(n, 'white', *box(0.2, 0.6, 1.9, 0.05, 1), at=(-2.95, -7.0, 6.0))
    b.add(n, 'white', *box(1.9, 0.6, 0.2, 0.05, 1), at=(-1.2, -7.0, 8.05))
    b.add(n, 'white', *box(0.6, 1.9, 0.2, 0.05, 1), at=(-1.2, -7.0, 8.05))
    b.add(n, 'green', *lathe([[0, -2.6], [0.8, -2.4], [0.9, -2.0], [0.9, 1.6], [0.5, 2.2], [0, 2.3]], 12), at=(0.6, -6.6, 2.6), smooth=60)
    # Cabin lamp and a grab rail under the roof.
    b.add(n, 'lamp', *box(3.4, 0.3, 1.8, 0.12), at=(-6.4, 12.6, 0))
    b.add(n, 'chrome', *tube([[0.4, 12.9, 6.6], [0.2, 11.9, 6.6], [-12.4, 11.8, 6.6], [-12.8, 12.8, 6.6]], 0.2, 16, 6), **BOTH)


def door(b: Bag):
    """What travels with the cabin door: handle, runners and a grab handle inside."""
    n = 'doorparts'
    p = [on(x, y, l) for x, y, l in ((-0.2, -3.6, 0.05), (-0.4, -3.6, 0.65), (-2.2, -3.6, 0.65), (-2.4, -3.6, 0.05))]
    b.add(n, 'chrome', *tube(p, 0.24, 14, 7))
    for x in (-1.0, -13.0):
        b.add(n, 'dark', *box(1.4, 0.7, 0.7, 0.2), at=on(x, 12.5, 0.12))
    b.add(n, 'dark', *box(1.6, 0.7, 0.6, 0.2), at=on(-13.4, -3.6, 0.1))


def everything():
    b = Bag()
    for part in (engine_deck, rotor, tail, skids, hoist, outside, cockpit, cabin, door):
        before = b.triangles()
        part(b)
        print(f'{part.__name__:12} {b.triangles() - before:6} triangles')
    return b
