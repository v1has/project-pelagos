"""What borders between countries would cost, and what they would have to say. python research/geography/borders.py <folder with Natural Earth zips>"""
import gzip
import json
import sys
from pathlib import Path

import numpy as np
import shapefile
import shapely

out = {}
for n in ("110m", "50m", "10m"):
    r = shapefile.Reader(str(Path(sys.argv[1]) / f"ne_{n}_admin_0_boundary_lines_land.zip")); names = [f[0] for f in r.fields[1:]]; key = next(k for k in names if k.upper() == "FEATURECLA"); L = [shapely.geometry.shape(s.shape.__geo_interface__) for s in r.shapeRecords()]; kinds = {}
    for s in r.iterRecords():
        kinds[s[key]] = kinds.get(s[key], 0) + 1
    row = {"lines": len(L), "kinds": kinds}
    for tol in (0.0, 0.02):
        a = [np.round(np.asarray(p.coords) * 1000).astype("<i4") for g in L for p in shapely.get_parts(shapely.simplify(g, tol) if tol else g)]; raw = b"".join(np.diff(x, axis=0, prepend=0).astype("<i4").tobytes() for x in a); row[f"kB gzip, simplified {tol} deg"] = round(len(gzip.compress(raw, 9)) / 1000, 1); row[f"points, {tol}"] = sum(map(len, a))
    out[n] = row
p = Path(__file__).resolve().parents[2] / "docs" / "research" / "geography.json"; d = json.loads(p.read_text()); d["borders"] = out; p.write_text(json.dumps(d, indent=1)); print(json.dumps(out, indent=1))
