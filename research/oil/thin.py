"""A look, not in the plan: how coarse can the 1/100 deg currents be sent before the drifters of 2012 notice? Block means, Adrift, 1 % wind.

    python research/oil/thin.py        # prints, and adds to docs/experiments/oil-models-glad.json
"""
import json
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]; sys.path[:0] = [str(ROOT), str(ROOT / "research" / "oil")]
from compare import film  # noqa: E402
from glad import cases, km  # noqa: E402
from pelagos.drift import LEFT, Film, Thing, drift  # noqa: E402
from pelagos.geo import RegularGrid  # noqa: E402
from pelagos.shore import read  # noqa: E402

start, p = cases(); wind, land = film("wind_2012", "uw", "vw"), read(); T0 = np.datetime64("2010-05-17", "s"); out = {}
for sea in ("fine", "coarse"):
    f = film(f"current_{sea}_2012", "u", "v"); g = f.grid
    for n in ((1, 2, 4, 12, 24) if sea == "fine" else (1, 6, 12)):
        for every in ((1, 2) if n in (1, 12) and sea == "fine" else (1,)):
            a, b = g.nlat // n, g.nlon // n; mean = lambda x: x[::every, :a * n, :b * n].reshape(-1, a, n, b, n).mean((2, 4))      # noqa: E731
            q = Film(f.hours[::every], RegularGrid(g.lat0 + g.dlat * (n - 1) / 2, g.dlat * n, a, g.lon0 + g.dlon * (n - 1) / 2, g.dlon * n, b), mean(f.u), mean(f.v)); e = np.full(len(p), np.nan)
            for s in np.unique(start):
                k = start == s; r = drift(p[k, 0], p[k, 1], float((s - T0) / np.timedelta64(1, "h")), 72, q, wind, Thing("drifter", walk=0.0), windage=0.01, land=land)
                e[k] = np.where(r.fate == LEFT, np.nan, km(np.stack([r.lat[72], r.lon[72]], 1), p[k, 6:8]))
            name = f"{'1/100' if sea == 'fine' else '1/25'} deg model at {g.dlat * n:.2f} deg, {3 * every}-hourly"; out[name] = [round(float(np.nanmedian(e)), 1), int(np.isfinite(e).sum())]; print(name, out[name], flush=True)
f = ROOT / "docs" / "experiments" / "oil-models-glad.json"; d = json.loads(f.read_text()); d["a look: median km at 72 h and cases, by grid sent"] = out; f.write_text(json.dumps(d, indent=1))
