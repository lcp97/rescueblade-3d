"""Everybody in the game: who has which build, face, hair and clothes. See wardrobe.py and build.py."""
from functools import lru_cache

import numpy as np

import person as P
import wardrobe as W
from build import Build
from person import HEAD, Part, only
from sdf import V, ell

HAIR = {'crop': W.crop, 'quiff': W.quiff, 'curls': W.curls, 'afro': lambda h: W.curls(h, 0.42, 0.34), 'buzz': W.buzz, 'rim': W.rim, 'ponytail': W.ponytail, 'bun': W.bun, 'bob': W.bob, 'loose': W.loose, 'under': W.under, 'tail': W.under_tail}


def suit_weights(p):
    """Arms, trunk and legs in one."""
    t, l = P.torso_weights(p), P.leg_weights(p)
    arms = {k: v for k, v in t.items() if k not in ('hips', 'chest')}
    rest = 1 - sum(arms.values())
    return {**arms, **{k: v * rest for k, v in l.items()}}


class Someone:
    """One person: a build and a list of parts."""

    def __init__(self, build):
        self.build = build
        self.parts = []

    def add(self, name, field, lo, hi, cell, color, weights, tris, gloss=0.0, line=1.0, hidden=None):
        self.parts.append(Part(name, field, lo, hi, cell, color, weights, tris, gloss, line, self.build, hidden))
        return self

    def head(self, skin, eyes=0x6a4526, hair=None, color=0x5a3a22, brow=None, tie=None, beard=None, tache=False, age=0.0, shout=False, lip=None, lips=0.0, lashes=0.0, stubble=False, freckles=False, glasses=None, ridge=None, brow_weight=0.0):
        woman = self.build.woman
        on = only('head')
        style = HAIR[hair] if hair else None
        if shout:
            self.build.frown -= 0.8
        lip = lip or P.rgb(skin) * V(0.82, 0.52, 0.5)
        shape = W.face(age, ridge if ridge is not None else 1.0 - 0.75 * woman, 1 - woman, lips + 0.025 * woman, shout)
        under = None
        if style:
            under = lambda p: (style(p - HEAD) < -0.06) | (P.skull(p - HEAD) < -0.12)
        self.add('face', shape, (-1.75, 14.35, -1.75), (1.75, 18.9, 2.1), 0.045, W.face_color(skin, lip, color if stubble else None, shout, lashes, freckles), P.head_weights, 900, line=0.42, hidden=under)
        self.add('eyes', P.eyes, (-0.9, HEAD[1] - 0.4, 0.6), (0.9, HEAD[1] + 0.45, 1.5), 0.035, P.eye_color(eyes), on, 90, 0.35, 0, hidden=lambda p: p[:, 2] < HEAD[2] + P.EYE[2] + 0.02)
        self.add('brows', W.brows(brow_weight - 0.05 * woman), (-1.2, 17.4, 0.8), (1.2, 18.2, 1.8), 0.03, P.hair_color(brow or color), on, 60, line=0)
        if style:
            low = 14.6 if hair in ('loose', 'ponytail', 'tail') else 15.9
            tris = {'curls': 640, 'afro': 680, 'bob': 640, 'loose': 700, 'ponytail': 600, 'under': 260, 'tail': 420, 'buzz': 260, 'rim': 300}.get(hair, 480)
            self.add('hair', lambda p: style(p - HEAD), (-2.2, low, -3.3 if hair in ('ponytail', 'bun', 'tail') else -2.3), (2.2, 20.1, 2.0), 0.05, W.hair_color(color, tie), on, tris, 0.05, hidden=lambda p: (P.skull(p - HEAD, 0.02) < 0) | (ell(p - HEAD, (0, -0.6, -0.2), (1.24, 2.4, 1.12)) < 0))
        if beard:
            self.add('beard', W.beard(beard, tache), (-1.6, 14.9, -0.8), (1.6, 17.6, 2.0), 0.045, P.hair_color(color), on, 330)
        elif tache:
            self.add('moustache', P.moustache, (-1.1, 16.1, 0.9), (1.1, 17.1, 1.8), 0.03, P.hair_color(color), on, 130, line=0.6)
        if glasses is not None:
            self.add('glasses', W.glasses, (-1.5, 16.9, -0.4), (1.5, 17.9, 1.8), 0.03, P.plain(glasses), on, 200, 0.3, 0)
        return self

    def hat(self, field, color, tris=320, gloss=0.05, lo=(-2.7, 15.0, -2.8), hi=(2.7, 19.6, 3.0), name='hat'):
        return self.add(name, field, lo, hi, 0.05, color, only('head'), tris, gloss)

    def tee(self, color, details=()):
        c = W.tee(color, details)
        return self.add('shirt', c.field, (-4.3, 8.6, -2.0), (4.3, 15.6, 2.1), 0.06, c.color, suit_weights, 980, hidden=lambda p: (P.torso(p) < -0.1) & (p[:, 1] > 9.6))

    def shorts(self, skin, color, end=5.75, details=(), sock=0xf7f3ea, ring=None):
        c = W.shorts(color, end, details)
        self.add('trousers', c.field, (-2.4, 5.4 if end > 5.5 else end - 0.4, -2.0), (2.4, 10.3, 2.0), 0.06, c.color, P.leg_weights, 480, hidden=lambda p: p[:, 1] > W.HEM + 0.3)
        return self.add('legs', W.bare_legs, (-2.0, 0.8, -1.0), (2.0, end + 0.7, 1.0), 0.05, W.legs_color(skin, sock, ring), P.leg_weights, 380, line=0.8)

    def trousers(self, color, details=()):
        c = W.trousers(color, details)
        return self.add('trousers', c.field, (-2.4, 1.0, -2.0), (2.4, 10.3, 2.0), 0.06, c.color, P.leg_weights, 780, hidden=lambda p: p[:, 1] > W.HEM + 0.3)

    def suit(self, color, details=(), split=None, tris=2100):
        c = W.suit(color, details, split)
        return self.add('suit', c.field, (-6.6, 1.0, -2.1), (6.6, 15.6, 2.4), 0.06, c.color, suit_weights, tris)

    def trainers(self, color, sole=0xf7f3ea, stripe=0xf7f3ea):
        return self.add('boots', W.trainers, (-2.2, -0.05, -1.0), (2.2, 1.7, 2.2), 0.045, W.trainers_color(color, sole, stripe), P.leg_weights, 420, 0.06)

    def boots(self, color, sole=0x2c2a30):
        return self.add('boots', P.boots, (-2.2, -0.05, -1.0), (2.2, 2.0, 2.2), 0.045, P.boots_color(color, sole), P.leg_weights, 440, 0.06, hidden=lambda p: p[:, 1] > 1.55)

    def arms(self, skin, grip=False, sleeve=False, both=None):
        """Bare arms, or only the hands (gloves) below long sleeves."""
        for s in (-1, 1):
            top = -P.WRIST + 0.35 if sleeve else -1.5
            part = Part(f'arm{int(s > 0)}', P.arm(grip), (-1.2, -7.9, -0.85), (0.9, top, 1.25), 0.045, P.arm_color(skin, grip) if not sleeve or skin > 0x606060 else P.plain(skin, 0.12), lambda q, s=s: P.arm_weights(q * V(s, 1, 1), s), 300 if sleeve else 460, line=0.75, place=self.build.arm_place(s))
            self.parts.append(part)
        return self


