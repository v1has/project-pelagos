"""Build web/data/shore/coast.* (pelagos/coast.py) from Natural Earth 1:10m, public domain. A few seconds.

    python -I scripts/build_coast.py          # needs data/shore/*.zip, as scripts/build_shore.py; pyshp, shapely, pillow

Outlines are thinned by at most 0.002 degrees (about 200 m), a fifth of a cell. The same input gives the same bytes.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
import shapely

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT), str(ROOT / "scripts")]
from build_shore import polygons  # noqa: E402
from pelagos.coast import DIR, UNIT, pack  # noqa: E402

THIN = 0.002


def main() -> None:
    rings = []
    for p in polygons("ne_10m_land") + polygons("ne_10m_minor_islands"):
        g = shapely.simplify(p, THIN)
        for r in (g.exterior, *g.interiors):
            a = np.round(np.array(r.coords) * UNIT).astype(np.int64); a = a[np.r_[True, np.any(np.diff(a, axis=0), 1)]]
            if len(a) > 2:
                rings.append(a[:-1] if (a[0] == a[-1]).all() else a)
    z, head = pack(rings, {"title": "Natural Earth 1:10m: land and minor islands", "terms": "public domain", "url": "https://www.naturalearthdata.com/"})
    (DIR / "coast.bin.gz").write_bytes(z); (DIR / "coast.json").write_text(json.dumps(head, separators=(",", ":")) + "\n", encoding="utf-8", newline="\n")
    print(head["rings"], "rings,", head["points"], "points,", head["bytes"], "bytes")


if __name__ == "__main__":
    main()
