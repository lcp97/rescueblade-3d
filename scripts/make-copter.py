"""
Makes the helicopter with Blender: public/models/copter.glb.gz (its parts), copter-relief.webp (seams and rivets)
and copter-shade.webp (contact shade of the painted skin). The paint itself is put on by the game, a sheet for each
of the skins (src/render/liveries.ts), on the outline that this file sends along.

Blender runs as a Python module, no application needed (Python 3.13):

  python -m venv venv && venv/bin/pip install bpy numpy pillow scipy
  venv/bin/python scripts/make-copter.py [--save-blend out.blend] [--draft]

In scripts/blender/copter: shape.py (fuselage, cowling, fin, doors and windows), shell.py (the skin as meshes),
fittings.py (rotors, skids, hoist, engine deck, cockpit, cabin), relief.py (seams and rivets), bag.py (basic shapes).
"""
import gzip
import json
import struct
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent / 'blender'))
import bpy  # (before anything that needs mathutils)
import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt, gaussian_filter
from skimage.measure import marching_cubes

from copter import fittings, relief, shape as S, shell as K

DRAFT = '--draft' in sys.argv
OUT = Path(__file__).parent.parent / 'public' / 'models'
SCALE = 300  # points are stored as whole numbers, this many to a game pixel


def skins(bag):
    """The painted parts, the glass, and into the bag what goes with them."""
    H, C = S.HULL, S.COWLING
    out = {}
    windows = [K.places(H, p) for p in (S.FRONT_WINDOW, S.REAR_WINDOW, S.CHIN_WINDOW)] + [K.refine(p, H) for p in (S.WINDSCREEN, S.ROOF_WINDOW)]
    # A hair of a gap round the door.
    door = K.places(H, S.CABIN_DOOR)
    leaf = K.places(H, S.offset(S.CABIN_DOOR, -0.14))
    pane = K.places(H, S.CABIN_WINDOW)
    fine, coarse = (1.25, 1.45), (2.6, 3.0)
    out['hull'] = K.lift(H, *K.net(H, windows + [door], fine))
    # The boom ends where the duct of the tail rotor begins.
    h = out['hull']
    h.f = h.f[~(np.hypot(h.v[:, 0] - S.FIN_AT[0], h.v[:, 1] - S.FIN_AT[1]) < 8.4)[h.f].any(1)]
    out['door'] = K.lift(H, *K.net(H, [pane], fine, leaf))
    mouth = K.places(C, S.INTAKE)
    out['cowl'] = K.lift(C, *K.net(C, [mouth], fine))
    # Glass a little under the seals.
    def glass(loops):
        v, n, uv, f, k = [], [], [], [], 0
        for l in loops:
            s = K.lift(H, *K.net(H, [], (2.2, 2.4), l), by=-0.3)
            v.append(s.v), n.append(s.n), uv.append(s.uv), f.append(s.f + k)
            k += len(s.v)
        return K.Skin(*map(np.concatenate, (v, n, uv, f)))
    out['glass'] = glass(windows)
    out['doorglass'] = glass([pane])
    # Lining: the inside of the skin, as far as anyone can look in.
    def lining(node, holes, outline=None):
        p, f = K.net(H, holes, coarse, outline)
        mid = p[f].mean(1)
        s = K.lift(H, p, f[mid[:, 0] > -17], by=-K.WALL, inwards=True)
        bag.add(node, 'lining', s.v, s.f, smooth=80)
    lining('inside', windows + [door])
    lining('doorparts', [pane], leaf)
    for loop in windows + [pane]:
        node = 'doorparts' if loop is pane else 'inside'
        bag.add(node, 'rubber', *K.edge(H, loop))
        bag.add(node, 'rubber', *K.seal(H, loop), smooth=70)
    bag.add('inside', 'dark', *K.edge(H, door))
    v, f = K.edge(H, leaf)
    bag.add('doorparts', 'trim', v, [q[::-1] for q in f])
    out['fin'] = fin()
    return out


