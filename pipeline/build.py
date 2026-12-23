"""Builds the organ models. Run through pipeline/build.sh, which starts Blender headless.

Source axes: x = subject's left, y = up, z = anterior. Blender swaps to z-up on import,
so an organ-space vector (L, U, A) is (L, -A, U) here.
"""
import json, re, sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Matrix, Vector, noise

ROOT = Path(__file__).resolve().parent.parent
SPEC = json.loads((ROOT / "content/anatomy.json").read_text(encoding="utf-8"))
OUT = ROOT / "pipeline/raw/built"
OUT.mkdir(parents=True, exist_ok=True)

TISSUE = {
    "muscle": (0.46, 0.085, 0.07), "muscleDark": (0.36, 0.07, 0.075), "muscleLight": (0.56, 0.17, 0.13),
    "valve": (0.80, 0.62, 0.47), "artery": (0.62, 0.035, 0.03), "vein": (0.055, 0.115, 0.33), "portal": (0.21, 0.10, 0.36),
    "airway": (0.74, 0.47, 0.40), "airwayDark": (0.62, 0.32, 0.28), "cartilage": (0.70, 0.76, 0.74), "pleura": (0.62, 0.30, 0.29),
    "lungA": (0.56, 0.20, 0.19), "lungB": (0.60, 0.29, 0.21), "lungC": (0.43, 0.125, 0.14),
    "liverA": (0.20, 0.036, 0.022), "liverB": (0.25, 0.052, 0.032), "liverC": (0.155, 0.027, 0.02),
    "membrane": (0.72, 0.55, 0.47), "ligament": (0.78, 0.70, 0.55), "fat": (0.80, 0.58, 0.24),
    "kidneyCortex": (0.42, 0.10, 0.065), "kidneyColumn": (0.52, 0.17, 0.11), "kidneyPyramid": (0.33, 0.045, 0.06),
    "urinary": (0.80, 0.60, 0.30), "mucosa": (0.70, 0.27, 0.25), "clear": (0.62, 0.76, 0.80), "fluid": (0.42, 0.66, 0.74),
    "iris": (0.10, 0.20, 0.19), "pupil": (0.006, 0.006, 0.008), "lens": (0.78, 0.72, 0.52), "retina": (0.68, 0.22, 0.10),
    "macula": (0.72, 0.42, 0.06), "nerve": (0.82, 0.68, 0.38), "choroid": (0.24, 0.05, 0.035), "sclera": (0.80, 0.78, 0.72),
    "cortexA": (0.50, 0.22, 0.185), "cortexB": (0.56, 0.32, 0.17), "cortexC": (0.42, 0.155, 0.175), "cortexD": (0.58, 0.36, 0.27),
    "cortexE": (0.46, 0.21, 0.115), "white": (0.80, 0.76, 0.67), "csf": (0.16, 0.42, 0.54),
    "nucleusA": (0.50, 0.20, 0.13), "nucleusB": (0.62, 0.36, 0.13), "nucleusC": (0.30, 0.34, 0.22), "nucleusD": (0.42, 0.17, 0.24),
    "stemA": (0.70, 0.52, 0.37), "stemB": (0.76, 0.60, 0.46), "cerebellum": (0.40, 0.145, 0.115),
}
SMOOTH = {"muscle", "muscleDark", "muscleLight", "artery", "vein", "portal", "airway", "urinary", "liverA", "liverB", "liverC", "kidneyCortex", "kidneyPyramid"}
TRI_BUDGET = 260_000


def to_blender(v):
    return Vector((v[0], -v[2], v[1]))


def to_organ(v):
    return [round(v.x, 4), round(v.z, 4), round(-v.y, 4)]


def bounds(objs):
    pts = [o.matrix_world @ Vector(c) for o in objs for c in o.bound_box]
    return (Vector([min(p[i] for p in pts) for i in range(3)]), Vector([max(p[i] for p in pts) for i in range(3)]))


def activate(obj):
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj


def join(objs, name):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    objs[0].name = objs[0].data.name = name
    return objs[0]


