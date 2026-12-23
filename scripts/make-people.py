"""
Makes the people of the game with Blender: public/models/<name>.glb.gz (body, skeleton and skin weights)
and its painted textures <name>.webp (colour) and <name>-normal.webp (folds, seams, wrinkles).

Blender runs as a Python module, no application needed (Python 3.13):

  python -m venv venv && venv/bin/pip install bpy numpy pillow scipy scikit-image xatlas
  venv/bin/python scripts/make-people.py [names] [--save-blend out.blend] [--draft]

Who there is, is in scripts/blender/cast.py; the sculpt itself in person.py (the body), build.py (what
makes people differ) and wardrobe.py (hair and clothes). Every part becomes a fine mesh, Blender reduces it to
few triangles and bakes the soft shade; what the reduction loses is painted into the
textures from the sculpt itself.
"""
import gzip
import json
import struct
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent / 'blender'))
import numpy as np

import cast
import person
from sdf import V, length, mesh, normal

DRAFT = '--draft' in sys.argv  # quicker and coarser, to try things out
SS = 1 if DRAFT else 2  # painted at twice the size, then reduced
OUT = Path(__file__).parent.parent / 'public' / 'models'
# Texture detail per part: faces are looked at, soles are not.
DENSITY = {'face': 2.0, 'eyes': 3.0, 'cap': 1.6, 'peak': 1.1, 'moustache': 1.4, 'brows': 1.4, 'hair': 1.1, 'arm0': 1.25, 'arm1': 1.25, 'watch': 1.7, 'buckles': 1.1, 'boots': 1.0, 'dungarees': 1.0, 'shirt': 0.95, 'rag': 0.9, 'suit': 0.9, 'hat': 1.0, 'legs': 0.6, 'pack': 0.6, 'glasses': 0.5, 'visor': 0.4}


def sculpt(args):
    who, i = args
    p = cast.someone(who)[0][i]
    return mesh(p.field, p.lo, p.hi, p.cell)


def to_blender(v):
    return np.stack([v[:, 0], -v[:, 2], v[:, 1]], -1)


def reduce(bpy, part, v, f):
    """Few triangles, no hidden faces."""
    if part.hidden is not None:
        # Before reducing, so that no triangles are spent on what never shows.
        f = f[~part.hidden(v)[f].all(-1)]
        used = np.unique(f)
        back = np.zeros(len(v), int)
        back[used] = np.arange(len(used))
        v, f = v[used], back[f]
    me = bpy.data.meshes.new(part.name)
    me.from_pydata(v.tolist(), [], f.tolist())
    ob = bpy.data.objects.new(part.name, me)
    bpy.context.scene.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    m = ob.modifiers.new('reduce', 'DECIMATE')
    m.ratio = min(1, part.tris / len(f))
    m.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier='reduce')
    me = ob.data
    n = len(me.vertices)
    vv = np.empty(n * 3, np.float32)
    me.vertices.foreach_get('co', vv)
    ff = np.empty(len(me.loops), np.int32)
    me.loops.foreach_get('vertex_index', ff)
    bpy.data.objects.remove(ob)
    return vv.reshape(-1, 3), ff.reshape(-1, 3)


def seen(q, f):
    """Which triangles can be seen from outside at all: rays in some 90 directions, one must get away."""
    from mathutils import Vector
    from mathutils.bvhtree import BVHTree
    tree = BVHTree.FromPolygons(q.tolist(), f.tolist())
    k = np.arange(180) + 0.5
    phi, z = k * 2.399963, 1 - 2 * k / 180
    rays = np.stack([np.cos(phi) * np.sqrt(1 - z * z), np.sin(phi) * np.sqrt(1 - z * z), z], -1)
    mid = q[f].mean(1)
    n = unit(np.cross(q[f[:, 1]] - q[f[:, 0]], q[f[:, 2]] - q[f[:, 0]]))
    ok = np.zeros(len(f), bool)
    for i in range(len(f)):
        # Corners too: a big triangle may peep out at one end.
        for at in (mid[i], *(mid[i] * 0.25 + q[f[i]] * 0.75)):
            o = Vector((at + n[i] * 0.01).tolist())
            if any(tree.ray_cast(o, Vector(r.tolist()), 6.0)[0] is None for r in rays[rays @ n[i] > 0.08]):
                ok[i] = True
                break
    # And their neighbours: they may show between two samples, or when a joint bends.
    near = np.zeros(len(q), bool)
    near[f[ok]] = True
    return near[f].any(1)


