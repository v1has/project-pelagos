"""Part E, transport: Adrift against NOAA's drifters that were in the Gulf during the spill. 72 h windows, one after the other.

    python research/audit/transport.py      # docs/experiments/audit-transport.json

Drogued drifters go with the water at 15 m (no wind added); those that lost the drogue get 1 % of the wind, the usual figure for them.
"""

from __future__ import annotations

import csv
import json
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]; sys.path[:0] = [str(ROOT), str(ROOT / "scripts"), str(ROOT / "research" / "audit")]
import check_drift_oil as c  # noqa: E402
from pelagos.drift import Thing, drift  # noqa: E402
from pelagos.shore import read  # noqa: E402

R = list(csv.reader(open(ROOT / "data" / "audit" / "gdp_gulf_2010.csv")))[2:]; q, a = c.films(); land = read(); ids = {}
for r in R:
    ids.setdefault(r[0], []).append((float((np.datetime64(r[1][:-1], "s") - c.T0) / np.timedelta64(1, "h")), float(r[2]), float(r[3]), r[6]))
rows = []
for k, v in ids.items():
    p = {round(x[0], 2): x for x in v}
    for t in sorted(p):
        if rows and rows[-1][0] == k and t < rows[-1][1] + 72 or t + 72 not in p or t < 0:
            continue
        x, y = p[t], p[t + 72]
        if not (-95 < x[2] < -82.6 and x[1] < 30.5):
            continue
        lost = x[3] not in ("", "NaN") and np.datetime64(x[3][:-1], "s") < c.T0 + np.timedelta64(int(t * 3600), "s"); g = drift(np.array([x[1]]), np.array([x[2]]), t, 72, q, a, Thing("d", walk=0.0), windage=0.01 if lost else 0.0, land=land); e = lambda A, B: float(np.hypot((A[0] - B[0]) * 111.195, (A[1] - B[1]) * 111.195 * np.cos(np.radians(27))))      # noqa: E731
        m = (g.lat[-1][0], g.lon[-1][0]); rows.append((k, t, e(m, y[1:3]), e(x[1:3], y[1:3]), lost, float(x[1])))
E = np.array([r[2:4] for r in rows]); n = np.array([r[0] for r in rows]); lost = np.array([r[4] for r in rows]); north = np.array([r[5] for r in rows]) > 27; rng = np.random.default_rng(0); u = np.unique(n); ok = np.isfinite(E).all(1)


def tell(k):
    k = k & ok; w = [np.flatnonzero((n == i) & k) for i in u]; w = [x for x in w if len(x)]; b = [np.median(np.diff(E[np.concatenate([w[j] for j in rng.integers(0, len(w), len(w))])])) for _ in range(5000)] if len(w) > 4 else [np.nan] * 2; m = np.median(E[k], 0) if k.any() else [np.nan] * 2
    return {"windows": int(k.sum()), "drifters": len(w), "km off, Adrift": round(float(m[0]), 1), "km off, staying put (= how far they went)": round(float(m[1]), 1), "staying put minus Adrift, km (95 %, by drifter)": [round(float(x), 1) for x in (np.median(np.diff(E[k])), *np.percentile(b, (2.5, 97.5)))] if k.any() else None}


out = {"all": tell(ok), "drogue on": tell(~lost), "drogue lost": tell(lost), "north of 27 N, nearer the spill": tell(north)}; (ROOT / "docs" / "experiments" / "audit-transport.json").write_text(json.dumps(out, indent=1)); print(json.dumps(out, indent=1))
