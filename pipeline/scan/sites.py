"""Finds rings along the heart model's coronary arteries, so a narrowing can be placed on them.

Usage: sites.py <dequantized heart.glb>
"""
import sys

import numpy as np
import trimesh
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components, dijkstra

scene = trimesh.load(sys.argv[1])


def part(name):
    transform, geometry = scene.graph[name]
    mesh = scene.geometry[geometry].copy()
    mesh.apply_transform(transform)
    mesh.merge_vertices(merge_tex=True, merge_norm=True)
    return mesh


aorta = part("aortic-valve").centroid
for name in ("lad", "left-coronary", "right-coronary"):
    whole = part(name)
    for body in sorted(whole.split(only_watertight=False), key=lambda m: -len(m.vertices))[:2]:
        v, e = body.vertices, body.edges_unique
        w = np.linalg.norm(v[e[:, 0]] - v[e[:, 1]], axis=1)
        graph = coo_matrix((w, (e[:, 0], e[:, 1])), (len(v), len(v))).tocsr()
        start = np.linalg.norm(v - aorta, axis=1).argmin()
        far = dijkstra(graph, directed=False, indices=start)
        print(name, len(v), "vertices, length", round(float(far[np.isfinite(far)].max()), 2))
        step = 0.07
        for k in range(int(far.max() / step) + 1):
            pick = np.flatnonzero((far >= k * step) & (far < k * step + 0.025))
            if len(pick) < 5:
                continue
            _, which = connected_components(graph[pick][:, pick], directed=False)
            for c in range(which.max() + 1):
                ring = v[pick[which == c]]
                if len(ring) < 5:
                    continue
                centre = ring.mean(0)
                radius = np.linalg.norm(ring - centre, axis=1).mean()
                print(f"  {k * step:.2f}  centre {centre.round(3).tolist()}  radius {radius:.3f}  n {len(ring)}")
