"""
Makes the animals and monsters of the game with Blender: public/models/<name>.glb.gz (body, skeleton, skin
weights and what it may wear), one painted texture per coat <name>-<coat>.webp and the relief <name>-normal.webp.

Needs the same Python as make-people.py, whose tools it uses:

  venv/bin/python scripts/make-creatures.py [bodzilla gull ...] [--draft]

The sculpts are in scripts/blender/creatures/: each creature is a list of parts with their colours, a
skeleton and the coats it comes in. Parts of a group become a mesh of their own, which the game
shows, hides or lights by itself.
"""
import importlib.util
import sys
import time
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent / 'blender'))
import numpy as np

from creatures import WHERE, creature
from creatures.common import V, surface
from sdf import length, normal

_spec = importlib.util.spec_from_file_location('make_people', Path(__file__).parent / 'make-people.py')
tools = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(tools)

DRAFT = '--draft' in sys.argv  # quicker and coarser, to try things out
SS = 1 if DRAFT else 2  # painted at twice the size, then reduced
OUT = Path(__file__).parent.parent / 'public' / 'models'
QUALITY = 84


def sculpt(args):
    name, i = args
    p = creature(name).parts[i]
    return surface(p.field, p.lo, p.hi, p.cell * (1.6 if DRAFT else 1))


def paint(args):
    """Surface direction and the colour in every coat of texels of one part, read off the sculpt."""
    name, i, p = args
    c = creature(name)
    part = c.parts[i]
    reach = 0.13 * c.size
    q = p.copy()
    for _ in range(3):
        d = part.field(q)
        q = q - normal(part.field, q, 0.01 * c.size) * np.clip(d, -reach, reach)[:, None] * 0.9
    fine = part.field if part.relief is None else lambda x: part.field(x) - part.relief(x)
    n = normal(fine, q, 0.013 * c.size)
    far = length(q - p) > reach * 2
    q[far] = p[far]
    return n, far, [np.clip(part.color(q, n, coat), 0, 1).astype(np.float32) for coat in c.coats]


def bake(bpy, objects, groups, size, unit_):
    """Soft contact shade of each mesh as an image of 0 .. 1. What a creature wears leaves no shade on
    it, as it may not be there, but gets shade from it."""
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = 8 if DRAFT else 64
    sc.world = bpy.data.worlds.new('w')
    sc.world.light_settings.distance = 1.7 * unit_
    mat = bpy.data.materials.new('creature')
    mat.use_nodes = True
    node = mat.node_tree.nodes.new('ShaderNodeTexImage')
    mat.node_tree.nodes.active = node
    for ob in objects:
        ob.data.materials.append(mat)
    out = {}
    for g, ob in zip(groups, objects):
        im = bpy.data.images.new(f'shade {g}', size, size, float_buffer=True)
        im.colorspace_settings.name = 'Non-Color'
        node.image = im
        for h, other in zip(groups, objects):
            other.hide_render = h not in ('', 'plates', g)
        bpy.ops.object.select_all(action='DESELECT')
        ob.select_set(True)
        bpy.context.view_layer.objects.active = ob
        bpy.ops.object.bake(type='AO', margin=2, use_clear=True)
        px = np.empty(size * size * 4, np.float32)
        im.pixels.foreach_get(px)
        out[g] = px.reshape(size, size, 4)[::-1, :, 0]
    return out


def skeleton(bpy, bones, unit_):
    """The bones, all straight up in the resting pose: a bone's axes are those of the game."""
    from mathutils import Matrix
    arm = bpy.data.armatures.new('bones')
    ob = bpy.data.objects.new('bones', arm)
    bpy.context.scene.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.select_all(action='DESELECT')
    ob.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    for name, ((x, y, z), parent) in bones.items():
        b = arm.edit_bones.new(name)
        b.head, b.tail, b.roll = (0, 0, 0), (0, 0, unit_), 0
        # Blender's bone runs along its y; the game's y is Blender's z.
        b.matrix = Matrix.Translation((x, -z, y)) @ Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))
        b.length = unit_
        if parent:
            b.parent = arm.edit_bones[parent]
    bpy.ops.object.mode_set(mode='OBJECT')
    return ob


