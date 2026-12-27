"""Turns the AI's outlines of one CT scan into a Palpate model, with measurements.

Usage: build.py <case> <scan.nii.gz> <folder of outlines> <out folder> [<expert outline.nii.gz> <its tumour label>]
"""
import json
import sys
from pathlib import Path

import fast_simplification
import nibabel as nib
import numpy as np
import trimesh
from PIL import Image
from scipy import ndimage as nd
from scipy.spatial.distance import pdist, squareform
from skimage import measure

# part id: (name, outlines to join, colour, tissue, triangle budget, smoothing in mm)
SEG = {i: n for i, n in enumerate(["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII"]) if i}
PLANS = {
    "liver": [
        *[(f"seg-{i}", f"Segment {n}", [f"liver_segment_{i}"], "#8a3e30", "liverA", 9000, 1.6) for i, n in SEG.items()],
        ("vessels", "Liver vessels", ["liver_vessels"], "#4766a6", "vein", 30000, 0.7),
        ("portal", "Portal and splenic vein", ["portal_vein_and_splenic_vein"], "#875fac", "portal", 9000, 1.2),
        ("cava", "Inferior vena cava", ["inferior_vena_cava"], "#4766a6", "vein", 7000, 1.5),
        ("gallbladder", "Gallbladder", ["gallbladder"], "#7f9a5a", "urinary", 5000, 1.3),
    ],
    "lung": [
        ("r-upper", "Right upper lobe", ["lung_upper_lobe_right"], "#d28481", "lungA", 14000, 2),
        ("r-middle", "Right middle lobe", ["lung_middle_lobe_right"], "#d89c87", "lungB", 12000, 2),
        ("r-lower", "Right lower lobe", ["lung_lower_lobe_right"], "#bb6a70", "lungC", 14000, 2),
        ("l-upper", "Left upper lobe", ["lung_upper_lobe_left"], "#d28481", "lungA", 14000, 2),
        ("l-lower", "Left lower lobe", ["lung_lower_lobe_left"], "#bb6a70", "lungC", 14000, 2),
        ("airways", "Airways", ["lung_airways", "trachea"], "#eec2b5", "airway", 30000, 0.7),
        ("arteries", "Lung arteries", ["lung_arteries"], "#4766a6", "vein", 40000, 0.6),
        ("veins", "Lung veins", ["lung_veins"], "#dc3934", "artery", 40000, 0.6),
    ],
}
TUBES = {"vessels", "airways", "arteries", "veins"}
LESION = {"liver": "liver_lesions", "lung": "lung_nodules"}
# The greyscale range radiologists use for each organ, in Hounsfield units.
WINDOW = {"liver": (-60, 190), "lung": (-1200, 200)}
# Smaller finds are more often noise than disease at this scan resolution.
SMALLEST_ML = 0.1


def load(folder, name, shape):
    hits = list(Path(folder).glob(f"*/{name}.nii.gz"))
    return upright(hits[0]) > 0 if hits else np.zeros(shape, bool)


def upright(path):
    """The voxels, turned so the axes run to the subject's right, front and head."""
    return np.asarray(nib.as_closest_canonical(nib.load(path)).dataobj)


def tidy(mask, mm):
    """Drops loose specks from vessels. Only the picture uses this: distances are measured to everything outlined."""
    marks, _ = nd.label(mask, np.ones((3, 3, 3)))
    sizes = np.bincount(marks.ravel()) * np.prod(mm) / 1000
    keep = sizes >= min(0.25, sizes[1:].max())
    keep[0] = False
    return keep[marks]


def surface(mask, affine, mm, budget, smooth):
    """A smooth surface in millimetres, turned to subject's left, up, front."""
    where = np.argwhere(mask)
    lo = np.maximum(where.min(0) - 6, 0)
    hi = np.minimum(where.max(0) + 7, mask.shape)
    crop = np.pad(mask[tuple(map(slice, lo, hi))], 3)
    # Blending distances to the edge, not the filled voxels, joins thick slices without ridges.
    inside = nd.distance_transform_edt(crop, sampling=mm) - nd.distance_transform_edt(~crop, sampling=mm)
    # Even steps in every direction, so thick slices do not leave a staircase.
    step = np.maximum(mm, min(0.9, max(mm)))
    fine = nd.zoom(np.clip(inside, -12, 12).astype(np.float32), mm / step, order=1, grid_mode=False)
    fine = nd.gaussian_filter(fine, smooth / step)
    v, f, *_ = measure.marching_cubes(fine, 0 if fine.max() > 0.3 else fine.max() * 0.5)
    v = v * (np.array(crop.shape) - 1) / (np.array(fine.shape) - 1) - 3 + lo
    v = v @ affine[:3, :3].T + affine[:3, 3]
    v = np.stack([-v[:, 0], v[:, 2], v[:, 1]], 1)
    if len(f) > budget:
        v, f = fast_simplification.simplify(v.astype(np.float32), f.astype(np.int32), 1 - budget / len(f))
    mesh = trimesh.Trimesh(v, f, process=True)
    if mesh.volume < 0:
        mesh.invert()
    return mesh


