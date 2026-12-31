"""Shapes for the fittings, made with Blender's own bevels, and the bag they are collected in.

Each piece has a role instead of a colour (`dark`, `accent`, `screen`...): the game looks up what the role looks
like in the livery the helicopter wears.
"""
import math

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.geometry import tessellate_polygon
from scipy.interpolate import CubicSpline

# In the order of the game's list (ROLES in src/render/copter.ts).
ROLES = ['body', 'belly', 'trim', 'stripe', 'dark', 'metal', 'accent', 'blade', 'tip', 'chrome', 'rubber', 'lining', 'floor', 'seat', 'bench', 'panel',
         'steel', 'hot', 'soot', 'black', 'green', 'blue', 'amber', 'white', 'red', 'lamp', 'port', 'starboard', 'orange', 'lens', 'grey', 'strap', 'sky', 'earth']


def turn(axis, a):
    return np.array(Matrix.Rotation(a, 3, axis.upper()))


class Bag:
    def __init__(self):
        self.pieces = {}

    def add(self, node, role, v, f, at=(0, 0, 0), rot=(), both=False, smooth=38):
        """Puts a piece into a node. `rot`: (axis, angle) one after another; `both`: also on the port side."""
        v = np.asarray(v, float).reshape(-1, 3)
        for axis, a in rot:
            v = v @ turn(axis, a).T
        v = v + np.asarray(at, float)
        self.pieces.setdefault(node, []).append((role, v, [tuple(q) for q in f], smooth))
        if both:
            self.pieces[node].append((role, v * (1, 1, -1), [tuple(q)[::-1] for q in f], smooth))

    def triangles(self):
        return sum(len(q) - 2 for pieces in self.pieces.values() for _, _, f, _ in pieces for q in f)

    def join(self, node):
        """All pieces of a node as one Blender mesh, a material slot for each role."""
        v, f, slot, bend, n = [], [], [], [], 0
        for role, pv, pf, smooth in self.pieces[node]:
            v.append(pv)
            f += [tuple(i + n for i in q) for q in pf]
            slot += [ROLES.index(role)] * len(pf)
            bend += [smooth] * len(pf)
            n += len(pv)
        me = bpy.data.meshes.new(node)
        me.from_pydata(np.concatenate(v).tolist(), [], f)
        for r in ROLES:
            me.materials.append(bpy.data.materials.get(r) or bpy.data.materials.new(r))
        me.polygons.foreach_set('material_index', slot)
        me.polygons.foreach_set('use_smooth', [True] * len(f))
        me.update()
        # Hard edges by the angle each piece asks for.
        bm = bmesh.new()
        bm.from_mesh(me)
        bm.faces.ensure_lookup_table()
        for e in bm.edges:
            if len(e.link_faces) == 2:
                e.smooth = e.calc_face_angle(0) < math.radians(bend[e.link_faces[0].index])
        bmesh.ops.triangulate(bm, faces=bm.faces)
        bm.to_mesh(me)
        bm.free()
        ob = bpy.data.objects.new(node, me)
        bpy.context.scene.collection.objects.link(ob)
        return ob


def bevelled(bm, r, steps):
    if r > 0:
        sharp = [e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0) > 0.6]
        bmesh.ops.bevel(bm, geom=sharp, offset=r, segments=steps, profile=0.5, affect='EDGES', clamp_overlap=True)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.verts.index_update()
    v = np.array([q.co[:] for q in bm.verts])
    f = [[q.index for q in p.verts] for p in bm.faces]
    bm.free()
    return v, f


def box(x, y, z, r=0.2, steps=2, taper=(1, 1)):
    """A block with rounded edges; `taper` scales its top. Small ones keep it simple: nobody sees their corners."""
    size = max(x, y, z)
    r, steps = 0 if size < 1.4 or r < 0.07 else r, 1 if size < 3 else min(steps, 2)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts:
        k = taper if v.co.y > 0 else (1, 1)
        v.co = Vector((v.co.x * x * k[0], v.co.y * y, v.co.z * z * k[1]))
    return bevelled(bm, r, steps)


def plate(pts, thick, r=0.1, steps=1):
    """A flat shape in side view, `thick` across."""
    p = np.asarray(pts, float)
    if np.sum(p[:, 0] * np.roll(p[:, 1], -1) - np.roll(p[:, 0], -1) * p[:, 1]) < 0:
        p = p[::-1]
    bm = bmesh.new()
    a = [bm.verts.new((x, y, thick / 2)) for x, y in p]
    b = [bm.verts.new((x, y, -thick / 2)) for x, y in p]
    bm.faces.new(a)
    bm.faces.new(b[::-1])
    n = len(p)
    for i in range(n):
        bm.faces.new((a[i], b[i], b[(i + 1) % n], a[(i + 1) % n]))
    return bevelled(bm, r, steps)


def path(pts, n):
    p = np.asarray(pts, float)
    if len(p) == 2 or n == 0:
        return p
    d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1) ** 0.5)]
    return CubicSpline(d, p)(np.linspace(0, d[-1], n))