def make(name):
    import bpy
    from PIL import Image

    start = time.time()
    c = creature(name)
    parts, size, S = c.parts, c.texture, c.size
    names = list(dict.fromkeys(p.group for p in parts))
    group = np.array([names.index(p.group) for p in parts])
    with ProcessPoolExecutor(4) as pool:
        fine = list(pool.map(sculpt, [(name, i) for i in range(len(parts))]))
        bpy.ops.wm.read_factory_settings(use_empty=True)
        low, faces, sized, owner, weights = [], [], [], [], []
        base = 0
        for i, (p, (v, f)) in enumerate(zip(parts, fine)):
            there, back = p.held or (lambda x: x, lambda x: x)
            v, f = tools.reduce(bpy, p, there(v), f)
            v = back(v)
            w = p.weights if callable(p.weights) else (lambda x, b=p.weights: {b: np.ones(len(x))})
            print(f'{p.name:14} {len(fine[i][1]):7} -> {len(f):5} triangles')
            low.append(v)
            faces.append(f + base)
            sized.append(v / S * p.density + V(i * 60, 0, 0))
            owner.append(np.full(len(f), i))
            weights.append(w(v))
            base += len(v)
        v, f, sized, owner = map(np.concatenate, (low, faces, sized, owner))
        # Hidden faces: on the creature by itself, and on each thing it wears with the creature under it.
        ok = np.array([parts[i].loose for i in owner])
        for g in range(len(names)):
            m = np.flatnonzero((group[owner] == g) | (group[owner] == (names.index('') if '' in names else g)))
            mine = group[owner[m]] == g
            ok[m[mine]] |= tools.seen(v / S, f[m])[mine]
        print(f'{(~ok).sum()} hidden triangles dropped')
        f, owner = f[ok], owner[ok]
        uv = tools.unwrap(sized, f, size) if size else np.zeros((len(f), 3, 2), np.float32)

        objects = []
        for g in range(len(names)):
            m = group[owner] == g
            used = np.unique(f[m])
            back = np.zeros(len(v), int)
            back[used] = np.arange(len(used))
            ob = tools.assemble(bpy, v[used], back[f[m]], uv[m])
            ob.name = ob.data.name = names[g] or 'creature'
            objects.append((ob, used, m))

        vn = np.zeros((len(v), 3), np.float32)
        for ob, used, _ in objects:
            a = np.empty(len(used) * 3, np.float32)
            ob.data.vertices.foreach_get('normal', a)
            vn[used] = a.reshape(-1, 3)[:, [0, 2, 1]] * V(1, 1, -1)

        if size:
            big = size * SS
            tuv = np.stack([uv[..., 0], 1 - uv[..., 1]], -1)
            tex, bary = tools.raster(tuv, big)
            mask = tex >= 0
            t, k = tex[mask], bary[mask]
            at = (v[f[t]] * k[..., None]).sum(1)
            jobs, where = [], []
            for i in range(len(parts)):
                m = np.flatnonzero(owner[t] == i)
                for chunk in np.array_split(m, max(1, len(m) // 40000)) if len(m) else []:
                    jobs.append((name, i, at[chunk]))
                    where.append(chunk)
            color = np.zeros((len(c.coats), len(t), 3), np.float32)
            target = np.zeros((len(t), 3), np.float32)
            lost = np.zeros(len(t), bool)
            for m, (n, far, cols) in zip(where, pool.map(paint, jobs)):
                target[m], lost[m] = n, far
                for j, col in enumerate(cols):
                    color[j, m] = col

    OUT.mkdir(parents=True, exist_ok=True)
    for old in OUT.glob(f'{name}[.-]*'):
        old.unlink()
    if size:
        shades = bake(bpy, [o for o, _, _ in objects], names, size, S)
        # The shader builds its frame from the slope of the UVs (perturbNormal2Arb in Three.js); solve in the same frame.
        unit = tools.unit
        N = unit((vn[f[t]] * k[..., None]).sum(1))
        e1, e2 = v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]
        d1, d2 = tuv[:, 1] - tuv[:, 0], tuv[:, 2] - tuv[:, 0]
        q1, q0 = np.cross(e2[t], N), np.cross(N, e1[t])
        T = q1 * d1[t][:, :1] + q0 * d2[t][:, :1]
        B = q1 * d1[t][:, 1:] + q0 * d2[t][:, 1:]
        s = 1 / np.sqrt(np.maximum((T * T).sum(-1), (B * B).sum(-1)) + 1e-20)[:, None]
        axes = np.stack([T * s, B * s, N], -1) + np.eye(3) * 1e-6
        lost |= (target * N).sum(-1) < 0.15
        target[lost] = N[lost]
        local = unit(np.linalg.solve(axes, target[..., None])[..., 0])

        # Which mesh each texel belongs to, for its own shade.
        kind = np.full(mask.shape, -1)
        kind[mask] = group[owner[t]]
        small = kind[::SS, ::SS] if SS == 1 else np.max([kind[a::SS, b::SS] for a in range(SS) for b in range(SS)], 0)
        shade = np.zeros((size, size), np.float32)
        for g, n in enumerate(names):
            shade[small == g] = shades[n][small == g]
        from scipy.ndimage import gaussian_filter
        on = mask.reshape(size, SS, size, SS).mean((1, 3)) > 0.5
        soft = gaussian_filter(shade * on, 1.8) / np.maximum(gaussian_filter(on.astype(np.float32), 1.8), 1e-3)
        shade = tools.spread(np.where(on, soft, 0), on)
        ao = np.clip(shade * 1.12, 0, 1)[..., None] ** 1.2
        dark = V(0.42, 0.34, 0.44)

        def save(a, file, tint=1.0):
            full = np.zeros((big, big, 3), np.float32)
            full[mask] = a
            full = tools.spread(full, mask).reshape(size, SS, size, SS, 3).mean((1, 3))
            full = full * tint if file[-6:] != 'normal' else unit(full) * 0.5 + 0.5
            Image.fromarray((np.clip(full, 0, 1) * 255 + 0.5).astype(np.uint8)).save(OUT / f'{file}.webp', quality=QUALITY, method=6)

        for coat, col in zip(c.coats, color):
            save(col, f'{name}-{coat}', dark + (1 - dark) * ao)
        if c.relief:
            save(local, f'{name}-normal')

    # Skeleton and weights. Gloss, outline (in pixels) and glow of each part travel as a vertex colour;
    # a creature without a texture carries its colours there.
    bones = skeleton(bpy, c.bones, S)
    looks = np.concatenate([np.tile(V(p.gloss, p.line, p.glow, 1), (len(a), 1)) if size else np.concatenate([np.clip(p.color(a, vn[b:b + len(a)], c.coats[0]), 0, 1), np.ones((len(a), 1))], 1)
                            for p, a, b in zip(parts, low, np.cumsum([0, *map(len, low)]))]).astype(np.float32)
    every = {n: np.zeros(len(v), np.float32) for n in c.bones}
    base = 0
    for a, w in zip(low, weights):
        total = sum(np.asarray(x, np.float32) for x in w.values()) + 1e-9
        for n, x in w.items():
            every[n][base:base + len(a)] = np.asarray(x, np.float32) / total
        base += len(a)
    for ob, used, _ in objects:
        for n, w in every.items():
            vg = ob.vertex_groups.new(name=n)
            for i in np.flatnonzero(w[used] > 0.01):
                vg.add([int(i)], float(w[used[i]]), 'REPLACE')
        g = ob.data.color_attributes.new('look', 'FLOAT_COLOR', 'POINT')
        g.data.foreach_set('color', looks[used].ravel())
        ob.parent = bones
        ob.modifiers.new('bones', 'ARMATURE').object = bones
        ob.data.materials.clear()
        ob.hide_render = False
        ob.select_set(True)
    bones.select_set(True)
    bpy.ops.export_scene.gltf(filepath=str(OUT / f'{name}.glb'), use_selection=True, export_yup=True, export_animations=False, export_materials='NONE', export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_def_bones=False, export_skins=True, export_influence_nb=4, export_texcoords=bool(size))
    tools.shrink(OUT / f'{name}.glb')
    tools.pack(OUT / f'{name}.glb')
    for (ob, _, m), n in zip(objects, names):
        print(f'  {n or name}: {m.sum()} triangles')
    print(name, len(f), 'triangles', f'{time.time() - start:.0f} s', *(f'{x.name} {x.stat().st_size // 1024} KB' for x in sorted(OUT.glob(f'{name}[.-]*'))))


if __name__ == '__main__':
    for who in [a for a in sys.argv[1:] if a != '--draft'] or WHERE:
        make(who)