def axial_size(mask, mm):
    """Longest axis on any axial slice and the widest line across it, as a radiologist would measure."""
    best = (0.0, 0.0)
    for k in np.flatnonzero(mask.any((0, 1))):
        slab = mask[:, :, k]
        edge = np.argwhere(slab & ~nd.binary_erosion(slab)) * mm[:2]
        if len(edge) < 2:
            continue
        gaps = squareform(pdist(edge))
        i, j = np.unravel_index(gaps.argmax(), gaps.shape)
        along = (edge[j] - edge[i]) / gaps[i, j]
        lengthwise, across = edge @ along, edge @ np.array([-along[1], along[0]])
        # The short axis is a real line across the shape, not the width of its bounding box.
        width = max(np.ptp(across[np.abs(lengthwise - t) <= mm[0]]) for t in np.unique(lengthwise))
        size = (gaps[i, j] + mm[0], width + mm[0])
        best = max(best, size)
    return {"long": round(float(best[0])), "short": round(float(best[1]))}


SLICE = 384
COLUMNS = 10


def slices(hu, mm, organ, outlines, window):
    """Every axial slice through the organ in one sheet, with outlines as lines in 0 to 1 slice units."""
    where = np.argwhere(organ)
    lo, hi = where.min(0), where.max(0) + 1
    middle = (lo + hi)[:2] / 2
    half = max((hi - lo)[:2] * mm[:2]) / 2 + 12
    levels = range(lo[2], hi[2])
    grid = (np.arange(SLICE) + 0.5) / SLICE * 2 - 1
    # Seen from the feet, as CT is always read: subject's right on the left, front at the top.
    x = middle[0] - grid * half / mm[0]
    y = middle[1] - grid * half / mm[1]
    rows = -(-len(levels) // COLUMNS)
    sheet = Image.new("L", (COLUMNS * SLICE, rows * SLICE))
    low, high = window
    lines = {name: {} for name in outlines}
    for n, k in enumerate(levels):
        yy, xx = np.meshgrid(y, x, indexing="ij")
        cut = nd.map_coordinates(hu[:, :, k], [xx, yy], order=1, cval=-1024)
        cut = np.clip((cut - low) / (high - low), 0, 1) * 255
        sheet.paste(Image.fromarray(cut.astype(np.uint8)), (n % COLUMNS * SLICE, n // COLUMNS * SLICE))
        for name, mask in outlines.items():
            if not mask[:, :, k].any():
                continue
            loops = measure.find_contours(np.pad(mask[:, :, k], 1).astype(float), 0.5)
            lines[name][n] = [
                [[round(float((middle[0] - p[0] + 1) * mm[0] / half + 1) / 2, 4), round(float((middle[1] - p[1] + 1) * mm[1] / half + 1) / 2, 4)] for p in loop]
                for loop in loops
            ]
    return sheet, list(levels), lines


def main(case, scan, folder, out, expert=None, label=None):
    kind = case.split("-")[0]
    image = nib.as_closest_canonical(nib.load(scan))
    affine, mm = image.affine, np.array(image.header.get_zooms()[:3], float)
    hu = np.asarray(image.dataobj).astype(np.float32)
    parts, masks = [], {}
    for pid, name, sources, colour, tissue, budget, smooth in PLANS[kind]:
        mask = np.logical_or.reduce([load(folder, s, hu.shape) for s in sources])
        if pid in ("portal", "cava"):
            # Only the stretch beside the liver: the rest makes the organ look small.
            liver = np.logical_or.reduce([m for p, m in masks.items() if p.startswith("seg-")])
            mask &= nd.distance_transform_edt(~liver, sampling=mm) < 22
        if mask.sum() * np.prod(mm) < 300:
            print("skipped, not outlined:", name)
            continue
        masks[pid] = mask
        parts.append((pid, name, colour, tissue, surface(tidy(mask, mm) if pid in TUBES else mask, affine, mm, budget, smooth)))

    found, count = nd.label(load(folder, LESION[kind], hu.shape), np.ones((3, 3, 3)))
    sizes = np.bincount(found.ravel())[1:] * np.prod(mm) / 1000
    findings = []
    lesions = np.zeros(hu.shape, bool)
    for n, i in enumerate([i for i in np.argsort(-sizes) if sizes[i] >= SMALLEST_ML], 1):
        mask = found == i + 1
        lesions |= mask
        near = nd.binary_dilation(mask, iterations=3)
        regions = [p for p in masks if p.startswith(("seg-", "r-", "l-"))]
        home = max(regions, key=lambda p: (masks[p] & near).sum())
        tubes = [p for p in masks if p not in regions]
        gap = nd.distance_transform_edt(~mask, sampling=mm)
        vessels = {p: round(float(gap[masks[p]].min()), 1) for p in tubes}
        parts.append((f"finding-{n}", f"Possible finding {n}", "#e8c34a", "lesion", surface(mask, affine, mm, 6000, 0.8)))
        findings.append({"id": f"finding-{n}", "label": int(i + 1), "in": home, "ml": round(float(sizes[i]), 1), **axial_size(mask, mm), "gaps": vessels})

    every = np.concatenate([m.vertices for *_, m in parts])
    centre = (every.min(0) + every.max(0)) / 2
    scale = 1 / np.abs(every - centre).max()
    scene, info = trimesh.Scene(), []
    for pid, name, colour, tissue, mesh in parts:
        mesh.apply_translation(-centre)
        mesh.apply_scale(scale)
        rgba = np.tile([*trimesh.visual.color.hex_to_rgba(colour)[:3], 255], (len(mesh.vertices), 1)).astype(np.uint8)
        mesh.visual = trimesh.visual.ColorVisuals(mesh, vertex_colors=rgba)
        middle = mesh.bounds.mean(0)
        away = middle / (np.linalg.norm(middle) + 1e-6) * (1.5 if tissue == "lesion" else 0.8)
        scene.add_geometry(mesh, node_name=pid, geom_name=pid)
        info.append({"mesh": pid, "part": pid, "name": name, "tissue": tissue, "centre": middle.round(4).tolist(), "size": round(float(np.linalg.norm(mesh.extents) / 2), 4), "explode": away.round(4).tolist(), "tris": len(mesh.faces)})
        print(f"{pid:12} {len(mesh.faces):6} triangles")
    outlines = {"ai": lesions}
    if expert:
        truth = upright(expert) == int(label)
        outlines["expert"] = truth
        marks, _ = nd.label(truth, np.ones((3, 3, 3)))
        for f, i in zip(findings, [i for i in np.argsort(-sizes) if sizes[i] >= SMALLEST_ML]):
            same = [m for m in np.unique(marks[found == i + 1]) if m]
            region = np.isin(marks, same) if same else np.zeros(hu.shape, bool)
            f["expert"] = {"ml": round(float(region.sum() * np.prod(mm) / 1000), 1), **axial_size(region, mm)} if same else None
    organ = np.logical_or.reduce([m for p, m in masks.items() if p.startswith(("seg-", "r-", "l-"))])
    sheet, levels, lines = slices(hu, mm, organ, outlines, WINDOW[kind])
    heights = [round(float(((affine[2, 2] * k + affine[2, 3]) - centre[1]) * scale), 4) for k in levels]
    for f in findings:
        f["slice"] = int((found == f.pop("label")).sum((0, 1)).argmax() - levels[0])
    out = Path(out)
    out.mkdir(parents=True, exist_ok=True)
    scene.export(out / f"{case}.glb", include_normals=True)
    sheet.save(out / f"{case}.webp", quality=72, method=6)
    (out / f"{case}.json").write_text(json.dumps({"scale": scale, "spacing": mm.round(2).tolist(), "findings": findings, "slices": {"size": SLICE, "columns": COLUMNS, "heights": heights, "lines": lines}, "meshes": info}))
    print(json.dumps(findings, indent=1))
    print(len(levels), "slices")


if __name__ == "__main__":
    main(*sys.argv[1:])