def unwrap(v, f, size):
    """UVs per corner (v upwards), in few large islands on one square. Each part's scale in `v` sets its detail."""
    import xatlas
    atlas = xatlas.Atlas()
    atlas.add_mesh(v, f.astype(np.uint32))
    c = xatlas.ChartOptions()
    c.max_iterations = 4
    c.normal_deviation_weight = 1.0
    c.normal_seam_weight = 0.5
    c.roundness_weight = 0.01
    c.straightness_weight = 3.0
    c.max_cost = 6.0 if size > 512 else 14.0
    p = xatlas.PackOptions()
    p.resolution = size
    p.padding = 4 if size > 512 else 2
    p.bilinear = True
    p.bruteForce = True
    atlas.generate(c, p)
    _, idx, uv = atlas[0]
    print(f'{atlas.chart_count} islands, {atlas.width}x{atlas.height}, {atlas.utilization:.0%} used')
    assert len(idx) == len(f)
    # (xatlas already gives 0 .. 1 on both sides.)
    return uv[idx].astype(np.float32)


def assemble(bpy, v, f, uv):
    """One Blender mesh of all parts."""
    me = bpy.data.meshes.new('person')
    me.from_pydata(to_blender(v).tolist(), [], f.tolist())
    me.uv_layers.new(name='UVMap').data.foreach_set('uv', uv.ravel())
    me.polygons.foreach_set('use_smooth', np.ones(len(f), bool))
    ob = bpy.data.objects.new('person', me)
    bpy.context.scene.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    return ob


def bake_shade(bpy, ob, size):
    """Soft contact shade from Cycles, as an image of 0 .. 1."""
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = 8 if DRAFT else 64
    sc.world = bpy.data.worlds.new('w')
    sc.world.light_settings.distance = 1.6
    im = bpy.data.images.new('shade', size, size, float_buffer=True)
    im.colorspace_settings.name = 'Non-Color'
    mat = bpy.data.materials.new('person')
    mat.use_nodes = True
    node = mat.node_tree.nodes.new('ShaderNodeTexImage')
    node.image = im
    mat.node_tree.nodes.active = node
    ob.data.materials.append(mat)
    bpy.ops.object.bake(type='AO', margin=6, use_clear=True)
    px = np.empty(size * size * 4, np.float32)
    im.pixels.foreach_get(px)
    return px.reshape(size, size, 4)[::-1, :, 0]  # row 0 at the top


def raster(tri_uv, size):
    """Which triangle covers each texel, and where in it. `tri_uv` in glTF's sense: v runs down."""
    face = np.full((size, size), -1, np.int32)
    bary = np.zeros((size, size, 3), np.float32)
    for i, t in enumerate(tri_uv * size - 0.5):
        lo = np.maximum(np.floor(t.min(0)).astype(int) - 1, 0)
        hi = np.minimum(np.ceil(t.max(0)).astype(int) + 2, size)
        if (hi <= lo).any():
            continue
        x, y = np.meshgrid(np.arange(lo[0], hi[0]), np.arange(lo[1], hi[1]))
        a, b, c = t
        den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if abs(den) < 1e-9:
            continue
        u = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (y - c[1])) / den
        w = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (y - c[1])) / den
        k = np.stack([u, w, 1 - u - w], -1)
        # A little beyond the edges, where no other triangle is.
        inside = k.min(-1) >= -1e-5
        s = (slice(lo[1], hi[1]), slice(lo[0], hi[0]))
        face[s][inside] = i
        bary[s][inside] = k[inside]
    return face, bary


def spread(img, mask):
    """Fills the gaps between the islands with the nearest painted texel."""
    from scipy.ndimage import distance_transform_edt
    idx = distance_transform_edt(~mask, return_distances=False, return_indices=True)
    return img[idx[0], idx[1]]


def unit(a):
    return a / (np.linalg.norm(a, axis=-1, keepdims=True) + 1e-9)


def paint_part(args):
    """Colour and surface direction of texels of one part, read off the sculpt."""
    who, i, p, reach = args
    part = cast.someone(who)[0][i]
    q = p.copy()
    for _ in range(2):
        d = part.field(q)
        q = q - normal(part.field, q) * np.clip(d, -reach, reach)[:, None] * 0.9
    n = normal(part.field, q, 0.012)
    far = length(q - p) > reach * 2.5
    q[far] = p[far]
    return np.clip(part.color(q, n), 0, 1), n, far


