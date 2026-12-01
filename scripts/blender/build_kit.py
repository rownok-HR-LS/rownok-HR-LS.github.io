# Builds the portfolio's 3D kit in Blender: crafted versions of every piece the site draws
# (bevelled panel blocks, stepped slabs, tower floors, floor tiles, coins, request cards,
# figures, the launch pad and the MEPPS network node), bakes two maps per piece and exports one
# GLB the site loads (models/kit.glb):
#   - ambient occlusion (soft shadow in grooves and corners) -> the material's base-colour texture
#   - a glow mask (convex edges + marked "lit" faces such as tower windows) -> the emissive texture,
#     which the site turns into violet edge light on frosted glass
#
# Run headless:
#   "C:\Program Files\Blender Foundation\Blender 5.2\blender.exe" -b --factory-startup --python scripts/blender/build_kit.py -- <out.glb> <bake-dir>
#
# Units match the old procedural shapes exactly (Blender Z = height; glTF export turns it into Y-up),
# so the site swaps geometry without changing any layout code.
import sys, math, os
import bpy, bmesh
from mathutils import Matrix, Vector

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = os.path.abspath(argv[0] if argv else "models/kit.glb")
BAKE_DIR = os.path.abspath(argv[1] if len(argv) > 1 else os.path.join(os.path.dirname(OUT), "_bake"))
os.makedirs(os.path.dirname(OUT), exist_ok=True)
os.makedirs(BAKE_DIR, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

# ---------------------------------------------------------------- helpers
def rbox(bm, w, d, h, bev, seg, at=(0, 0, 0)):
    """Rounded box w (x) × d (y) × h (z), centred at `at`, added to bm. Returns its faces."""
    tmp = bmesh.new()
    bmesh.ops.create_cube(tmp, size=1.0)
    for v in tmp.verts:
        v.co = Vector((v.co.x * w + at[0], v.co.y * d + at[1], v.co.z * h + at[2]))
    bmesh.ops.bevel(tmp, geom=list(tmp.verts) + list(tmp.edges), offset=bev, offset_type="OFFSET",
                    segments=seg, profile=0.5, affect="EDGES", clamp_overlap=True)
    return merge(bm, tmp)

def merge(bm, tmp):
    me = bpy.data.meshes.new("_tmp")
    tmp.to_mesh(me)
    tmp.free()
    before = set(bm.faces)
    bm.from_mesh(me)
    bpy.data.meshes.remove(me)
    bm.faces.ensure_lookup_table()
    return [f for f in bm.faces if f not in before]

def main_face(faces, axis):
    """The biggest flat face whose normal points along axis."""
    ax = Vector(axis)
    cands = [f for f in faces if f.is_valid and f.normal.dot(ax) > 0.999]
    return max(cands, key=lambda f: f.calc_area()) if cands else None

def glow(bm, faces):
    """Mark faces as lit (always glowing, e.g. windows and indicator dots)."""
    # adding a layer re-allocates face data, so hold faces by index across it
    bm.faces.index_update()
    idx = [f.index for f in faces if f.is_valid]
    lay = bm.faces.layers.float.get("glow") or bm.faces.layers.float.new("glow")
    bm.faces.ensure_lookup_table()
    for i in idx:
        bm.faces[i][lay] = 1.0

def recess(bm, faces, axes, inset, depth, floors=None):
    for a in axes:
        bm.normal_update()
        f = main_face(faces, a)
        if f is None:
            continue
        # 1) a flat rim, 2) a near-vertical wall down into the panel, 3) a tiny chamfer on the panel floor
        r1 = bmesh.ops.inset_individual(bm, faces=[f], thickness=inset, depth=0, use_even_offset=True)
        r2 = bmesh.ops.inset_individual(bm, faces=[f], thickness=depth * 0.12, depth=-depth, use_even_offset=True)
        r3 = bmesh.ops.inset_individual(bm, faces=[f], thickness=depth * 0.25, depth=depth * 0.08, use_even_offset=True)
        faces = [x for x in faces if x.is_valid] + [x for r in (r1, r2, r3) for x in r.get("faces", [])] + [f]
        if floors is not None:
            floors.append(f)
    return faces

def lathe(bm, profile, steps=64, at=(0, 0, 0)):
    """Spin an (r, z) profile around Z."""
    tmp = bmesh.new()
    vs = [tmp.verts.new((r + 0.0, 0.0, z)) for r, z in profile]
    es = [tmp.edges.new((vs[i], vs[i + 1])) for i in range(len(vs) - 1)]
    bmesh.ops.spin(tmp, geom=vs + es, cent=(0, 0, 0), axis=(0, 0, 1), dvec=(0, 0, 0),
                   angle=math.tau, steps=steps, use_merge=True)
    bmesh.ops.remove_doubles(tmp, verts=tmp.verts, dist=1e-5)
    bmesh.ops.translate(tmp, verts=tmp.verts, vec=at)
    return merge(bm, tmp)

def finish(name, bm, sharp_deg=38):
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:
        f.smooth = True
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.set_sharp_from_angle(angle=math.radians(sharp_deg))
    ob = bpy.data.objects.new(name, me)
    scene.collection.objects.link(ob)
    return ob

# ---------------------------------------------------------------- the pieces (sizes = the site's old shapes)
pieces = []  # (object, bake resolution, AO distance, edge-glow width)

# block 1×1×1: rounded edges, a recessed panel on every face (ring blocks, client accounts)
bm = bmesh.new()
f = rbox(bm, 1, 1, 1, 0.07, 5)
recess(bm, f, [(1,0,0),(-1,0,0),(0,1,0),(0,-1,0),(0,0,1),(0,0,-1)], 0.13, 0.032)
pieces.append((finish("block", bm), 512, 0.35, 0.05))

# beam 1×1×1, long axis = height: an extruded profile (only the four long edges rounded, a channel down
# each side), so the site can stretch it into posts and lintels of any length without distorting the rounding
bm = bmesh.new()
bmesh.ops.create_cube(bm, size=1.0)
long_edges = [e for e in bm.edges if abs((e.verts[1].co - e.verts[0].co).normalized().z) > 0.99]
bmesh.ops.bevel(bm, geom=long_edges, offset=0.12, offset_type="OFFSET", segments=5, profile=0.5,
                affect="EDGES", clamp_overlap=True)
recess(bm, list(bm.faces), [(1,0,0),(-1,0,0),(0,1,0),(0,-1,0)], 0.2, 0.07)
pieces.append((finish("beam", bm), 512, 0.3, 0.07))

# slab 3.2×2.2×0.42: a base tier and a stepped top tier with a recessed top panel (the five-layer stacks, HR desk)
bm = bmesh.new()
rbox(bm, 3.2, 2.2, 0.24, 0.07, 5, at=(0, 0, -0.09))
f = rbox(bm, 3.06, 2.06, 0.2, 0.06, 5, at=(0, 0, 0.11))
recess(bm, f, [(0, 0, 1)], 0.2, 0.03)
# a small three-dot indicator on the front edge of the base tier (front = -Y in Blender = +Z on the site)
for i in (-1, 0, 1):
    tmp = bmesh.new()
    bmesh.ops.create_uvsphere(tmp, u_segments=12, v_segments=8, radius=0.045)
    bmesh.ops.scale(tmp, vec=(1, 0.45, 1), verts=tmp.verts)
    bmesh.ops.translate(tmp, verts=tmp.verts, vec=(1.15 + i * 0.13, -1.1, -0.09))
    glow(bm, merge(bm, tmp))
pieces.append((finish("slab", bm), 1024, 0.45, 0.05))

# tower floor 2.6×2.6×0.5: a recessed window band on all four sides, shallow top panel
bm = bmesh.new()
f = rbox(bm, 2.6, 2.6, 0.5, 0.06, 5)
win = []
recess(bm, f, [(1,0,0),(-1,0,0),(0,1,0),(0,-1,0)], 0.09, 0.07, win)
glow(bm, win)   # the window bands light up
f = [x for x in bm.faces]
recess(bm, f, [(0, 0, 1)], 0.22, 0.02)
pieces.append((finish("tslab", bm), 1024, 0.4, 0.05))

# corridor floor tile 3.4×2.2×0.18: soft edges, recessed top
bm = bmesh.new()
f = rbox(bm, 3.4, 2.2, 0.18, 0.045, 4)
recess(bm, f, [(0, 0, 1)], 0.16, 0.02)
pieces.append((finish("tile", bm), 512, 0.3, 0.04))

# coin r0.2 × 0.09: raised rim, recessed face both sides (MEPPS points, packets, launch trail)
coin = [(0, 0.03), (0.13, 0.03), (0.145, 0.045), (0.185, 0.045), (0.2, 0.03), (0.203, 0.0),
        (0.2, -0.03), (0.185, -0.045), (0.145, -0.045), (0.13, -0.03), (0, -0.03)]
bm = bmesh.new()
lathe(bm, coin, steps=48)
pieces.append((finish("coin", bm, 30), 256, 0.06, 0.02))

# request card 1.1×0.75×0.07: paper card with three raised text lines
bm = bmesh.new()
rbox(bm, 1.1, 0.75, 0.07, 0.025, 3)
for i, w in enumerate((0.7, 0.55, 0.4)):
    glow(bm, rbox(bm, w, 0.07, 0.016, 0.006, 2, at=(-0.18 + w / 2 - 0.0, 0.2 - i * 0.16, 0.039)))
pieces.append((finish("card", bm), 512, 0.08, 0.015))

# figure: a lathed body with shoulders, a neck and a head; 1.62 tall like the old capsule, centred
body = [(0, -0.81), (0.33, -0.81), (0.38, -0.78), (0.41, -0.68), (0.42, -0.45), (0.41, -0.15),
        (0.38, 0.02), (0.31, 0.12), (0.2, 0.18), (0.1, 0.2), (0.1, 0.27), (0, 0.27)]
bm = bmesh.new()
lathe(bm, body, steps=48)
tmp = bmesh.new()
bmesh.ops.create_uvsphere(tmp, u_segments=40, v_segments=24, radius=0.26)
bmesh.ops.translate(tmp, verts=tmp.verts, vec=(0, 0, 0.55))
merge(bm, tmp)
pieces.append((finish("person", bm, 50), 512, 0.35, 0.05))

# launch pad r3.6 × 0.24: tiered, with an inner groove ring
pad = [(0, 0.12), (2.6, 0.12), (2.64, 0.1), (2.7, 0.1), (2.74, 0.12), (3.25, 0.12), (3.34, 0.09),
       (3.42, 0.02), (3.52, 0.0), (3.58, -0.04), (3.6, -0.12), (0, -0.12)]
bm = bmesh.new()
pf = lathe(bm, pad, steps=128)
bm.normal_update()
glow(bm, [x for x in pf if 0.095 < x.calc_center_median().z < 0.115 and 2.6 < x.calc_center_median().xy.length < 2.75])  # the groove ring lights up
pieces.append((finish("pad", bm, 30), 1024, 0.5, 0.05))

# MEPPS network node 2.7×0.95×0.95: rounded bar with recessed front/back panels and a socket at each end
bm = bmesh.new()
f = rbox(bm, 2.7, 0.95, 0.95, 0.2, 6)
recess(bm, f, [(0, -1, 0), (0, 1, 0)], 0.13, 0.03)
for sx in (-1, 1):
    tmp = bmesh.new()
    bmesh.ops.create_cone(tmp, cap_ends=True, cap_tris=False, segments=24, radius1=0.17, radius2=0.14, depth=0.12,
                          matrix=Matrix.Translation((sx * 1.37, 0, 0)) @ Matrix.Rotation(math.radians(90 * sx), 4, "Y"))
    glow(bm, merge(bm, tmp))   # sockets light up
pieces.append((finish("node", bm), 1024, 0.4, 0.07))

# ---------------------------------------------------------------- UVs + AO bake
scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"
scene.cycles.samples = 256
scene.render.bake.margin = 6
world = bpy.data.worlds.new("w")
scene.world = world

for k, (ob, res, dist, edge) in enumerate(pieces):
    ob.location = (k * 12.0, 0, 0)  # far apart: each piece only shadows itself

def new_mat(name):
    mat = bpy.data.materials.new(name)
    try:
        mat.use_nodes = True
    except Exception:
        pass
    return mat

def bake_into(ob, mat, img, kind):
    nt = mat.node_tree
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = img
    for n in nt.nodes:
        n.select = False
    tex.select = True
    nt.nodes.active = tex
    ob.data.materials.clear()
    ob.data.materials.append(mat)
    bpy.ops.object.bake(type=kind, margin=8, use_clear=True)
    nt.nodes.remove(tex)

def save(img, name):
    img.filepath_raw = os.path.join(BAKE_DIR, name + ".png")
    img.file_format = "PNG"
    img.save()

for ob, res, dist, edge in pieces:
    for o in scene.objects:
        o.select_set(False)
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.02)
    bpy.ops.object.mode_set(mode="OBJECT")

    # 1 - ambient occlusion
    ao = bpy.data.images.new("ao-" + ob.name, res, res)
    world.light_settings.distance = dist
    bake_into(ob, new_mat("bake-ao"), ao, "AO")
    save(ao, "ao-" + ob.name)

    # 2 - glow mask: convex edges (1 - "inside" occlusion), sharpened, plus faces marked lit
    gm = bpy.data.images.new("glow-" + ob.name, res, res)
    m = new_mat("bake-glow")
    nt = m.node_tree
    for n in list(nt.nodes):
        if n.type != "OUTPUT_MATERIAL":
            nt.nodes.remove(n)
    out = next(n for n in nt.nodes if n.type == "OUTPUT_MATERIAL")
    aon = nt.nodes.new("ShaderNodeAmbientOcclusion")
    aon.inside = True
    aon.only_local = True
    aon.samples = 24
    aon.inputs["Distance"].default_value = edge
    inv = nt.nodes.new("ShaderNodeMath"); inv.operation = "SUBTRACT"; inv.inputs[0].default_value = 1.0
    nt.links.new(aon.outputs["AO"], inv.inputs[1])
    rng = nt.nodes.new("ShaderNodeMapRange")
    rng.inputs["From Min"].default_value = 0.12
    rng.inputs["From Max"].default_value = 0.55
    rng.clamp = True
    nt.links.new(inv.outputs[0], rng.inputs["Value"])
    att = nt.nodes.new("ShaderNodeAttribute"); att.attribute_name = "glow"
    mx = nt.nodes.new("ShaderNodeMath"); mx.operation = "MAXIMUM"
    nt.links.new(rng.outputs["Result"], mx.inputs[0])
    nt.links.new(att.outputs["Fac"], mx.inputs[1])
    em = nt.nodes.new("ShaderNodeEmission")
    nt.links.new(mx.outputs[0], em.inputs["Color"])
    nt.links.new(em.outputs[0], out.inputs["Surface"])
    bake_into(ob, m, gm, "EMIT")
    save(gm, "glow-" + ob.name)

    # export material: base colour <- occlusion, emission <- glow mask
    mat = new_mat("m-" + ob.name)
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    t1 = nt.nodes.new("ShaderNodeTexImage"); t1.image = ao
    t2 = nt.nodes.new("ShaderNodeTexImage"); t2.image = gm
    nt.links.new(t1.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(t2.outputs["Color"], bsdf.inputs["Emission Color"])
    bsdf.inputs["Emission Strength"].default_value = 1.0
    ob.data.materials.clear()
    ob.data.materials.append(mat)
    print("baked", ob.name, res)

# ---------------------------------------------------------------- export
for o in scene.objects:
    o.select_set(o in [p[0] for p in pieces])
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", use_selection=True, export_apply=True,
                          export_yup=True, export_texcoords=True, export_normals=True,
                          export_image_format="WEBP", export_image_quality=80, export_materials="EXPORT")
print("wrote", OUT, os.path.getsize(OUT))
