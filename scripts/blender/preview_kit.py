# Renders a close-up lineup of models/kit.glb in brand colours, for checking the pieces.
#   blender -b --factory-startup --python scripts/blender/preview_kit.py -- <kit.glb> <out.png>
import sys, math, os
import bpy
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:]
GLB, OUT = os.path.abspath(argv[0]), os.path.abspath(argv[1])
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
bpy.ops.import_scene.gltf(filepath=GLB)

COL = {"block": "#5b2bc4", "slab": "#4914af", "tslab": "#3f149a", "tile": "#d9c8ff", "coin": "#0fa8a5",
       "card": "#e4d8ff", "person": "#4914af", "pad": "#f3edff", "node": "#5b2bc4", "beam": "#e4d8ff"}
POS = {"pad": (0, 1.5, 0.12), "slab": (-4.2, -0.6, 0.21), "tslab": (4.2, -0.6, 0.25), "node": (0, -2.6, 0.48),
       "block": (-2.2, -3.6, 0.5), "person": (1.6, -3.8, 0.81), "coin": (2.6, -4.6, 0.045), "card": (-0.6, -4.4, 0.035),
       "tile": (-4.6, -3.6, 0.09), "beam": (4.6, -3.4, 0.5)}

def hexrgb(h):
    h = h.lstrip("#")
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c] + [1]

for ob in list(scene.objects):
    if ob.type != "MESH" or ob.name not in COL:
        continue
    ob.location = POS[ob.name]
    mat = ob.data.materials[0]
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    tex = next(n for n in nt.nodes if n.type == "TEX_IMAGE")
    mix = nt.nodes.new("ShaderNodeMix"); mix.data_type = "RGBA"; mix.blend_type = "MULTIPLY"
    mix.inputs[0].default_value = 1.0
    mix.inputs[7].default_value = hexrgb(COL[ob.name])
    for l in list(bsdf.inputs["Base Color"].links): nt.links.remove(l)
    nt.links.new(tex.outputs["Color"], mix.inputs[6]); nt.links.new(mix.outputs[2], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.4
    try: bsdf.inputs["Coat Weight"].default_value = 0.5
    except Exception: pass

bpy.ops.mesh.primitive_plane_add(size=60)
floor = bpy.context.object
fm = bpy.data.materials.new("floor"); floor.data.materials.append(fm)
fb = next(n for n in fm.node_tree.nodes if n.type == "BSDF_PRINCIPLED"); fb.inputs["Base Color"].default_value = hexrgb("#fbfafe")

cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); scene.collection.objects.link(cam)
cam.location = (0, -15.5, 9.5); cam.data.lens = 42
d = Vector((0, -1.6, 0.3)) - cam.location; cam.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
scene.camera = cam
sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN")); scene.collection.objects.link(sun)
sun.data.energy = 3.2; sun.data.angle = math.radians(8); sun.rotation_euler = (math.radians(45), math.radians(-20), math.radians(-30))
w = bpy.data.worlds.new("w"); scene.world = w
bg = w.node_tree.nodes.get("Background"); bg.inputs[0].default_value = hexrgb("#efe7ff"); bg.inputs[1].default_value = 0.9
scene.render.engine = "CYCLES"; scene.cycles.samples = 64; scene.cycles.use_denoising = True
scene.render.resolution_x, scene.render.resolution_y = 1600, 900
scene.view_settings.view_transform = "AgX"
scene.render.filepath = OUT
bpy.ops.render.render(write_still=True)
print("rendered", OUT)