def face_outward(bm):
    """Recalculating normals can turn an open shell inside out, so check each island's signed volume."""
    todo = set(bm.faces)
    while todo:
        stack = [todo.pop()]
        island = []
        while stack:
            f = stack.pop()
            island.append(f)
            for e in f.edges:
                for g in e.link_faces:
                    if g in todo:
                        todo.remove(g)
                        stack.append(g)
        mid = sum((f.calc_center_median() for f in island), Vector()) / len(island)
        if sum((f.calc_center_median() - mid).dot(f.normal) * f.calc_area() for f in island) < 0:
            bmesh.ops.reverse_faces(bm, faces=island)


def clean(obj, box):
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=2e-5)
    if box:
        lo, hi = box
        for axis in range(3):
            for co, sign in ((lo, -1), (hi, 1)):
                normal = Vector([sign if i == axis else 0 for i in range(3)])
                geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
                if geom:
                    bmesh.ops.bisect_plane(bm, geom=geom, plane_co=co, plane_no=normal, clear_outer=True)
    if bm.faces:
        bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary], sides=60 if box else 12)
        bmesh.ops.triangulate(bm, faces=bm.faces)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        face_outward(bm)
    bm.to_mesh(obj.data)
    bm.free()
    return len(obj.data.polygons)


def refine(obj, tissue, target):
    activate(obj)
    n = len(obj.data.polygons)
    if n < 2500:
        m = obj.modifiers.new("sub", "SUBSURF")
        m.levels = 2 if n < 500 else 1
        bpy.ops.object.modifier_apply(modifier=m.name)
    if tissue in SMOOTH:
        m = obj.modifiers.new("smooth", "LAPLACIANSMOOTH")
        m.iterations, m.lambda_factor, m.lambda_border, m.use_volume_preserve = 2, 0.25, 0.0, True
        bpy.ops.object.modifier_apply(modifier=m.name)
    tris = sum(len(p.vertices) - 2 for p in obj.data.polygons)
    if tris > target:
        m = obj.modifiers.new("dec", "DECIMATE")
        m.ratio, m.use_collapse_triangulate = target / tris, True
        bpy.ops.object.modifier_apply(modifier=m.name)
    if tissue == "membrane":
        # Lift membranes off the tissue they wrap, or the two surfaces flicker.
        for v in obj.data.vertices:
            v.co += v.normal * 0.007
    bpy.ops.object.shade_smooth_by_angle(angle=1.15)


