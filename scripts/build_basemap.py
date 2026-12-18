"""Build web/assets/basemap.bin from Natural Earth 1:50m coastline and land (public domain).

    python scripts/build_basemap.py data/basemap_src

Inputs: ne_50m_coastline.geojson, ne_50m_land.geojson from
github.com/nvkelso/natural-earth-vector (pinned commit recorded in ATTRIBUTION.md).

Format (little-endian):
    char[4]  "PBM1"
    uint32   n_lines, n_line_points, n_rings, n_ring_points
    uint32   line_offsets[n_lines + 1]     start index of each coastline polyline
    int16    line_xy[n_line_points * 2]    lon*100, lat*100 (0.01 deg)
    uint32   ring_offsets[n_rings + 1]     start index of each land polygon ring
    int16    ring_xy[n_ring_points * 2]
"""

from __future__ import annotations

import json
import struct
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]


def _lines(geom):
    t, c = geom["type"], geom["coordinates"]
    if t == "LineString":
        return [c]
    if t == "MultiLineString":
        return c
    if t == "Polygon":
        return c
    if t == "MultiPolygon":
        return [ring for poly in c for ring in poly]
    raise ValueError(t)


def _pack(parts):
    offsets = [0]
    pts = []
    for p in parts:
        a = np.asarray(p, dtype=np.float64)[:, :2]
        if len(a) < 2:
            continue
        pts.append(np.round(a * 100).astype("<i2"))
        offsets.append(offsets[-1] + len(a))
    return np.asarray(offsets, "<u4"), np.concatenate(pts)


def main(src: Path) -> None:
    coast = json.loads((src / "ne_50m_coastline.geojson").read_text(encoding="utf-8"))
    land = json.loads((src / "ne_50m_land.geojson").read_text(encoding="utf-8"))
    lines = [l for f in coast["features"] for l in _lines(f["geometry"])]
    rings = [r for f in land["features"] for r in _lines(f["geometry"])]
    lo, lxy = _pack(lines)
    ro, rxy = _pack(rings)
    out = ROOT / "web" / "assets" / "basemap.bin"
    out.parent.mkdir(parents=True, exist_ok=True)
    with open(out, "wb") as f:
        f.write(b"PBM1")
        f.write(struct.pack("<4I", len(lo) - 1, len(lxy), len(ro) - 1, len(rxy)))
        f.write(lo.tobytes()); f.write(lxy.tobytes()); f.write(ro.tobytes()); f.write(rxy.tobytes())
    print(f"{out}: {len(lo) - 1} lines / {len(lxy)} pts, {len(ro) - 1} rings / {len(rxy)} pts, "
          f"{out.stat().st_size / 1e6:.2f} MB")


if __name__ == "__main__":
    main(Path(sys.argv[1]))