ORANGE, NAVY, WHITE = 0xf0642d, 0x24408c, 0xf4f1ea
FAIR, WARM, OLIVE, BROWN, DEEP, PALE = 0xf0b78e, 0xe6a679, 0xcf935f, 0x9c623c, 0x70432b, 0xf6c8a8


# -- islanders: each one somebody else

def ben():
    return Someone(Build(fat=-0.15, nose=0.1, jaw=0.05)).head(FAIR, 0x4a8a4a, 'crop', 0x5a3a22, shout=True, stubble=True).tee(W.stripes(0xffd23f, 0xfbf6ea)).shorts(FAIR, 0x2f4fa8).trainers(0xd8453a).arms(FAIR)


def kofi():
    return Someone(Build(fat=-0.7, height=1.09, leg=1.06, jaw=-0.04, nose=0.25, long=0.12)).head(DEEP, 0x3a2414, 'curls', 0x1c1717, lips=0.035, shout=True).tee(0x2fb09a, [W.Detail(W.patch(0, 12.6, 0.62, 0.55, 1, 0.5), 0xffd23f, 0.01)]).shorts(DEEP, 0xe8743b, ring=0xe8743b).trainers(0x3f7fd0).arms(DEEP)


def anna():
    return Someone(Build(fat=-0.35, woman=1, height=0.97, eyes=0.3, nose=-0.18, snub=0.8, chin=-0.1, jaw=-0.1)).head(PALE, 0x3f8fd0, 'ponytail', 0xe3ad48, 0xc08a3a, tie=0xff6fa0, shout=True, lip=0xc8434a, lashes=1, freckles=True).tee(0xe2333a).shorts(PALE, 0x3a6fc0, 6.5).trainers(0xf4f1ea, 0xff8fb0, 0xff6fa0).arms(PALE)


