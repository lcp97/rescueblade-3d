"""Seams, rivets, hatches, louvres and vents of the skin, drawn on the unrolled sheet as heights and turned into a
relief texture. Doors and windows are real; this is what is pressed into or screwed onto the metal."""
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter

from . import shape as S

SS = 3
#  Where each surface lies in the texture (x, y, width, height), and the size of the texture.
SIZE = (2048, 1472)
RECTS = {'hull': (0, 0, 2048, 896), 'cowl': (0, 904, 1240, 392), 'fin': (1408, 904, 632, 560)}


class Heights:
    """Heights in game pixels over one surface's rectangle."""

    def __init__(self, size, to):
        self.w, self.h = size
        self.to = to  # side view (or place) -> 0 .. 1 of the rectangle
        self.map = np.zeros((self.h, self.w), np.float32)
        self.dark = np.zeros((self.h, self.w), np.float32)

    def layer(self, draw):
        im = Image.new('L', (self.w * SS, self.h * SS))
        draw(ImageDraw.Draw(im))
        return np.asarray(im.resize((self.w, self.h), Image.BOX), np.float32) / 255

    def px(self, pts):
        return [tuple(p) for p in self.to(np.asarray(pts, float)) * (self.w * SS, self.h * SS)]

    def groove(self, pts, wide=0.26, deep=0.16, dark=0.55, closed=True, scale=22):
        p = self.px(S.dense(pts, 0.4, closed))
        if closed:
            p.append(p[0])
        a = self.layer(lambda d: d.line(p, 255, max(1, int(round(wide * scale * SS))), 'curve'))
        a = gaussian_filter(a, 0.7)
        self.map -= a * deep
        self.dark = np.maximum(self.dark, a * dark)

    def raise_(self, pts, high=0.12, soft=1.2, dark=0.0):
        """A plate laid on (or, below zero, pressed in)."""
        p = self.px(S.dense(pts, 0.4))
        a = self.layer(lambda d: d.polygon(p, 255))
        self.map += gaussian_filter(a, soft) * high
        if dark:
            self.dark = np.maximum(self.dark, gaussian_filter(a, 0.8) * dark)

    def rivets(self, pts, gap=1.25, r=0.17, high=0.12, closed=False, sx=22, sy=22):
        p = S.dense(pts, 0.1, closed)
        d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]
        n = max(2, int(round(d[-1] / gap)) + 1)
        at = np.stack([np.interp(np.linspace(0, d[-1], n), d, p[:, k]) for k in (0, 1)], -1)
        c = self.to(at) * (self.w, self.h)
        yy, xx = np.mgrid[-7:8, -7:8]
        for x, y in c:
            i, j = int(round(x)), int(round(y))
            if not (8 <= i < self.w - 8 and 8 <= j < self.h - 8):
                continue
            q = np.hypot((xx + i - x) / (r * sx), (yy + j - y) / (r * sy))
            s = (slice(j - 7, j + 8), slice(i - 7, i + 8))
            self.map[s] += np.sqrt(np.maximum(1 - q * q, 0)) * high
            self.dark[s] = np.maximum(self.dark[s], np.exp(-((q - 1.25) / 0.35) ** 2) * 0.4)


def ring(x, y, r, n=28):
    a = np.arange(n) / n * 2 * np.pi
    return np.stack([x + np.cos(a) * r, y + np.sin(a) * r], -1)


def on_hull(surface):
    def to(p):
        return np.stack([surface.u(p[:, 0]), surface.way(p[:, 0], p[:, 1])], -1)
    return to


