"""What makes one person different from the next: weight, height, build and the shape of the head.

Everybody is modelled on the same standing body (person.py). A Build then moves the finished points,
clothes, hair and all, so that a jacket fits a heavy man as well as a slight woman. The joints of the
skeleton move along.
"""
from dataclasses import dataclass

import numpy as np
from scipy.interpolate import PchipInterpolator

import person as P
from sdf import V, step

HEIGHTS = [8.6, 9.4, 10.9, 12.8, 14.1, 14.9, 16.2]
# Width and depth of the trunk at those heights: heavy, slight, woman, muscular.
WIDE = {
    'heavy': ([1.22, 1.3, 1.46, 1.26, 1.12, 1.16, 1], [1.2, 1.28, 1.56, 1.26, 1.14, 1.14, 1]),
    'slight': ([0.86, 0.86, 0.78, 0.85, 0.9, 0.9, 1], [0.88, 0.86, 0.74, 0.84, 0.9, 0.92, 1]),
    'woman': ([1.05, 1.05, 0.86, 0.85, 0.8, 0.76, 0.98], [1.02, 1.04, 0.86, 0.9, 0.84, 0.8, 1]),
    'strong': ([1, 1, 0.94, 1.12, 1.15, 1.16, 1], [1, 1, 0.92, 1.12, 1.1, 1.12, 1]),
}


def bump(q, c, r):
    return np.exp(-(((q - V(*c)) / V(*np.broadcast_to(r, 3))) ** 2).sum(-1))