def gus():
    """A heavy man on holiday."""
    return Someone(Build(fat=1.6, height=0.98, leg=0.95, cheeks=1, nose=0.45, jaw=0.14, broad=0.02)).head(WARM, 0x3f7fb0, 'rim', 0xb9b3ac, tache=True, age=1, glasses=0x2a2d38).hat(W.straw_hat, W.straw_color, 380, 0).tee(W.flowers(0x1f8fb8, 0xfff3e0, 0xffb52e)).shorts(WARM, 0xd9c49a, 4.9).trainers(0x8a5a34, 0x3a2f2a, 0xc79a68).arms(WARM)


def mei():
    return Someone(Build(fat=-0.45, woman=0.95, height=0.91, eyes=0.22, nose=-0.28, cheeks=0.25, broad=0.04, long=-0.08)).head(0xf0c49a, 0x2f1d12, 'bob', 0x1f1a22, shout=True, lip=0xb83a4a, lashes=0.8).tee(0x8a4fc0, [W.Detail(W.level(12.3, 0.3, W.not_arms), 0xf6d8ff, 0.0)]).trousers(0xf0e6d2).trainers(0x2f8f86).arms(0xf0c49a)


def angus():
    """Tall and broad, with a red beard."""
    return Someone(Build(fat=0.15, strong=1, height=1.1, jaw=0.12, nose=0.3, chin=0.3)).head(PALE, 0x4a8fb0, 'quiff', 0xb8501f, beard=1.0, tache=True, brow_weight=0.02).tee(0x3f7a45, [W.Detail(W.patch(0.95, 12.9, 0.4, 0.4), 0x356a3b, 0.05)]).trousers(0x4a4540).boots(0x8a5530).arms(PALE)


def rosa():
    """The oldest of them."""
    return Someone(Build(fat=0.55, woman=0.8, height=0.9, leg=0.95, nose=0.2, cheeks=0.5, jaw=0.06)).head(OLIVE, 0x5a3a22, 'bun', 0xcfcbd0, 0x9a949a, age=1, shout=True, lip=0xb04848, lashes=0.3, glasses=0xc0392b).tee(0xff8a70, [W.Detail(W.zipper(14.4, 9.2, 0.05), 0xfff0e0, 0.03), W.Detail(W.patch(0.95, 10.1, 0.45, 0.45, 1, 0.12, True), 0xe8705a, 0.05)]).trousers(0x5f7f9a).trainers(0xf4f1ea, 0xd9d2c4, 0xff8a70).arms(OLIVE)


def ravi():
    return Someone(Build(fat=0.45, height=0.98, nose=0.35, cheeks=0.4, long=0.05)).head(BROWN, 0x2f1d12, 'crop', 0x18141a, beard=0.25, tache=True, glasses=0x23252c, brow_weight=0.02).tee(0xf4f1ea, [W.Detail(lambda p: np.maximum(np.abs(p[:, 0] * 0.8 + p[:, 1] - 12.4) - 0.3, W.not_arms(p)), 0xe2333a, 0.0), W.Detail(lambda p: np.maximum(np.abs(p[:, 0] * 0.8 + p[:, 1] - 11.5) - 0.3, W.not_arms(p)), 0x2f4fa8, 0.0)]).shorts(BROWN, 0x30343f, 5.2).trainers(0x30343f, stripe=0xe2333a).arms(BROWN)


def zoe():
    return Someone(Build(fat=1.15, woman=1, height=1.0, eyes=0.2, nose=0.12, cheeks=0.7)).head(BROWN, 0x3a2414, 'afro', 0x3a221c, shout=True, lip=0xb03a4c, lips=0.03, lashes=1).tee(W.stripes(0xfbf6ea, 0x24408c, gap=0.62, half=0.16)).shorts(BROWN, 0x2b4a80, 5.0).trainers(0xffb52e).arms(BROWN)