def tube(pts, r, n=16, sides=8, closed=False, caps=True, squash=1.0, up=(0, 1, 0)):
    """A pipe through points; the radius may be a function of the way along it, 0 .. 1. `squash` widens it."""
    if not callable(r) and r < 0.21:
        sides = min(sides, 5)
    c = np.asarray(pts, float) if closed or n == 0 else path(pts, n)
    m = len(c)
    t = np.roll(c, -1, 0) - np.roll(c, 1, 0) if closed else np.gradient(c, axis=0)
    t /= np.linalg.norm(t, axis=1, keepdims=True)
    a = np.asarray(up, float)
    a = a - (a @ t[0]) * t[0]
    if np.linalg.norm(a) < 0.1:
        a = np.cross(t[0], (1, 0, 0) if abs(t[0][0]) < 0.9 else (0, 0, 1))
    v = []
    for i in range(m):
        a = a - (a @ t[i]) * t[i]
        a /= np.linalg.norm(a)
        b = np.cross(t[i], a)
        k = r(i / max(1, m - 1)) if callable(r) else r
        q = np.arange(sides) / sides * 2 * np.pi
        v.append(c[i] + k * (np.cos(q)[:, None] * a + np.sin(q)[:, None] * b * squash))
    f = []
    for i in range(m if closed else m - 1):
        j = (i + 1) % m
        f += [(i * sides + k, i * sides + (k + 1) % sides, j * sides + (k + 1) % sides, j * sides + k) for k in range(sides)]
    if caps and not closed:
        f += [tuple(range(sides))[::-1], tuple((m - 1) * sides + k for k in range(sides))]
    return np.concatenate(v), f


def rod(a, b, r, sides=8, r2=None):
    return tube([a, b], (lambda t: r + ((r2 if r2 is not None else r) - r) * t), 0, sides)


def lathe(profile, sides=20, smooth=0, caps=True):
    """Turned round the y axis; the profile runs (radius, height)."""
    p = np.asarray(profile, float)
    if smooth:
        p = path(p, smooth)
        p[:, 0] = np.maximum(p[:, 0], 0)
    if p[-1][1] < p[0][1]:
        p = p[::-1]
    q = np.arange(sides) / sides * 2 * np.pi
    v = np.concatenate([np.stack([r * np.cos(q), np.full(sides, y), -r * np.sin(q)], -1) for r, y in p])
    f = []
    for i in range(len(p) - 1):
        for k in range(sides):
            l = (k + 1) % sides
            quad = (i * sides + k, i * sides + l, (i + 1) * sides + l, (i + 1) * sides + k)
            if p[i][0] < 1e-6:
                quad = quad[:1] + quad[2:]
            elif p[i + 1][0] < 1e-6:
                quad = quad[:3]
            f.append(quad)
    if caps and p[0][0] > 1e-6:
        f.append(tuple(range(sides))[::-1])
    if caps and p[-1][0] > 1e-6:
        f.append(tuple((len(p) - 1) * sides + k for k in range(sides)))
    return v, f


def disc(r, h, sides=16, edge=0.0):
    """A cylinder on the y axis, its rims rounded."""
    e = edge or 1e-3
    return lathe([[0, -h / 2], [r - e, -h / 2], [r, -h / 2 + e], [r, h / 2 - e], [r - e, h / 2], [0, h / 2]] if edge else [[0, -h / 2], [r, -h / 2], [r, h / 2], [0, h / 2]], sides)


def ball(r, sides=14, rows=9, scale=(1, 1, 1)):
    a = np.linspace(-np.pi / 2, np.pi / 2, rows)
    v, f = lathe(np.stack([np.maximum(np.cos(a), 0) * r, np.sin(a) * r], -1), sides)
    return v * np.asarray(scale, float), f


def loft(rings, caps=True):
    m = len(rings[0])
    v = np.concatenate(rings)
    f = []
    for i in range(len(rings) - 1):
        f += [(i * m + k, i * m + (k + 1) % m, (i + 1) * m + (k + 1) % m, (i + 1) * m + k) for k in range(m)]
    if caps:
        f += [tuple(range(m))[::-1], tuple((len(rings) - 1) * m + k for k in range(m))]
    # Outwards, whichever way the rings ran.
    mid = v.mean(0)
    s = 0
    for q in f[:m]:
        a, b, c = v[q[0]], v[q[1]], v[q[2]]
        s += np.cross(b - a, c - a) @ (a - np.asarray(rings[0]).mean(0))
    return v, (f if s > 0 else [q[::-1] for q in f])


def sweep(track, normals, profile, closed=True):
    """A seal round an opening: the profile's points are (outwards along the surface, up from it)."""
    p, n = np.asarray(track, float), np.asarray(normals, float)
    t = np.roll(p, -1, 0) - np.roll(p, 1, 0)
    t /= np.linalg.norm(t, axis=1, keepdims=True) + 1e-9
    out = np.cross(t, n)
    mid = p.mean(0)
    if np.mean(np.sum(out * (p - mid), 1)) < 0:
        out = -out
    m = len(profile)
    v = np.concatenate([p + out * a + n * b for a, b in profile]).reshape(m, -1, 3).transpose(1, 0, 2).reshape(-1, 3)
    k = len(p)
    f = []
    for i in range(k):
        j = (i + 1) % k
        f += [(i * m + q, i * m + q + 1, j * m + q + 1, j * m + q) for q in range(m - 1)]
    # Facing up from the surface.
    q = f[len(f) // 2 // (m - 1) * (m - 1) + (m - 1) // 2]
    a, b, c = v[q[0]], v[q[1]], v[q[2]]
    if np.cross(b - a, c - a) @ n[q[0] // m] < 0:
        f = [x[::-1] for x in f]
    return v, f


def mirrored(v, f):
    return v * (1, 1, -1), [tuple(q)[::-1] for q in f]


def fill(points3, order):
    return tessellate_polygon([[Vector(points3[i]) for i in order]])