def skeleton(bpy, place):
    """The bones (`place` moves the joints of the standing body to this person's), each pointing straight up in the pose with hanging arms: turned to zero, the person stands at ease."""
    from mathutils import Matrix
    arm = bpy.data.armatures.new('bones')
    ob = bpy.data.objects.new('bones', arm)
    bpy.context.scene.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.select_all(action='DESELECT')
    ob.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')

    def bone(name, at, parent=None, tilt=0.0):
        b = arm.edit_bones.new(name)
        b.head = (0, 0, 0)
        b.tail = (0, 0, 0.6)
        b.roll = 0
        # Blender's bone runs along its y; the game's y is Blender's z.
        x, y, z = place(np.array([at], np.float32))[0].tolist()
        turn = Matrix.Rotation(-tilt, 4, 'Y')
        b.matrix = Matrix.Translation((x, -z, y)) @ turn @ Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))
        b.length = 0.6
        if parent:
            b.parent = arm.edit_bones[parent]

    P = person
    bone('hips', (0, 9.6, 0))
    bone('chest', (0, P.CHEST, 0), 'hips')
    bone('head', P.NECK, 'chest')
    for s in (-1, 1):
        i = '01'[s > 0]
        out = P.arm_frame(s)[1]
        for name, y, parent in (('arm', 0, 'chest'), ('elbow', -P.UPPER_ARM, 'arm' + i), ('hand', -P.WRIST, 'elbow' + i)):
            bone(name + i, out(np.array([[0, y, 0]], np.float32))[0].tolist(), parent, s * P.REST)
        a, b, c = P.leg_path(s)
        bone('leg' + i, (a[0], P.HIP[1], 0), 'hips')
        bone('knee' + i, (b[0], P.KNEE, 0), 'leg' + i)
        bone('foot' + i, (c[0], P.ANKLE, 0), 'knee' + i)
    bpy.ops.object.mode_set(mode='OBJECT')
    return ob


def shrink(path, small_people=False):
    """
    Smaller numbers in the .glb: 16 bits for normals and UVs, 8 for weights and looks. For the many small
    people of the levels also 16 bits for the points, in thousandths (figure.ts divides them), and 8 for normals.
    """
    raw = path.read_bytes()
    n = struct.unpack('<I', raw[12:16])[0]
    doc, data = json.loads(raw[20:20 + n]), raw[28 + n:]
    kinds = {'NORMAL': (5122, np.int16, 32767), 'TEXCOORD_0': (5123, np.uint16, 65535), 'WEIGHTS_0': (5121, np.uint8, 255), 'COLOR_0': (5121, np.uint8, 255)}
    if small_people:
        kinds |= {'NORMAL': (5120, np.int8, 127), 'POSITION': (5122, np.int16, 1000)}
    small = {}
    for m in doc['meshes']:
        for p in m['primitives']:
            for k, i in p['attributes'].items():
                if k in kinds:
                    small[i] = kinds[k]
    out, views = b'', []
    width = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}
    for i, a in enumerate(doc['accessors']):
        view = doc['bufferViews'][a['bufferView']]
        start = view.get('byteOffset', 0)
        block, extra = data[start:start + view['byteLength']], {}
        if i in small:
            code, kind, top = small[i]
            w = width[a['type']]
            source = {5126: np.float32, 5123: np.uint16, 5121: np.uint8}[a['componentType']]
            x = np.frombuffer(block, source).reshape(-1, w).astype(np.float64)
            if source is not np.float32:
                x /= np.iinfo(source).max
            if top != 1000:
                x = np.clip(x, -1 if top in (127, 32767) else 0, 1)
            x = np.round(x * top)
            if top == 255 and np.allclose(x.sum(1), 255, atol=4):
                x[np.arange(len(x)), x.argmax(1)] += 255 - x.sum(1)
            x = x.astype(kind)
            if w == 3:
                # Vertex data stays aligned to four bytes.
                x = np.concatenate([x, np.zeros((len(x), 1), kind)], 1)
                extra = {'byteStride': x.dtype.itemsize * 4}
            a.update(componentType=code, normalized=top != 1000)
            if top == 1000:
                a.update(min=x[:, :3].min(0).tolist(), max=x[:, :3].max(0).tolist())
            else:
                a.pop('min', None), a.pop('max', None)
            block = x.tobytes()
        out += b'\0' * (-len(out) % 4)
        views.append({'buffer': 0, 'byteOffset': len(out), 'byteLength': len(block), **extra, **({'target': view['target']} if 'target' in view else {})})
        a['bufferView'] = i
        out += block
    out += b'\0' * (-len(out) % 4)
    doc['bufferViews'], doc['buffers'] = views, [{'byteLength': len(out)}]
    doc['extensionsUsed'] = doc['extensionsRequired'] = ['KHR_mesh_quantization']
    head = json.dumps(doc, separators=(',', ':')).encode()
    head += b' ' * (-len(head) % 4)
    path.write_bytes(struct.pack('<4sII', b'glTF', 2, 28 + len(head) + len(out)) + struct.pack('<I4s', len(head), b'JSON') + head + struct.pack('<I4s', len(out), b'BIN\0') + out)