def lena():
    """Long red hair, and nearly as tall as the men."""
    return Someone(Build(fat=-0.25, woman=1, height=1.04, leg=1.04, eyes=0.24, nose=0.0, long=0.08, jaw=-0.04)).head(PALE, 0x4a9a5a, 'loose', 0xa8441f, shout=True, lip=0xb8404a, lashes=0.9, freckles=True).tee(0x2f6f5a, [W.Detail(W.trunk_band(11.6, 0.2), 0xf4f1ea, 0.0), W.Detail(W.trunk_band(12.4, 0.2), 0xffb52e, 0.0)]).trousers(0x3f5f8f).trainers(0xe8743b).arms(PALE)


def omar():
    """Grey and thin, in a linen shirt."""
    buttons = [W.Detail(lambda p, y=y: np.maximum(np.hypot(p[:, 0], p[:, 1] - y) - 0.1, -p[:, 2]), 0x8a6a4a, 0.06, 0.03) for y in (10.2, 11.2, 12.2, 13.2)]
    return Someone(Build(fat=-0.55, height=1.05, leg=1.03, nose=0.4, long=0.18, chin=0.15)).head(DEEP, 0x2f1d12, 'buzz', 0xb4b0ae, 0x8a8684, beard=0.15, tache=True, age=1).tee(0xf0e2c0, [W.Detail(W.zipper(14.4, 9.1, 0.16), 0xe0cfa6, 0.04), *buttons]).trousers(0x7a5638).boots(0x4a3426).arms(DEEP)


def ida():
    """The smallest, under a woolly hat."""
    return Someone(Build(fat=0.1, woman=0.9, height=0.86, leg=0.97, eyes=0.34, nose=-0.25, snub=0.9, cheeks=0.45, long=-0.1, broad=0.03)).head(FAIR, 0x4a7fc0, 'tail', 0xd8a850, 0xa87c34, shout=True, lip=0xc0505a, lashes=0.6, freckles=True).hat(W.beanie, P.plain(0xe0a02a), 420, 0).tee(0xc8364a, [W.Detail(W.patch(0, 10.2, 0.85, 0.5, 1, 0.2), 0xa82a3c, 0.07), W.Detail(W.line([(0.3, 14.4, 1.2), (0.36, 13.4, 1.5)], 0.06), 0xf4f1ea, 0.07)]).shorts(FAIR, 0x4a5a3a, 4.8, ring=0xe0a02a).trainers(0x2b4a80).arms(FAIR)


def kai():
    """A surfer: broad shoulders and long black hair."""
    return Someone(Build(fat=-0.1, strong=0.95, height=1.03, jaw=0.1, nose=0.15, chin=0.2, broad=0.02)).head(OLIVE, 0x2f1d12, 'ponytail', 0x17141a, tie=0xffd23f, shout=True, stubble=True, brow_weight=0.02).tee(W.flowers(0x23283a, 0xff7f9a, 0xffe06a, 11)).shorts(OLIVE, 0xffc23f, 5.1, [W.Detail(lambda p: np.abs(p[:, 1] - 5.95) - 0.2, 0x1fa0a8, 0.0)]).trainers(0x1fa0a8).arms(OLIVE)


# -- the crew of the rig: overalls, waistcoat, hard hat

def rig(build, skin, hat, badge, glove=0x8a6a3a, suit=0xf28c28, vest=0xc8f03c, **face):
    return Someone(build).head(skin, **face).hat(W.hard_hat, W.hat_color(hat, badge), 420, 0.2).suit(suit, W.hi_vis(vest), tris=1700).boots(0x6b4a2a).arms(glove, sleeve=True)


def rig1():
    return rig(Build(fat=1.3, height=0.98, cheeks=0.8, nose=0.45, jaw=0.12), WARM, 0xffd23f, 0x2f6fd0, eyes=0x4a8a4a, hair='under', color=0x6b4226, tache=True, stubble=True)


def rig2():
    return rig(Build(fat=-0.5, height=1.07, nose=0.25, long=0.1), DEEP, 0xf4f1ea, 0xf0642d, eyes=0x3a2414, hair='under', color=0x1c1717, shout=True, lips=0.03)