def hull():
    h = Heights(RECTS['hull'][2:], on_hull(S.HULL))
    h.groove(S.FRONT_DOOR, 0.3, 0.2, 0.75)
    h.rivets(S.offset(S.FRONT_DOOR, 0.75), 1.5, closed=True)
    h.rivets(S.offset(S.CABIN_DOOR, 0.85), 1.5, closed=True)
    # Reinforced door sills and the frame behind the cabin.
    h.groove([[-15.6, 14.2], [-15.6, -9.8]], closed=False)
    h.rivets([[-15.95, 13.4], [-15.95, -8.6]], 1.2)
    # Clamshell doors at the back of the pod.
    h.groove([[-15.6, -1.9], [-20.0, 0.4], [-26.4, 1.9]], closed=False)
    for x, lo in ((-22.6, 1.4), (-29.0, 1.0), (-35.6, 3.4), (-42.0, 5.0), (-49.6, 6.2)):
        h.groove([[x, 13.6], [x, lo]], 0.2, 0.12, 0.4, closed=False)
        h.rivets([[x + 0.5, 12.6], [x + 0.5, lo + 0.6]], 1.0, 0.13, 0.09)
        h.rivets([[x - 0.5, 12.6], [x - 0.5, lo + 0.6]], 1.0, 0.13, 0.09)
    h.rivets([[-24, 9.4], [-34, 10.4], [-48, 11.6]], 1.0, 0.12, 0.08)
    # Nose: radome joint, avionics hatch with its latches, a grille under the windscreen.
    h.groove([[29.4, 1.0], [29.4, -9.6]], 0.26, 0.16, closed=False)
    h.groove(S.rounded([[27.6, -1.6], [24.9, -1.2], [24.9, -3.9], [27.4, -4.3]], 0.5), 0.2, 0.12, 0.5)
    for y in (-1.9, -3.5):
        h.raise_(ring(26.2, y, 0.22, 12), 0.1, 0.8)
    # Belly pan.
    h.groove([[21.8, -10.6], [8, -11.1], [-12, -10.4]], 0.2, 0.12, 0.4, closed=False)
    h.rivets([[21.8, -10.3], [8, -10.8], [-12, -10.1]], 1.4)
    # Hatches: battery, fuel filler, static port, baggage bay.
    for q, r in ((S.rounded([[-17.2, -0.6], [-21.0, 0.9], [-21.0, 3.9], [-17.2, 2.0]], 0.5), 0.1), (S.rounded([[-24.2, 5.0], [-27.6, 5.9], [-27.6, 9.6], [-24.2, 9.2]], 0.6), 0.1), (S.rounded([[-30.4, 7.0], [-33.9, 7.6], [-33.9, 10.4], [-30.4, 10.2]], 0.6), 0.1)):
        h.groove(q, 0.2, 0.13, 0.55)
        h.rivets(S.offset(q, -0.5), 1.1, 0.12, 0.08, closed=True)
    h.raise_(ring(-23.2, 11.2, 0.95), -0.14, 1.0, 0.35)
    h.groove(ring(-23.2, 11.2, 1.15), 0.16, 0.12, 0.5)
    h.raise_(ring(24.0, -7.2 + 4.0, 0.3), -0.1, 0.8, 0.7)
    # Vents by the hatch, and louvres low on the flank.
    for k in range(5):
        x = -36.8 - k * 0.95
        h.raise_(S.rounded([[x, 7.6], [x - 0.5, 7.6], [x - 0.5, 5.9], [x, 5.9]], 0.2), -0.25, 0.8, 0.9)
    # A long pressed bead along the boom.
    h.raise_(np.r_[np.array([[-30, 8.0], [-52, 9.6]]), np.array([[-52, 9.15], [-30, 7.5]])] - (0, 1.9), 0.14, 2.5)
    return h