def fin():
    """The tail fin from its field: a fine mesh, reduced by Blender, with the field's own normals."""
    cell = 0.5 if DRAFT else 0.26
    lo, hi = np.array([-76, 0.5, 0]), np.array([-44.2, 37, 4.4])
    axes = [np.arange(a, b + cell, cell) for a, b in zip(lo, hi)]
    grid = np.stack(np.meshgrid(*axes, indexing='ij'), -1).reshape(-1, 3)
    d = np.concatenate([S.fin_field(g) for g in np.array_split(grid, 24)]).reshape([len(a) for a in axes])
    v, f, _, _ = marching_cubes(d, 0.0, spacing=(cell,) * 3)
    v += lo
    me = bpy.data.meshes.new('fin')
    me.from_pydata(v.tolist(), [], f.tolist())
    ob = bpy.data.objects.new('fin', me)
    bpy.context.scene.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    m = ob.modifiers.new('reduce', 'DECIMATE')
    m.ratio = 2600 / len(f)
    m.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier='reduce')
    v, f = arrays(ob)
    bpy.data.objects.remove(ob)
    v[v[:, 2] < 0.05, 2] = 0
    e = 0.05
    n = np.stack([S.fin_field(v + np.eye(3)[k] * e) - S.fin_field(v - np.eye(3)[k] * e) for k in range(3)], -1)
    n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-9
    a, b, c = v[f[:, 0]], v[f[:, 1]], v[f[:, 2]]
    area = np.cross(b - a, c - a)
    ok = np.linalg.norm(area, axis=1) > 1e-6
    # Nothing on the middle plane itself: the other half closes it.
    ok &= ~(v[f][:, :, 2] < 1e-6).all(1)
    # The wall of the duct has a lining of its own.
    ok &= ~((np.hypot(v[:, 0] - S.FIN_AT[0], v[:, 1] - S.FIN_AT[1]) < 7.75) & (v[:, 2] < 2.35))[f].all(1)
    f, area = f[ok], area[ok]
    back = (area * n[f].sum(1)).sum(1) < 0
    f = np.where(back[:, None], f[:, ::-1], f)
    x0, x1, y0, y1 = S.FIN_BOX
    return K.Skin(v, n, np.stack([(v[:, 0] - x0) / (x1 - x0), (y1 - v[:, 1]) / (y1 - y0)], -1), f)


def arrays(ob):
    me = ob.data
    v = np.empty(len(me.vertices) * 3, np.float32)
    me.vertices.foreach_get('co', v)
    f = np.empty(len(me.loops), np.int32)
    me.loops.foreach_get('vertex_index', f)
    return v.reshape(-1, 3).astype(float), f.reshape(-1, 3)


def skin_object(name, s, flip=False):
    me = bpy.data.meshes.new(name)
    me.from_pydata((s.v * ((1, 1, -1) if flip else 1)).tolist(), [], (s.f[:, ::-1] if flip else s.f).tolist())
    me.polygons.foreach_set('use_smooth', [True] * len(s.f))
    if not flip:
        x, y, w, h = relief.RECTS['hull' if name == 'door' else name] if name in ('hull', 'door', 'cowl', 'fin') else (0, 0, 1, 1)
        uv = (np.array([x, y]) + s.uv[s.f].reshape(-1, 2) * (w, h)) / relief.SIZE
        me.uv_layers.new(name='relief').data.foreach_set('uv', np.stack([uv[:, 0], 1 - uv[:, 1]], -1).ravel())
        me.normals_split_custom_set_from_vertices(s.n.tolist())
    ob = bpy.data.objects.new(name + ('-port' if flip else ''), me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


# What throws shade on what: the turning parts leave the rest alone.
TURNING = ('hub', 'arm', 'tailrotor')
MOVED = {'hub': (0, 23.5, 0), 'arm': (0, 23.5, 0), 'tailrotor': (*S.FIN_AT, -0.9), 'finparts': (*S.FIN_AT, 0)}


def bake(objects, painted):
    """Contact shade: of the fittings into their corners, of the skin into one image."""
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = 12 if DRAFT else 64
    sc.world = sc.world or bpy.data.worlds.new('w')
    sc.world.light_settings.distance = 7
    for name, ob in objects.items():
        turning = name in TURNING
        for o in bpy.context.scene.objects:
            base = o.name.split('-')[0]
            o.hide_render = (o is not ob) if turning else base in TURNING or base in ('glass', 'doorglass')
        a = ob.data.color_attributes.new('shade', 'FLOAT_COLOR', 'CORNER')
        ob.data.color_attributes.active_color = a
        bpy.ops.object.select_all(action='DESELECT')
        ob.select_set(True)
        bpy.context.view_layer.objects.active = ob
        bpy.ops.object.bake(type='AO', target='VERTEX_COLORS')
    w, h = relief.SIZE[0] // 2, relief.SIZE[1] // 2
    im = bpy.data.images.new('shade', w, h, float_buffer=True)
    im.colorspace_settings.name = 'Non-Color'
    mat = bpy.data.materials.new('skin')
    mat.use_nodes = True
    node = mat.node_tree.nodes.new('ShaderNodeTexImage')
    node.image = im
    mat.node_tree.nodes.active = node
    for k, name in enumerate(painted):
        ob = bpy.data.objects[name]
        ob.data.materials.append(mat)
        bpy.ops.object.select_all(action='DESELECT')
        ob.select_set(True)
        bpy.context.view_layer.objects.active = ob
        bpy.ops.object.bake(type='AO', margin=0, use_clear=k == 0)
    px = np.empty(w * h * 4, np.float32)
    im.pixels.foreach_get(px)
    px = px.reshape(h, w, 4)[::-1]
    on = px[..., 3] > 0.5
    soft = gaussian_filter(px[..., 0] * on, 1.6) / np.maximum(gaussian_filter(on.astype(np.float32), 1.6), 1e-3)
    i = distance_transform_edt(~on, return_distances=False, return_indices=True)
    return np.where(on, soft, 0)[i[0], i[1]]


def corners(ob):
    """A fittings mesh as the game wants it: points with normal, role and shade, shared where they agree."""
    me = ob.data
    n = len(me.loops)
    v, _ = arrays(ob)
    idx = np.empty(n, np.int32)
    me.loops.foreach_get('vertex_index', idx)
    nor = np.empty(n * 3, np.float32)
    me.corner_normals.foreach_get('vector', nor)
    nor = nor.reshape(-1, 3)
    shade = np.empty(n * 4, np.float32)
    me.color_attributes['shade'].data.foreach_get('color', shade)
    shade = shade.reshape(-1, 4)[:, 0]
    # One shade for all corners of a point that bend together: no patchwork.
    role = np.empty(len(me.polygons), np.int32)
    me.polygons.foreach_get('material_index', role)
    role = np.repeat(role, 3)
    key = np.concatenate([np.round(v[idx] * SCALE), np.round(nor * 60), role[:, None]], 1).astype(np.int64)
    uniq, first, back = np.unique(key, axis=0, return_index=True, return_inverse=True)
    back = back.reshape(-1)
    mean = np.bincount(back, shade) / np.bincount(back)
    f = back.reshape(-1, 3)
    f = f[(f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])]
    return v[idx][first], nor[first], role[first], mean, f