def rig3():
    return rig(Build(fat=0.0, woman=0.9, height=0.95, eyes=0.22, nose=-0.15, snub=0.5), FAIR, 0xffd23f, 0xe2333a, suit=0x35609c, eyes=0x4a8fb0, hair='tail', color=0xc98a3a, shout=True, lip=0xb8444a, lashes=0.8, freckles=True)


def rig4():
    return rig(Build(fat=0.3, strong=0.9, height=1.05, jaw=0.14, nose=0.3), OLIVE, 0x3f8fd0, 0xffffff, eyes=0x3a2a1a, hair='under', color=0x241c1c, beard=0.7, tache=True, age=0.6, brow_weight=0.02)


def rig5():
    return rig(Build(fat=0.95, woman=1, height=0.97, eyes=0.2, nose=0.05, cheeks=0.6), BROWN, 0xf0642d, 0xffffff, suit=0x2f4a78, vest=0xff8a2a, eyes=0x3a2414, hair='tail', color=0x1c1418, shout=True, lip=0xa83a4a, lips=0.025, lashes=0.9)


def rig6():
    """Close to his pension."""
    return rig(Build(fat=-0.35, height=1.0, nose=0.5, long=0.15, chin=0.1), PALE, 0xf4f1ea, 0x2f9f5a, suit=0xb8432f, eyes=0x4a8fb0, hair='under', color=0xd0ccc8, tache=True, age=1, glasses=0x2a2d38)


def rig7():
    return rig(Build(fat=0.25, strong=0.4, height=0.93, jaw=0.08, nose=-0.05, cheeks=0.35, broad=0.05, long=-0.08), 0xe2b184, 0x3fae5a, 0xffd23f, suit=0x4a5a48, vest=0xff8a2a, eyes=0x2f1d12, hair='under', color=0x17141a, shout=True, stubble=True)


# -- sailors of level 8

def sailor(build, skin, hat, tint, **face):
    return Someone(build).head(skin, **face).hat(hat, tint, 420, 0.03).suit(NAVY, W.sailor_collar(), split=WHITE, tris=1700).boots(0x23252e).arms(skin, sleeve=True)


ROUND = (W.round_cap, W.cap_color(0xf7f3ea, 0x1f3566))


def sailor1():
    return sailor(Build(fat=-0.4, height=1.04, nose=0.15, long=0.06), FAIR, *ROUND, eyes=0x4a8a4a, hair='under', color=0x5a3a22, shout=True)


def sailor2():
    return sailor(Build(fat=1.15, height=0.97, cheeks=0.8, nose=0.2), BROWN, *ROUND, eyes=0x3a2414, hair='under', color=0x18141a, shout=True, stubble=True)


def sailor3():
    return sailor(Build(fat=-0.15, woman=0.95, height=0.94, eyes=0.24, nose=-0.2, snub=0.6), PALE, *ROUND, eyes=0x3f8fd0, hair='tail', color=0xd9a040, brow=0xa8762c, shout=True, lip=0xc04048, lashes=0.9)


def sailor4():
    """An old hand, as broad as a door."""
    return sailor(Build(fat=0.5, strong=0.9, height=1.07, jaw=0.12, nose=0.4, cheeks=0.3), WARM, *ROUND, eyes=0x3f7fb0, hair='under', color=0xb0531f, beard=0.9, tache=True, brow_weight=0.02)


def sailor5():
    return sailor(Build(fat=-0.35, woman=1, height=1.03, leg=1.04, eyes=0.2, nose=0.05, long=0.05), DEEP, *ROUND, eyes=0x3a2414, hair='tail', color=0x1c1717, shout=True, lip=0xa03a48, lips=0.03, lashes=1)