@dataclass
class Build:
    """Weight: -1 slight, 0 sturdy, 1 heavy."""
    fat: float = 0
    strong: float = 0
    woman: float = 0
    """Length of the legs, and size of the whole person."""
    leg: float = 1
    height: float = 1
    """How much too big the head is."""
    head: float = 0.2
    jaw: float = 0
    long: float = 0
    cheeks: float = 0
    chin: float = 0
    nose: float = 0
    snub: float = 0
    eyes: float = 0.12
    """Corners of the mouth up (or down), inner ends of the brows down (or up, when afraid)."""
    smile: float = 0
    frown: float = 0
    size: float = 0.9
    """Width of the skull."""
    broad: float = 0

    def __post_init__(self):
        self.scale = self.size * self.height
        # Women's faces are finer; the noses of the standing head are the mechanic's.
        self.nose += -0.15 - 0.22 * self.woman
        self.jaw -= 0.09 * self.woman
        w, d = np.ones(7), np.ones(7)
        for kind, k in (('heavy', max(self.fat, 0)), ('slight', max(-self.fat, 0)), ('woman', self.woman), ('strong', self.strong)):
            w *= 1 + k * (np.array(WIDE[kind][0]) - 1)
            d *= 1 + k * (np.array(WIDE[kind][1]) - 1)
        self.w, self.d = PchipInterpolator(HEIGHTS, w), PchipInterpolator(HEIGHTS, d)
        self.arm_fat = 1 + (0.24 if self.fat > 0 else 0.17) * self.fat + 0.22 * self.strong - 0.17 * self.woman
        self.hand = 1 + 0.05 * self.fat + 0.05 * self.strong - 0.1 * self.woman
        self.leg_fat = 1 + (0.2 if self.fat > 0 else 0.15) * self.fat + 0.08 * self.strong - 0.05 * self.woman
        self.foot = 1 - 0.09 * self.woman
        self.lift = (self.leg - 1) * 7.2

    # ---- the head, in place
    def face(self, p):
        h = p - P.HEAD
        x = np.abs(h[:, 0])
        s = np.where(h[:, 0] < 0, -1, 1)
        q = np.stack([x, h[:, 1], h[:, 2]], -1)
        up = step(15.0, 16.0, p[:, 1])
        low = step(0.1, -1.0, q[:, 1])
        q[:, 0] *= 1 + self.jaw * np.exp(-((q[:, 1] + 1.0) / 0.6) ** 2) + self.broad * step(-0.4, 0.5, q[:, 1])
        q[:, 1] -= self.long * low * up * 0.5
        # Full cheeks and a double chin.
        out = self.cheeks * bump(q, (0.75, -0.55, 0.85), (0.45, 0.42, 0.5))
        q[:, 0] += 0.24 * out
        q[:, 2] += 0.08 * out
        q[:, 2] += self.cheeks * 0.3 * bump(q, (0, -1.75, 0.6), (0.8, 0.28, 0.6)) * (q[:, 2] > 0)
        q[:, 0] += self.cheeks * 0.14 * bump(q, (0.7, -1.5, 0.1), (0.4, 0.5, 0.9))
        q[:, 2] += self.chin * 0.3 * bump(q, (0, -1.38, 1.0), (0.45, 0.3, 0.5))
        # Nose.
        w = bump(q, (0, -0.36, 1.5), (0.34, 0.36, 0.42))[:, None]
        q += (q - V(0, -0.3, 1.2)) * w * self.nose
        q[:, 1] += 0.12 * self.snub * bump(q, (0, -0.42, 1.65), (0.3, 0.25, 0.3))
        # What it shows.
        q[:, 1] += 0.13 * self.smile * bump(q, (0.42, -0.87, 1.1), (0.2, 0.2, 0.4))
        q[:, 1] -= 0.14 * self.frown * bump(q, (0.2, 0.5, 1.3), (0.26, 0.17, 0.5))
        # Eyes.
        w = bump(q, (0.47, 0.03, 0.95), (0.42, 0.4, 0.6))[:, None]
        q += (q - V(0.45, 0.03, 0.93)) * w * self.eyes * 1.5
        q[:, 0] *= s
        # Cartoon heads are a little too big for their bodies.
        out = q + P.HEAD
        k = 1 + self.head * step(15.1, 16.3, p[:, 1])[:, None]
        o = V(0, 15.9, -0.1)
        out = o + (out - o) * k
        out[:, 1] -= 0.3 * step(15.0, 16.2, p[:, 1])
        return out

    # ---- the body
    def trunk(self, p):
        y = np.clip(p[:, 1], HEIGHTS[0], HEIGHTS[-1])
        x, z = p[:, 0] * self.w(y).astype(np.float32), p[:, 2] * self.d(y).astype(np.float32)
        front = step(-0.1, 0.9, p[:, 2])
        z = z + max(self.fat, 0) * 0.75 * front * np.exp(-((p[:, 1] - 10.6) / 1.2) ** 2 - (p[:, 0] / 1.4) ** 2)
        z = z + self.woman * (0.5 + 0.2 * max(self.fat, 0)) * front * np.exp(-((np.abs(p[:, 0]) - 0.72) / 0.6) ** 2 - ((p[:, 1] - 12.75) / 0.62) ** 2)
        return np.stack([x, p[:, 1], z], -1)

    def arm(self, q, s):
        """From an arm's own frame (mirrored to s = +1) into the world."""
        k = self.arm_fat + (self.hand - self.arm_fat) * step(-2.2, -P.WRIST + 0.3, q[:, 1])
        y = np.where(q[:, 1] < -P.WRIST, -P.WRIST + (q[:, 1] + P.WRIST) * self.hand, q[:, 1])
        m, side = P.rot('z', s * P.REST), V(s, 1, 1)
        at = self.trunk(V(P.SHOULDER[0] * s, *P.SHOULDER[1:])[None])[0]
        return (np.stack([q[:, 0] * k, y, q[:, 2] * k], -1) * side) @ m.T + at

    def body(self, p):
        t = self.trunk(p)
        # Legs, each round its own axis.
        y = p[:, 1]
        a, b, c = P.leg_path(1)
        axis = np.interp(y, [c[1], b[1], a[1]], [c[0], b[0], a[0]]).astype(np.float32)
        s = np.where(p[:, 0] < 0, -1, 1)
        hip = float(self.w(9.4))
        to = axis * (1 + (hip - 1) * np.interp(y, [1, 9], [0.35, 0.9]))
        k = self.foot + (self.leg_fat - self.foot) * step(1.4, 3.4, y)
        inner = step(0.0, 0.5, np.abs(p[:, 0]))
        l = np.stack([s * np.maximum(to * inner + (np.abs(p[:, 0]) - axis * inner) * (1 + (k - 1) * inner), 0), y, p[:, 2] * k], -1)
        w = step(9.7, 7.9, y)[:, None]
        out = t * (1 - w) + l * w
        for s in (-1, 1):
            q = P.arm_frame(s)[0](p)
            w = (step(0.75, -0.95, q[:, 1]) * step(-1.55, -0.45, q[:, 0]))[:, None]
            if w.any():
                out = out * (1 - w) + self.arm(q, s) * w
        out[:, 1] += self.lift * step(1.4, 8.6, y)
        return (out * self.scale).astype(np.float32)

    def __call__(self, p):
        p = np.asarray(p, np.float32)
        return self.body(self.face(p) if (p[:, 1] > 15).any() else p)

    def arm_place(self, s):
        return lambda q: ((self.arm(q, s) + V(0, self.lift, 0)) * self.scale).astype(np.float32)
