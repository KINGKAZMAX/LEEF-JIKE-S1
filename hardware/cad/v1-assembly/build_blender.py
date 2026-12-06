"""Build the editable LEEF review assembly and its FBX in Blender 4.5."""

from pathlib import Path
import math
import struct

import bpy
from mathutils import Matrix, Vector

ROOT = Path(__file__).resolve().parent
BASE = ROOT.parent / "v0-snap-fit" / "STL" / "整机"
PARTS = ROOT / "parts"
REF = ROOT / "references"
UPRIGHT = Matrix.Rotation(math.pi / 2, 4, "X")
FRONT = Matrix.Rotation(math.pi, 4, "X")


def at(x, y, z, rotation=None):
    offset = Matrix.Translation((x, y, z))
    return offset if rotation is None else offset @ rotation


def clip_pose(side):
    return Matrix((
        (side, 0, 0, -26.865 * side),
        (0, 0, side, -7.95 - 2.8 * side),
        (0, -1, 0, 8.335),
        (0, 0, 0, 1),
    ))


def mesh_from_stl(path, shade):
    data = path.read_bytes()
    count = struct.unpack_from("<I", data, 80)[0]
    if len(data) != 84 + count * 50:
        raise ValueError(f"Invalid binary STL: {path}")
    vertices = {}
    faces = []
    for row in struct.iter_unpack("<12fH", data[84:]):
        face = []
        for start in (3, 6, 9):
            point = tuple(round(value, 5) for value in row[start:start+3])
            face.append(vertices.setdefault(point, len(vertices)))
        faces.append(face)
    mesh = bpy.data.meshes.new(path.stem)
    mesh.from_pydata(list(vertices), [], faces)
    mesh.update()
    mesh.materials.append(shade)
    return mesh


def material(name, color, roughness):
    result = bpy.data.materials.new(name)
    result.diffuse_color = (*color, 1.0)
    result.use_nodes = True
    shader = result.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = result.diffuse_color
    shader.inputs["Roughness"].default_value = roughness
    return result


def populate(scene, parts, exploded=False):
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 0.001
    scene.unit_settings.length_unit = "MILLIMETERS"
    groups = {}
    for is_ref, label in ((False, "01 - Engineering meshes"), (True, "02 - Visual references")):
        group = bpy.data.collections.new(label)
        scene.collection.children.link(group)
        groups[is_ref] = group
    for name, mesh, pose, is_ref, displacement in parts:
        part = bpy.data.objects.new(name, mesh)
        groups[is_ref].objects.link(part)
        part.matrix_world = UPRIGHT @ pose
        if exploded:
            part.location += UPRIGHT.to_3x3() @ Vector(displacement)
        part["role"] = "visual_reference" if is_ref else "engineering_mesh"


def render(scene, filename):
    bpy.context.window.scene = scene
    lens = bpy.data.cameras.new("Review camera")
    camera = bpy.data.objects.new("Review camera", lens)
    scene.collection.objects.link(camera)
    camera.location = (139, -240, 170)
    camera.rotation_euler = (Vector((0, -7, -5)) - camera.location).to_track_quat("-Z", "Y").to_euler()
    lens.type = "ORTHO"
    lens.ortho_scale = 194
    lens.clip_end = 1500
    scene.camera = camera
    scene.render.engine = "BLENDER_WORKBENCH"
    scene.render.resolution_x = 1400
    scene.render.resolution_y = 1200
    scene.render.resolution_percentage = 100
    shading = scene.display.shading
    shading.light = "STUDIO"
    shading.color_type = "MATERIAL"
    shading.show_cavity = True
    shading.cavity_type = "BOTH"
    shading.background_type = "VIEWPORT"
    shading.background_color = (0.065, 0.068, 0.09)
    scene.render.filepath = str(ROOT / filename)
    bpy.ops.render.render(write_still=True)


bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version = 0
assembled = bpy.context.scene
assembled.name = "LEEF | Assembled"
exploded = bpy.data.scenes.new("LEEF | Exploded")
shell = material("Soft lilac", (0.63, 0.46, 0.78), 0.43)
rear = material("Deep lilac", (0.36, 0.24, 0.49), 0.51)
orange = material("Clip orange", (0.91, 0.33, 0.12), 0.45)
key = material("Key lilac", (0.77, 0.63, 0.86), 0.45)
glass = material("Dark glass reference", (0.035, 0.042, 0.065), 0.25)
base = material("Dock reference", (0.36, 0.34, 0.52), 0.55)
rubber = material("Rubber reference", (0.10, 0.10, 0.13), 0.65)
clip_mesh = mesh_from_stl(PARTS / "Clip_A_Relieved.stl", orange)
cap_mesh = mesh_from_stl(PARTS / "Keycap_StraightSkirt_plus_0p6mm.stl", key)
dock_turn = Matrix.Rotation(math.radians(-78), 4, "X")
side_basis = Matrix(((0, 0, 1, 0), (1, 0, 0, 0), (0, 1, 0, 0), (0, 0, 0, 1)))

parts = [
    ("01 Front shell", mesh_from_stl(BASE / "Front_Shell.stl", shell), at(0, 0, 17, FRONT), False, (0, 0, 22)),
    ("02 Back shell", mesh_from_stl(BASE / "Back_Shell.stl", rear), at(0, 0, 0), False, (0, 0, -22)),
    ("03 Clip left", clip_mesh, clip_pose(1), False, (-27, 0, 2)),
    ("04 Clip right", clip_mesh.copy(), clip_pose(-1), False, (27, 0, 2)),
    ("05 Keycap left", cap_mesh, at(-11.225, -24.45, 17.50, FRONT), False, (-5, 0, 43)),
    ("06 Keycap right", cap_mesh.copy(), at(11.225, -24.45, 17.50, FRONT), False, (5, 0, 43)),
    ("REF Screen glass", mesh_from_stl(REF / "Screen_Glass.stl", glass), at(0, 22.50, 17.03), True, (0, 0, 42)),
    ("REF Dock", mesh_from_stl(REF / "Dock.stl", base), at(0, -61.45645, 6.95285, dock_turn), True, (0, -12, 0)),
    ("REF Bottom pad", mesh_from_stl(REF / "Bottom_Pad.stl", rubber), at(0, -62.92367, 6.64098, dock_turn), True, (0, -23, 0)),
    ("REF Side button separated", mesh_from_stl(REF / "Side_Button.stl", rubber), at(-40.15, 26.7, 10.5, side_basis), True, (-15, 0, 0)),
]
populate(assembled, parts)
populate(exploded, parts, exploded=True)

for screen in bpy.data.screens:
    for area in screen.areas:
        if area.type == "VIEW_3D":
            view = area.spaces.active
            view.shading.color_type = "MATERIAL"
            view.clip_end = 2000
            view.overlay.show_floor = False
            view.region_3d.view_rotation = Vector((-124, 217, -137)).to_track_quat("-Z", "Y")
            view.region_3d.view_distance = 150
            view.region_3d.view_location = (0, -7, -8)

bpy.context.window.scene = assembled
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT / "LEEF_Structure_Review.blend"))
bpy.ops.export_scene.fbx(
    filepath=str(ROOT / "LEEF_Structure_Review.fbx"),
    object_types={"MESH"},
    apply_unit_scale=True,
    apply_scale_options="FBX_SCALE_UNITS",
    mesh_smooth_type="FACE",
    bake_anim=False,
)
render(assembled, "assembly-preview.png")
render(exploded, "exploded-preview.png")