def cowl():
    c = S.COWLING
    h = Heights(RECTS['cowl'][2:], on_hull(c))
    for x in (12.4, 1.6, -9.6, -19.6, -27.6):
        h.groove([[x, 21.5], [x, 11]], 0.24, 0.16, 0.6, closed=False)
        h.rivets([[x + 0.6, 19.8], [x + 0.6, 12]], 1.15)
        h.rivets([[x - 0.6, 19.8], [x - 0.6, 12]], 1.15)
    h.rivets([[14, 11.7], [-32, 11.7]], 1.5)
    h.groove([[1.6, 13.0], [-9.6, 13.0]], 0.2, 0.12, 0.5, closed=False)
    # Latches of the engine door.
    for x in (-0.6, -4, -7.4):
        h.raise_(S.rounded([[x + 0.9, 13.8], [x - 0.9, 13.8], [x - 0.9, 13.15], [x + 0.9, 13.15]], 0.25), 0.16, 0.8)
        h.groove(S.rounded([[x + 0.9, 13.8], [x - 0.9, 13.8], [x - 0.9, 13.15], [x + 0.9, 13.15]], 0.25), 0.12, 0.08, 0.5)
    # Louvres over the engine bay.
    for k in range(6):
        x = -10.8 - k * 1.2
        slot = S.rounded([[x, 18.0], [x - 0.72, 18.0], [x - 1.1, 14.9], [x - 0.38, 14.9]], 0.3)
        h.raise_(slot, -0.45, 1.0, 1.0)
        h.raise_(slot + (0.5, 0), 0.24, 1.6)
    return h


def fin():
    x0, x1, y0, y1 = S.FIN_BOX

    def to(p):
        return np.stack([(p[:, 0] - x0) / (x1 - x0), (y1 - p[:, 1]) / (y1 - y0)], -1)
    h = Heights(RECTS['fin'][2:], to)
    cx, cy = S.FIN_AT
    h.groove(np.array([[-8.4, 19.6], [-6.9, 11.0], [-6.4, 7.6]]) + (cx, cy), 0.3, 0.2, 0.8, closed=False)
    h.groove(np.array([[-14.8, 17.2], [-5.6, 17.2]]) + (cx, cy), 0.22, 0.14, 0.5, closed=False)
    h.rivets(np.array([[-14.4, 16.6], [-5.4, 16.6]]) + (cx, cy), 1.1)
    h.rivets(np.array([[-7.5, 18.6], [-6.1, 11.0], [-5.6, 8.4]]) + (cx, cy), 1.2)
    h.groove(ring(cx, cy, 9.75, 60), 0.22, 0.14, 0.5)
    h.rivets(ring(cx, cy, 9.2, 60), 1.45, closed=True)
    h.groove([[-51.2, 16], [-51.2, 4]], 0.24, 0.16, 0.6, closed=False)
    h.rivets([[-50.6, 13.4], [-50.6, 6.8]], 1.0, 0.13, 0.09)
    return h


def slopes(h, gu, gv, strength=1.0):
    """Normals from heights, as the game's shader reads them. gu, gv: texels per game pixel, across and down."""
    dy, dx = np.gradient(h.map)
    a, b = dx * gu * strength, dy * gv * strength
    # The shader scales both directions by the denser of the two.
    top = np.maximum(gu, gv)
    n = np.stack([-a * top / gu, -b * top / gv, np.ones_like(a)], -1)
    return n / np.linalg.norm(n, axis=-1, keepdims=True)


def paint():
    """The whole sheet: normals and how dark the grooves are, both 0 .. 1."""
    w, hh = SIZE
    normal = np.tile(np.array([0, 0, 1], np.float32), (hh, w, 1))
    dark = np.zeros((hh, w), np.float32)
    for name, make in (('hull', hull), ('cowl', cowl), ('fin', fin)):
        h = make()
        x, y, rw, rh = RECTS[name]
        if name == 'fin':
            gu, gv = np.full((1, rw), rw / (S.FIN_BOX[1] - S.FIN_BOX[0])), np.full((1, rw), rh / (S.FIN_BOX[3] - S.FIN_BOX[2]))
        else:
            s = S.HULL if name == 'hull' else S.COWLING
            at = s.x_at((np.arange(rw) + 0.5) / rw)
            gu, gv = np.full((1, rw), rw / s.length), (rh / s.girth(at))[None]
        normal[y:y + rh, x:x + rw] = slopes(h, gu, gv)
        dark[y:y + rh, x:x + rw] = np.clip(h.dark, 0, 1)
    return normal, dark