def pack(path):
    """Gzips a file: the server would send it as it is, twice the size."""
    Path(f'{path}.gz').write_bytes(gzip.compress(path.read_bytes(), 9, mtime=0))
    path.unlink()


def make(who, blend=None):
    import bpy
    from PIL import Image

    parts, place, SIZE = cast.someone(who)
    with ProcessPoolExecutor() as pool:
        fine = list(pool.map(sculpt, [(who, i) for i in range(len(parts))]))
        bpy.ops.wm.read_factory_settings(use_empty=True)
        low, posed, faces, sized, owner, weights, looks = [], [], [], [], [], [], []
        base = 0
        for i, (p, (v, f)) in enumerate(zip(parts, fine)):
            v, f = reduce(bpy, p, v, f)
            w = p.weights(v)
            q = p.place(v) if p.place else v
            # A mirrored arm has its triangles inside out.
            if p.name in ('arm0', 'watch'):
                f = f[:, ::-1]
            print(f'{p.name:10} {len(fine[i][1]):7} -> {len(f):5} triangles')
            low.append(v)
            posed.append(q)
            faces.append(f + base)
            sized.append(q * DENSITY.get(p.name, 1) + V(i * 50, 0, 0))
            owner.append(np.full(len(f), i))
            weights.append(w)
            looks.append(np.tile(V(p.gloss, p.line, 0, 1), (len(v), 1)))
            base += len(v)
        v, q, f, sized, owner, looks = map(np.concatenate, (low, posed, faces, sized, owner, looks))
        ok = seen(q, f)
        print(f'{(~ok).sum()} hidden triangles dropped')
        f, owner = f[ok], owner[ok]
        uv = unwrap(sized, f, SIZE)
        ob = assemble(bpy, q, f, uv)
        shade = bake_shade(bpy, ob, SIZE)

        # Smooth normals as the game will have them.
        me = ob.data
        vn = np.empty(len(q) * 3, np.float32)
        me.vertices.foreach_get('normal', vn)
        vn = vn.reshape(-1, 3)[:, [0, 2, 1]] * V(1, 1, -1)

        size = SIZE * SS
        tuv = np.stack([uv[..., 0], 1 - uv[..., 1]], -1)
        tex, bary = raster(tuv, size)
        mask = tex >= 0
        t, k = tex[mask], bary[mask]
        at = (v[f[t]] * k[..., None]).sum(1)
        jobs, where = [], []
        for i, p in enumerate(parts):
            m = np.flatnonzero(owner[t] == i)
            for chunk in np.array_split(m, max(1, len(m) // 60000)):
                jobs.append((who, i, at[chunk], 0.09))
                where.append((i, chunk))
        color = np.zeros((len(t), 3), np.float32)
        target = np.zeros((len(t), 3), np.float32)
        lost = np.zeros(len(t), bool)
        for (i, m), (c, n, far) in zip(where, pool.map(paint_part, jobs)):
            p = parts[i]
            if p.place:
                e = 0.02
                x = at[m]
                # The same turn that the points get.
                j = np.stack([(p.place(x + e * V(*np.eye(3)[a])) - p.place(x - e * V(*np.eye(3)[a]))) / (2 * e) for a in range(3)], -1)
                n = unit(np.einsum('nij,nj->ni', np.linalg.inv(j).transpose(0, 2, 1), n))
            color[m], target[m], lost[m] = c, n, far

    # The shader builds its frame from the slope of the UVs (perturbNormal2Arb in Three.js); solve in the same frame.
    N = unit((vn[f[t]] * k[..., None]).sum(1))
    e1, e2 = q[f[:, 1]] - q[f[:, 0]], q[f[:, 2]] - q[f[:, 0]]
    d1, d2 = tuv[:, 1] - tuv[:, 0], tuv[:, 2] - tuv[:, 0]
    q1, q0 = np.cross(e2[t], N), np.cross(N, e1[t])
    T = q1 * d1[t][:, :1] + q0 * d2[t][:, :1]
    B = q1 * d1[t][:, 1:] + q0 * d2[t][:, 1:]
    s = 1 / np.sqrt(np.maximum((T * T).sum(-1), (B * B).sum(-1)) + 1e-20)[:, None]
    frame = np.stack([T * s, B * s, N], -1) + np.eye(3) * 1e-6
    lost |= (target * N).sum(-1) < 0.15
    target[lost] = N[lost]
    local = unit(np.linalg.solve(frame, target[..., None])[..., 0])

    def image(a, mode='RGB'):
        full = np.zeros((size, size, 3), np.float32)
        full[mask] = a
        full = spread(full, mask)
        return full.reshape(SIZE, SS, SIZE, SS, 3).mean((1, 3))

    # The grain of the few samples, smoothed out within each island.
    from scipy.ndimage import gaussian_filter
    on = mask.reshape(SIZE, SS, SIZE, SS).mean((1, 3)) > 0.5
    soft = gaussian_filter(shade * on, 1.8) / np.maximum(gaussian_filter(on.astype(np.float32), 1.8), 1e-3)
    shade = spread(np.where(on, soft, 0), on)
    ao = np.clip(shade * 1.12, 0, 1)[..., None] ** 1.2
    dark = V(0.42, 0.33, 0.42)
    col = image(color)
    col = col * (dark + (1 - dark) * ao)
    nor = unit(image(local)) * 0.5 + 0.5
    OUT.mkdir(parents=True, exist_ok=True)
    Image.fromarray((np.clip(col, 0, 1) * 255 + 0.5).astype(np.uint8)).save(OUT / f'{who}.webp', quality=88 if SIZE > 512 else 84, method=6)
    relief = Image.fromarray((np.clip(nor, 0, 1) * 255 + 0.5).astype(np.uint8))
    if SIZE <= 512:
        relief = relief.resize((SIZE // 2, SIZE // 2), Image.BOX)
    relief.save(OUT / f'{who}-normal.webp', quality=88, method=6)

    # Skeleton and weights; gloss and outline of each part travel as a vertex colour.
    bones = skeleton(bpy, place)
    names = [b.name for b in bones.data.bones]
    groups = {n: ob.vertex_groups.new(name=n) for n in names}
    base = 0
    for lv, w in zip(low, weights):
        tot = sum(w.values()) + 1e-9
        for n, a in w.items():
            a = a / tot
            for i in np.flatnonzero(a > 0.01):
                groups[n].add([int(base + i)], float(a[i]), 'REPLACE')
        base += len(lv)
    g = me.color_attributes.new('look', 'FLOAT_COLOR', 'POINT')
    g.data.foreach_set('color', looks.ravel())
    ob.parent = bones
    ob.modifiers.new('bones', 'ARMATURE').object = bones
    me.materials.clear()
    bpy.ops.object.select_all(action='DESELECT')
    ob.select_set(True)
    bones.select_set(True)
    if blend:
        bpy.ops.wm.save_as_mainfile(filepath=str(Path(blend).resolve()))
    bpy.ops.export_scene.gltf(filepath=str(OUT / f'{who}.glb'), use_selection=True, export_yup=True, export_animations=False, export_materials='NONE', export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_def_bones=False, export_skins=True, export_influence_nb=4)
    shrink(OUT / f'{who}.glb', SIZE <= 512)
    pack(OUT / f'{who}.glb')
    print(who, len(f), 'triangles', *(f'{x.name} {x.stat().st_size // 1024} KB' for x in sorted(OUT.glob(who + '[.-]*'))))


if __name__ == '__main__':
    args = [a for a in sys.argv[1:] if a != '--draft']
    blend = None
    if '--save-blend' in args:
        i = args.index('--save-blend')
        blend = args[i + 1]
        del args[i:i + 2]
    for name in args or cast.NAMES:
        make(name, blend)
