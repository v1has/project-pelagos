"""Manhattan and the shores around it for the block of ice (web/src/ice.js), traced from the ground of the cities: web/src/manhattan.js.

    python scripts/build_manhattan.py cut      # out of the tiles in data/world/dtm (build_cities.py fetch new-york); needs Python 3.14 or zstandard
    python scripts/build_manhattan.py trace    # needs scipy and shapely

Two steps, because no single one of the Pythons here has both. DeltaDTM has no value on water, so its edge is the shore. The same input gives the same bytes.
"""
from __future__ import annotations

import json
import math
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
CUT, OUT = ROOT / "data/world/manhattan.npz", ROOT / "web/src/manhattan.js"
BOX = (-74.04, 40.68, -73.89, 40.89)      # west, south, east, north
MIDDLE = (40.785, -73.968)


def cut() -> None:
    from geotiff import Tiff

    tiles = [Tiff(str(ROOT / f"data/world/dtm/DeltaDTM_v1_1_{t}.tif")) for t in ("N40W075", "N40W074")]
    (sx, step), parts = tiles[0].step, [t.window(*BOX) for t in tiles]
    west, north = min(o[0] for _, o in parts), max(o[1] for _, o in parts)
    h = max(round((north - o[1]) / step) + a.shape[0] for a, o in parts)
    w = max(round((o[0] - west) / sx) + a.shape[1] for a, o in parts)
    full = np.full((h, w), np.nan, np.float32)
    for a, o in parts:
        r, c = round((north - o[1]) / step), round((o[0] - west) / sx)
        full[r:r + a.shape[0], c:c + a.shape[1]] = a
    np.savez_compressed(CUT, ground=full, grid=np.array([sx, step, west, north]))


def trace() -> None:
    import shapely
    from scipy import ndimage as nd
    from shapely.ops import unary_union

    z = np.load(CUT)
    ground, (sx, step, west, north) = z["ground"], z["grid"]
    kx, ky = 111.195 * math.cos(math.radians(MIDDLE[0])), 111.195
    land = nd.binary_opening(np.isfinite(ground), iterations=1)
    label, n = nd.label(land)
    size = nd.sum(land, label, range(1, n + 1))
    here = label[int((north - 40.79) / step), int((-73.955 - west) / sx)]      # in the middle of the island

    def shape(mask):
        rows = []
        for y, line in enumerate(mask):
            for a, b in np.flatnonzero(np.diff(np.concatenate([[0], line.astype(int), [0]]))).reshape(-1, 2):
                rows.append(shapely.box((west + a * sx - MIDDLE[1]) * kx, (north - (y + 1) * step - MIDDLE[0]) * ky, (west + b * sx - MIDDLE[1]) * kx, (north - y * step - MIDDLE[0]) * ky))
        return unary_union(rows)

    def largest(g):
        return g if g.geom_type == "Polygon" else max(g.geoms, key=lambda q: q.area)

    def flat(g):
        return [round(100 * v) for p in list(g.exterior.coords)[:-1] for v in p]

    island = largest(shape(nd.binary_fill_holes(label == here)))
    thin = largest(shapely.Polygon(island.exterior).buffer(0.06).buffer(-0.12).buffer(0.06).simplify(0.05))
    rest = shape(land & (label != here) & np.isin(label, [i + 1 for i in range(n) if size[i] > 450])).buffer(0.03).simplify(0.07)
    shores = [flat(g) for g in getattr(rest, "geoms", [rest]) if g.area > 0.4]
    h, w = ground.shape
    box = [round(100 * v) for v in ((west - MIDDLE[1]) * kx, (north - h * step - MIDDLE[0]) * ky, (west + w * sx - MIDDLE[1]) * kx, (north - MIDDLE[0]) * ky)]
    line = lambda v: json.dumps(v, separators=(",", ":"))      # noqa: E731
    OUT.write_text(f"""// Manhattan and the shores around it, traced from the ground of DeltaDTM v1.1 (where it has no value there is water), thinned to 50 m.
// Units of 10 m east and north of {MIDDLE[0]} N, {-MIDDLE[1]} W: x, y, x, y. The island without the small ones beside it: {island.area:.1f} square kilometres.
export const AREA = {island.area:.1f}, BOX = {json.dumps(box)};
export const ISLAND = {line(flat(thin))};
export const SHORES = {line(shores)};
""", encoding="utf-8", newline="\n")


if __name__ == "__main__":
    {"cut": cut, "trace": trace}[sys.argv[1]]()
