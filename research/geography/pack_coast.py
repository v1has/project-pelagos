"""One set of shapes for the picture and for the landing: Natural Earth 1:10m, packed for web/prototypes/let-go.html.

    python research/geography/pack_coast.py        # web/prototypes/coast.bin.gz (not committed); needs data/shore/*.zip

gzip of int32: rings, points, then offsets[rings + 1], box[rings][lon0, lat0, lon1, lat1], xy[points], in 0.001 degrees.
`cells` is the rule that turns shapes into land, the same in web/prototypes/coast.js: integers and one division per edge, so that both agree cell by cell.
"""

from __future__ import annotations

import gzip
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]; OUT = ROOT / "web" / "prototypes" / "coast.bin.gz"; STEP = 10      # thousandths of a degree


def cells(off, box, xy, lat0, lon0, n):
    """n by n cells of 0.01 degrees from a south-western corner given in whole cells. Land: the middle lies inside (even-odd). A ring that fills no cell marks the cell of its first point."""
    a = np.zeros((n, n + 1), np.uint8); X0, Y0 = lon0 * STEP, lat0 * STEP; tiny = []
    for i in range(len(off) - 1):
        b = box[i]
        if b[2] < X0 or b[3] < Y0 or b[0] > X0 + n * STEP or b[1] > Y0 + n * STEP:
            continue
        p = xy[off[i]:off[i + 1]]
        if b[2] - b[0] < 2 * STEP and b[3] - b[1] < 2 * STEP:
            tiny.append(p[0])
        for (x1, y1), (x2, y2) in zip(p[:-1].tolist(), p[1:].tolist()):
            if y1 == y2:
                continue
            lo, hi = (y1, y2) if y1 < y2 else (y2, y1); r0, r1 = max(0, -((Y0 + STEP / 2 - lo) // STEP)), min(n - 1, -((Y0 + STEP / 2 - hi) // STEP) - 1)
            for r in range(int(r0), int(r1) + 1):
                x = x1 + (Y0 + (r + 0.5) * STEP - y1) * (x2 - x1) / (y2 - y1); a[r, int(min(n, max(0, np.ceil((x - X0) / STEP - 0.5))))] ^= 1
    a = np.bitwise_xor.accumulate(a, axis=1)[:, :n]
    for x, y in tiny:
        r, c = (y - Y0) // STEP, (x - X0) // STEP
        if 0 <= r < n and 0 <= c < n:
            a[r, c] = 1
    return a


def read():
    d = np.frombuffer(gzip.decompress(OUT.read_bytes()), "<i4"); m, n = int(d[0]), int(d[1]); return d[2:3 + m], d[3 + m:3 + 5 * m].reshape(m, 4), d[3 + 5 * m:].reshape(n, 2)


def main():
    sys.path[:0] = [str(ROOT), str(ROOT / "scripts")]
    import shapely
    from build_shore import polygons
    rings = []
    for p in polygons("ne_10m_land") + polygons("ne_10m_minor_islands"):
        g = shapely.simplify(p, 0.002)
        for r in (g.exterior, *g.interiors):
            a = np.round(np.array(r.coords) * 1000).astype("<i4"); a = a[np.r_[True, np.any(np.diff(a, axis=0), 1)]]
            if len(a) > 2:
                rings.append(a if (a[0] == a[-1]).all() else np.r_[a, a[:1]])
    off = np.r_[0, np.cumsum([len(r) for r in rings])]; box = np.array([[*r.min(0), *r.max(0)] for r in rings]); raw = np.concatenate([[len(rings), off[-1]], off, box.ravel(), np.concatenate(rings).ravel()]).astype("<i4").tobytes()
    OUT.write_bytes(gzip.compress(raw, 9, mtime=0)); print(len(rings), "rings", off[-1], "points", OUT.stat().st_size, "bytes")


if __name__ == "__main__":
    main()