def paint(obj, tissue):
    """Bakes ambient occlusion per vertex, then multiplies in mottled tissue colour."""
    mesh = obj.data
    while mesh.color_attributes:
        mesh.color_attributes.remove(mesh.color_attributes[0])
    attr = mesh.color_attributes.new("Color", "FLOAT_COLOR", "POINT")
    mesh.color_attributes.active_color = attr
    activate(obj)
    bpy.ops.object.bake(type="AO", target="VERTEX_COLORS")
    attr = mesh.color_attributes["Color"]
    base = TISSUE[tissue]
    data = [0.0] * (len(attr.data) * 4)
    attr.data.foreach_get("color", data)
    # Scale to the part's own open surfaces. Thin or nested shells can bake almost black; leave those unshaded.
    ranked = sorted(data[::4])
    open_ao = ranked[int(len(ranked) * 0.85)]
    usable = ranked[len(ranked) // 2] > 0.3
    for i, v in enumerate(mesh.vertices):
        ao = min(1.0, data[i * 4] / open_ao) if usable else 1.0
        broad = noise.noise(v.co * 5.0)
        fine = noise.noise(v.co * 21.0)
        shade = (0.42 + 0.58 * ao) * (1 + 0.16 * broad + 0.10 * fine)
        for c in range(3):
            data[i * 4 + c] = min(1.0, max(0.0, base[c] * shade * (1 + (0.07 * fine if c else 0))))
        data[i * 4 + 3] = 1.0
    attr.data.foreach_set("color", data)


def assign(name, parts):
    for p in parts:
        if any(re.search(m, name) for m in p["match"]) and not (p.get("exclude") and re.search(p["exclude"], name)):
            return p
    return None


def build(organ):
    spec = SPEC[organ]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.world = bpy.data.worlds.new("w")
    scene.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "OPTIX"
    prefs.get_devices()
    for d in prefs.devices:
        d.use = d.type == "OPTIX"
    scene.cycles.device = "GPU"
    scene.cycles.samples = 48
    scene.world.light_settings.distance = 0.5

    groups, seen, unmatched = {}, set(), []
    for src in spec["sources"]:
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=str(ROOT / f"pipeline/raw/{src}.glb"))
        for o in sorted(set(bpy.data.objects) - before, key=lambda o: o.name):
            if o.type != "MESH":
                continue
            name = re.sub(r"\.\d+$", "", o.name)
            side = name[-2:] if organ == "brain" and name[-2:] in ("_L", "_R") else ""
            part = assign(name[:-2] if side else name, spec["parts"])
            if not part or name in seen:
                if not part and "vasculature" not in src:
                    unmatched.append(name)
                continue
            seen.add(name)
            key = part["id"] + (side.lower().replace("_", "-") if part.get("paired") else "")
            if part.get("split"):
                key += f"__{sum(k.startswith(part['id'] + '__') for k in groups)}"
            groups.setdefault(key, (part, side, []))[2].append(o)

    keep = {o for _, _, objs in groups.values() for o in objs}
    for o in keep:
        world = o.matrix_world.copy()
        o.parent = None
        o.data = o.data.copy()
        o.data.transform(world)
        o.matrix_world.identity()
        o.data.materials.clear()
    for o in list(bpy.data.objects):
        if o not in keep:
            bpy.data.objects.remove(o)
    bpy.context.view_layer.update()

    lo, hi = bounds([o for p, _, objs in groups.values() if p.get("core") for o in objs])
    pad = to_blender(spec["crop"]) * (hi - lo).length
    pad = Vector([abs(c) for c in pad])
    # Vessels are trimmed to the organ's own box, plus a stub.
    box = (lo - pad, hi + pad)
    centre, radius = (lo + hi) / 2, (hi - lo).length / 2

    built = []
    for key, (part, side, objs) in groups.items():
        count = 0
        for o in list(objs):
            n = clean(o, None if part.get("core") else box)
            count += n
            if n == 0:
                objs.remove(o)
                bpy.data.objects.remove(o)
        if objs:
            built.append([join(objs, key), part, side])
        else:
            print("EMPTY", organ, key)

    weights = [len(o.data.polygons) ** 0.75 for o, _, _ in built]
    manifest = []
    for (o, part, side), w in zip(built, weights):
        o.data.transform(Matrix.Translation(-centre))
        o.data.transform(Matrix.Scale(1 / radius, 4))
        refine(o, part["tissue"], max(1200, int(TRI_BUDGET * w / sum(weights))))
    for o, _, _ in built:
        o.hide_render = True
    for o, part, side in built:
        o.hide_render = False
        paint(o, part["tissue"])
        o.hide_render = True
        blo, bhi = bounds([o])
        c = (blo + bhi) / 2
        shift = list(part.get("shift", [0, 0, 0]))
        if part.get("paired"):
            shift[0] = (abs(shift[0]) + 0.3) * (-1 if side == "_R" else 1)
        move = c * spec["spread"] + to_blender(shift)
        prefix = {"_L": "Left ", "_R": "Right "}[side] if part.get("paired") else ""
        name = part["name"]
        manifest.append({
            "mesh": o.name, "part": part["id"],
            "name": prefix + (name[0].lower() + name[1:] if prefix else name),
            "centre": to_organ(c), "size": round((bhi - blo).length / 2, 4), "explode": to_organ(move),
            "tris": len(o.data.polygons),
        })
    for o, _, _ in built:
        o.hide_render = False
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(
        filepath=str(OUT / f"{organ}.glb"), export_format="GLB", use_selection=True, export_animations=False,
        export_texcoords=False, export_materials="NONE", export_vertex_color="ACTIVE",
        export_active_vertex_color_when_no_material=True, export_draco_mesh_compression_enable=False,
    )
    (OUT / f"{organ}.json").write_text(json.dumps(manifest))
    missing = {p["id"] for p in spec["parts"]} - {m["part"] for m in manifest}
    print("BUILT", organ, "meshes", len(manifest), "tris", sum(m["tris"] for m in manifest), "radius_mm", round(radius * 1000), "missing", missing, "unmatched", unmatched)


for organ in sys.argv[sys.argv.index("--") + 1:] or SPEC:
    build(organ)
