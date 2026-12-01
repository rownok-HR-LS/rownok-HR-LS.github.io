# Renders the corridor gates as sprites (flat images the site draws on three quads), instead of live 3D
# beams: a glass frame with a lit channel down each beam, rendered in Cycles with real refraction, on a
# transparent background. Four images: regular frame / year gate, light / dark theme.
#
#   blender -b --factory-startup --python scripts/blender/render_gates.py -- <out-dir>
#
# Image extents (the site maps its quads to these, keep in sync with film.js):
#   frame: w 9,    h 6,   t 0.55  -> covers x [-(w+t)/2 - M, (w+t)/2 + M], y [-M, h + t + M]
#   gate:  w 10.5, h 7.6, t 0.8   (the later gates are the same image, scaled)
#   M (margin for glow and bevel) = 0.15
import sys, os, math
import bpy, bmesh
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:]
OUTDIR = os.path.abspath(argv[0])
os.makedirs(OUTDIR, exist_ok=True)

# reuse the kit's modelling helpers (rbox, recess, glow, merge)
src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "build_kit.py"), encoding="utf-8").read()
helpers = src[src.index("# ---------------------------------------------------------------- helpers"):src.index("# ---------------------------------------------------------------- the pieces")]
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
exec(helpers)

M = 0.15
PX = 1024

def hexrgb(h, a=1.0):
    h = h.lstrip("#")
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c] + [a]

def build_frame(w, h, t):
    bm = bmesh.new()
    floors = []
    bev = t * 0.22
    for sx in (-1, 1):   # posts stop under the lintel, so no faces overlap inside the glass
        f = rbox(bm, t, t, h, bev, 5, at=(sx * w / 2, 0, h / 2))
        recess(bm, f, [(0, -1, 0)], t * 0.26, t * 0.12, floors)
    f = rbox(bm, w + t, t, t, bev, 5, at=(0, 0, h + t / 2))
    recess(bm, f, [(0, -1, 0)], t * 0.26, t * 0.12, floors)
    bm.faces.index_update()
    lit = {x.index for x in floors if x.is_valid}
    for x in bm.faces:
        x.material_index = 1 if x.index in lit else 0
        x.smooth = True
    me = bpy.data.meshes.new("frame")
    bm.to_mesh(me)
    bm.free()
    me.set_sharp_from_angle(angle=math.radians(38))
    ob = bpy.data.objects.new("frame", me)
    scene.collection.objects.link(ob)
    return ob

def glass(name, base, trans, rough):
    m = bpy.data.materials.new(name)
    try:
        m.use_nodes = True
    except Exception:
        pass
    b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value = hexrgb(base)
    b.inputs["Roughness"].default_value = rough
    b.inputs["IOR"].default_value = 1.45
    b.inputs["Transmission Weight"].default_value = trans
    b.inputs["Coat Weight"].default_value = 0.8
    b.inputs["Coat Roughness"].default_value = 0.06
    return m

def light_mat(name, col, strength):
    m = bpy.data.materials.new(name)
    try:
        m.use_nodes = True
    except Exception:
        pass
    b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value = hexrgb(col)
    b.inputs["Emission Color"].default_value = hexrgb(col)
    b.inputs["Emission Strength"].default_value = strength
    return m

VARIANTS = {
    # name: (w, h, t, theme, glass colour, transmission, roughness, channel light, light strength)
    "frame-light": (9.0, 6.0, 0.55, "light", "#bea8f8", 0.55, 0.16, "#8a5cff", 5.0),
    "frame-dark":  (9.0, 6.0, 0.55, "dark",  "#6a55c4", 0.62, 0.2,  "#b896ff", 7.0),
    "gate-light":  (10.5, 7.6, 0.8, "light", "#9d7cf6", 0.7,  0.16, "#c4a8ff", 6.0),
    "gate-dark":   (10.5, 7.6, 0.8, "dark",  "#7a58ea", 0.6,  0.18, "#d2bcff", 8.0),
}

scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"
scene.cycles.samples = 96
scene.cycles.use_denoising = True
scene.render.film_transparent = True
scene.cycles.film_transparent_glass = True
scene.view_settings.view_transform = "Standard"
world = bpy.data.worlds.new("w")
scene.world = world

for name, (w, h, t, theme, base, trans, rough, chan, strength) in VARIANTS.items():
    for o in list(scene.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    ob = build_frame(w, h, t)
    ob.data.materials.append(glass("g-" + name, base, trans, rough))
    ob.data.materials.append(light_mat("l-" + name, chan, strength))

    # studio: big soft key from the top front, a fill from the side, a cool rim from behind
    def area(loc, rot, size, power, col):
        L = bpy.data.lights.new("a", "AREA"); L.size = size; L.energy = power; L.color = hexrgb(col)[:3]
        o = bpy.data.objects.new("a", L); o.location = loc; o.rotation_euler = rot
        scene.collection.objects.link(o)
    area((-4, -10, h + 6), (math.radians(55), 0, math.radians(-20)), 12, 2600, "#ffffff")
    area((10, -6, h * 0.5), (math.radians(80), 0, math.radians(60)), 8, 900, "#e6dcff")
    area((0, 8, h + 2), (math.radians(-60), 0, 0), 10, 1400, "#c9b6ff")
    bg = world.node_tree.nodes.get("Background")
    bg.inputs[0].default_value = hexrgb("#f1ebff" if theme == "light" else "#221a45")
    bg.inputs[1].default_value = 0.8 if theme == "light" else 0.5

    W, H = w + t + 2 * M, h + t + 2 * M
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    scene.collection.objects.link(cam)
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = max(W, H)
    cam.location = (0, -40, -M + H / 2)
    cam.rotation_euler = (math.radians(90), 0, 0)
    cam.data.clip_end = 100
    scene.camera = cam
    scene.render.resolution_x = PX if W >= H else round(PX * W / H)
    scene.render.resolution_y = round(PX * H / W) if W >= H else PX
    scene.render.image_settings.file_format = "WEBP"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.image_settings.quality = 82
    scene.render.filepath = os.path.join(OUTDIR, name + ".webp")
    bpy.ops.render.render(write_still=True)
    print("rendered", name, scene.render.resolution_x, scene.render.resolution_y)