def captain():
    gold = 0xffc83a
    bars = [W.Detail(W.sleeve_band(5.0 - 0.32 * k, 0.09), gold, 0.03, 0.03) for k in range(3)]
    buttons = [W.Detail(lambda p, y=y: np.maximum(np.hypot(np.abs(p[:, 0]) - 0.5, p[:, 1] - y) - 0.12, -p[:, 2]), gold, 0.08, 0.03) for y in (10.4, 11.4, 12.4)]
    front = [W.Detail(lambda p: np.maximum(np.maximum(np.abs(p[:, 0]) - 0.75 * (p[:, 1] - 13.0), 13.0 - p[:, 1]), -p[:, 2]), WHITE, 0.0), W.Detail(W.line([(0, 13.1, 1.4), (0, 14.4, 0.9)], 0.13), 0x17181f, 0.05), W.Detail(W.zipper(13.0, 9.3, 0.04), 0x14233f, -0.03)]
    p = Someone(Build(fat=0.45, height=1.03, nose=0.4, cheeks=0.3)).head(WARM, 0x3f7fb0, 'under', 0xe4e2e0, beard=0.8, tache=True, age=1)
    return p.hat(W.officer_cap, W.officer_color(0xf7f3ea, 0x1a2a4a), 460, 0.05).suit(0x1f3058, front + buttons + bars, split=0x1f3058, tris=1700).boots(0x17181f).arms(WARM, sleeve=True)


# -- always the same man

def winchman():
    p = Someone(Build(fat=-0.1, strong=0.45, jaw=0.08, chin=0.2)).head(FAIR, 0x3f7fb0, color=0x5a3a22, stubble=True, brow_weight=0.01)
    p.hat(W.flight_helmet, W.flight_color(0xf7f3ea, 0xe8262b), 560, 0.2).hat(W.visor(0.78, 1.5), P.plain(0x24506e), 150, 0.8, name='visor').hat(W.microphone, P.plain(0x2a2d38), 70, 0.1, name='mic')
    p.suit(ORANGE, W.harness()).add('ring', W.ring_hook, (-0.6, 12.1, 1.4), (0.6, 13.3, 2.0), 0.04, P.plain(0xd5dae2, 0.3), only('chest'), 130, 0.5, 0.6)
    return p.boots(0x2a2d38).arms(0x2a2d38, grip=True, sleeve=True)


def soldier():
    p = Someone(Build(fat=0.1, strong=0.75, height=1.02, jaw=0.16, chin=0.25, nose=0.2, smile=-1.6, frown=1.3)).head(OLIVE, 0x3a2a1a, color=0x241c1c, stubble=True, ridge=1.5, brow_weight=0.03)
    p.hat(W.combat_helmet, W.combat_color, 480, 0.08).hat(W.chin_strap, P.plain(0x15161c), 90, name='strap')
    p.suit(0x2b2e3a, W.armour()).add('pack', W.pack, (-2.0, 10.2, -3.6), (2.0, 15.0, -1.2), 0.06, W.pack_color, only('chest'), 260)
    return p.boots(0x15161c, 0x0f1015).arms(0x1b1d25, grip=True, sleeve=True)


def pilot():
    """At the controls of the helicopter: only ever seen through the glass."""
    p = Someone(Build(fat=0, strong=0.3)).head(FAIR, 0x3f7fb0, color=0x5a3a22)
    p.hat(W.flight_helmet, W.flight_color(0xf7f3ea, 0xd9dde4), 420, 0.2).hat(W.visor(-0.3, 0.95), P.plain(0x20242f), 140, 0.85, name='visor').hat(W.microphone, P.plain(0x23252c), 60, 0.1, name='mic')
    return p.suit(0x2f4fa0, [W.Detail(W.zipper(), 0x1d2f60, 0.02, 0.03), W.Detail(W.line([(0.85, 9.8, 1.4), (0.95, 12.2, 1.5), (1.0, 14.2, 0.95), (1.05, 14.9, -0.1), (0.8, 13.5, -1.3)], 0.24), 0xffd23f, 0.1), W.Detail(W.trunk_band(10.2, 0.22), 0xffd23f, 0.1)], tris=1300).boots(0x23252c).arms(0x2a2d38, grip=True, sleeve=True)


CAST = [ben, kofi, anna, gus, mei, angus, rosa, ravi, zoe, lena, omar, ida, kai, rig1, rig2, rig3, rig4, rig5, rig6, rig7, sailor1, sailor2, sailor3, sailor4, sailor5, captain, winchman, soldier, pilot]


@lru_cache(None)
def someone(name):
    """Parts, the way points are moved into place, and the size of the textures."""
    if name == 'mechanic':
        return P.mechanic(), lambda p: p, 1024
    who = {f.__name__: f for f in CAST}[name]()
    return who.parts, who.build, 512


NAMES = ['mechanic', *(f.__name__ for f in CAST)]