class Glb:
    def __init__(self):
        self.bin, self.views, self.acc, self.meshes, self.nodes = b'', [], [], [], []

    def put(self, a, target, kind, normalized=False, bounds=False):
        a = np.ascontiguousarray(a)
        self.bin += b'\0' * (-len(self.bin) % 4)
        view = {'buffer': 0, 'byteOffset': len(self.bin), 'byteLength': a.nbytes, 'target': target}
        w = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[kind]
        if target == 34962:
            view['byteStride'] = a.dtype.itemsize * a.shape[1]
        code = {'int16': 5122, 'uint16': 5123, 'int8': 5120, 'uint8': 5121, 'uint32': 5125}[a.dtype.name]
        self.views.append(view)
        self.bin += a.tobytes()
        acc = {'bufferView': len(self.views) - 1, 'componentType': code, 'count': len(a), 'type': kind}
        if normalized:
            acc['normalized'] = True
        if bounds:
            acc.update(min=a[:, :w].min(0).tolist(), max=a[:, :w].max(0).tolist())
        self.acc.append(acc)
        return len(self.acc) - 1

    def mesh(self, name, v, n, f, uv=None, look=None):
        pad = lambda a, t: np.concatenate([a, np.zeros((len(a), 1))], 1).astype(t)
        at = {'POSITION': self.put(pad(np.round(v * SCALE), np.int16), 34962, 'VEC3', bounds=True)}
        n = n / (np.linalg.norm(n, axis=1, keepdims=True) + 1e-9)
        at['NORMAL'] = self.put(pad(np.round(n * 32767), np.int16) if uv is not None else pad(np.round(n * 127), np.int8), 34962, 'VEC3', True)
        if uv is not None:
            at['TEXCOORD_0'] = self.put(np.round(np.clip(uv, 0, 1) * 65535).astype(np.uint16), 34962, 'VEC2', True)
        if look is not None:
            at['_LOOK'] = self.put(look.astype(np.uint8), 34962, 'VEC4')
        i = self.put(f.reshape(-1).astype(np.uint16 if len(v) < 65536 else np.uint32), 34963, 'SCALAR')
        self.meshes.append({'name': name, 'primitives': [{'attributes': at, 'indices': i}]})
        self.nodes.append({'name': name, 'mesh': len(self.meshes) - 1})

    def save(self, path, extras):
        self.bin += b'\0' * (-len(self.bin) % 4)
        doc = {'asset': {'version': '2.0', 'generator': 'make-copter.py'}, 'scene': 0, 'scenes': [{'nodes': list(range(len(self.nodes))), 'extras': extras}], 'nodes': self.nodes,
               'meshes': self.meshes, 'accessors': self.acc, 'bufferViews': self.views, 'buffers': [{'byteLength': len(self.bin)}],
               'extensionsUsed': ['KHR_mesh_quantization'], 'extensionsRequired': ['KHR_mesh_quantization']}
        head = json.dumps(doc, separators=(',', ':')).encode()
        head += b' ' * (-len(head) % 4)
        data = struct.pack('<4sII', b'glTF', 2, 28 + len(head) + len(self.bin)) + struct.pack('<I4s', len(head), b'JSON') + head + struct.pack('<I4s', len(self.bin), b'BIN\0') + self.bin
        Path(path).write_bytes(gzip.compress(data, 9, mtime=0))


