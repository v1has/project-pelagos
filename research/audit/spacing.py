"""Did the first-gap spacing in compare.film matter? Adrift on the 2012 drifters (GLAD), before and after the repair. docs/experiments/audit-spacing.json"""
import json
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]; sys.path[:0] = [str(ROOT), str(ROOT / "scripts"), str(ROOT / "research" / "oil")]
import glad as g  # noqa: E402
from compare import film  # noqa: E402
from pelagos.drift import LEFT, Thing, drift  # noqa: E402
from pelagos.shore import read  # noqa: E402

start, p = g.cases(); wind, land, out = film("wind_2012", "uw", "vw"), read(), {}
for sea in ("coarse", "fine"):
    cur = film(f"current_{sea}_2012", "u", "v"); new = np.full((len(p), 2), np.nan)
    for s in np.unique(start):
        k = start == s; r = drift(p[k, 0], p[k, 1], float((s - np.datetime64("2010-05-17", "s")) / np.timedelta64(1, "h")), 72, cur, wind, Thing("drifter", walk=0.0), windage=0.0, land=land); ok = ~((r.fate == LEFT) & (r.when <= 72)); new[k] = np.stack([np.where(ok, r.lat[72], np.nan), np.where(ok, r.lon[72], np.nan)], 1)
    old = np.load(g.OUT / f"adrift-current-{sea}.npy")[:, 2]; far = lambda a, b: np.hypot((a[:, 0] - b[:, 0]) * 111.195, (a[:, 1] - b[:, 1]) * 111.195 * np.cos(np.radians(b[:, 0]))); e0, e1 = far(old, p[:, 6:8]), far(new, p[:, 6:8]); d = far(new, old)      # noqa: E731
    out[sea] = {"cases": int(np.isfinite(e0 + e1).sum()), "km off after 72 h, median: before, after": [round(float(np.nanmedian(x)), 2) for x in (e0, e1)], "same drifter moved by the repair, km, median and 95 %": [round(float(x), 2) for x in np.nanpercentile(d, (50, 95))]}
(ROOT / "docs" / "experiments" / "audit-spacing.json").write_text(json.dumps(out, indent=1)); print(json.dumps(out))