def outline(s):
    """A surface for the game's painter: rows of points round the half section, in hundredths."""
    k = np.unique(np.r_[0:14, np.round(np.linspace(14, len(s.xs) - 1, 112)).astype(int)])
    return {'x': np.round(s.xs[k], 3).tolist(), 'u': np.round(s.us[k], 5).tolist(), 'rows': np.round(s.rows[k][:, ::4] * 100).astype(int).reshape(len(k), -1).tolist()}


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bag = fittings.everything()
    painted = skins(bag)
    bag.pieces['finparts'] = bag.pieces.pop('fin')
    # Fittings: those of the skin and the door are halves too, as the skin is.
    objects = {}
    for name in bag.pieces:
        ob = bag.join(name)
        ob.location = MOVED.get(name, (0, 0, 0))
        objects[ob.name] = ob
    for name, s in painted.items():
        skin_object(name, s)
        skin_object(name, s, True)
    for name in ('inside', 'doorparts'):
        twin = objects[name].copy()
        twin.name = name + '-port'
        twin.scale = (1, 1, -1)
        bpy.context.scene.collection.objects.link(twin)
    bpy.context.view_layer.update()
    shade = bake(objects, ('hull', 'door', 'cowl', 'fin'))
    if '--save-blend' in sys.argv:
        for o in bpy.context.scene.objects:
            o.hide_render = False
        # Upright in Blender, where z is up.
        top = bpy.data.objects.new('copter', None)
        bpy.context.scene.collection.objects.link(top)
        for o in list(bpy.context.scene.objects):
            if o is not top:
                o.parent = top
        top.rotation_euler = (np.pi / 2, 0, 0)
        bpy.ops.wm.save_as_mainfile(filepath=str(Path(sys.argv[sys.argv.index('--save-blend') + 1]).resolve()))

    g = Glb()
    total = 0
    for name, s in painted.items():
        g.mesh(name, s.v, s.n, s.f, uv=s.uv)
        total += 2 * len(s.f)
        print(f'{name:10} {len(s.f):6} triangles (half)')
    for name, ob in objects.items():
        v, n, role, sh, f = corners(ob)
        g.mesh(name, v, n, f, look=np.stack([role, np.clip(sh, 0, 1) * 255, role * 0, role * 0], -1).round())
        times = {'inside': 2, 'doorparts': 2, 'arm': 4}.get(name, 1)
        total += times * len(f)
        print(f'{name:10} {len(f):6} triangles, {len(v)} points')
    side = lambda p: np.round(p, 2).tolist()
    g.save(OUT / 'copter.glb.gz', {
        'scale': SCALE,
        'surfaces': {'hull': outline(S.HULL), 'cowl': outline(S.COWLING)},
        'fin': S.FIN_BOX,
        'relief': {k: [r[0] / relief.SIZE[0], r[1] / relief.SIZE[1], r[2] / relief.SIZE[0], r[3] / relief.SIZE[1]] for k, r in relief.RECTS.items()},
        'windows': [side(p) for p in (S.FRONT_WINDOW, S.CABIN_WINDOW, S.REAR_WINDOW, S.CHIN_WINDOW)],
        'panes': [np.round(np.stack([p[:, 0], p[:, 1]], -1), 4).tolist() for p in (S.WINDSCREEN, S.ROOF_WINDOW)],
    })
    normal, dark = relief.paint()
    Image.fromarray(np.round((normal * 0.5 + 0.5) * 255).astype(np.uint8)).save(OUT / 'copter-relief.webp', lossless=True, quality=100, method=6)
    # The grooves are dirty too.
    small = dark.reshape(dark.shape[0] // 2, 2, dark.shape[1] // 2, 2).mean((1, 3))
    ao = np.clip(shade * 1.1, 0, 1)
    Image.fromarray((np.clip(ao * (1 - 0.75 * small), 0, 1) * 255).round().astype(np.uint8)).convert('RGB').save(OUT / 'copter-shade.webp', quality=90, method=6)
    print(total, 'triangles in all;', *(f'{p.name} {p.stat().st_size // 1024} KB' for p in sorted(OUT.glob('copter*'))))


if __name__ == '__main__':
    main()
