"""Where would a spill reach land within three days? Adds the layer "reach" to web/data/layers/.

    python scripts/publish.py site --fetch --out runs/site      # the fields of the public page
    python scripts/build_reach.py                               # about two minutes

From every 0.5 degree cell of sea within 450 km of a coast, 256 paths of oil are followed for 72 hours: 32 on each of eight
days, 1 to 8 January 2022, with the doubt fitted on buoys. The currents are those of the page, 0.24 degrees. The layer holds the share that touches land and the median hour at
which those do.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
from scipy.ndimage import distance_transform_edt

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from pelagos import layers, shore  # noqa: E402
from pelagos.drift import ASHORE, DEG_M, DOUBT, THINGS, drift  # noqa: E402
from pelagos.films import web_film  # noqa: E402
from pelagos.geo import RegularGrid  # noqa: E402

SITE, OUT = ROOT / "runs" / "site" / "artifacts", ROOT / "web" / "data" / "layers"
T0, STEP, EACH, STARTS, HOURS = np.datetime64("2022-01-01T06", "s"), 0.5, 32, tuple(range(0, 169, 24)), 72


def job(a):
    s, part = a
    la, lo = CELLS[0][part], CELLS[1][part]; rng = np.random.default_rng([s, part.start])
    y = np.repeat(la, EACH) + STEP * (rng.random(len(la) * EACH) - 0.5); x = np.repeat(lo, EACH) + STEP * (rng.random(len(la) * EACH) - 0.5)
    r = drift(y, x, s, HOURS, CUR, WIND, THINGS["oil"], doubt=DOUBT, land=LAND, seed=part.start + s)
    wet = (r.when > 0).reshape(-1, EACH); hit = (r.fate == ASHORE).reshape(-1, EACH) & wet
    return s, part, wet.sum(1), hit.sum(1), np.where(hit, r.when.reshape(-1, EACH), np.nan).astype(np.float32)


def main() -> None:
    global CUR, WIND, LAND, CELLS
    LAND = shore.read(); CUR, WIND = web_film(SITE, "hycom", "external", T0, 1), web_film(SITE, "graphcast", "reference", T0, cells=0)
    g = RegularGrid(-90 + STEP / 2, STEP, 360, -180 + STEP / 2, STEP, 720); la, lo = np.meshgrid(g.lats, g.lons, indexing="ij")
    share = LAND.land.reshape(360, 10, 720, 10).mean((1, 3)); u = CUR.at(0.0)(la, lo)[0]
    # distance to a coast, near enough: each band of latitude stretched to its own width
    far = np.full(la.shape, np.inf)
    for r in range(360):
        k = np.cos(np.radians(g.lats[r])); lo0, hi0 = max(0, r - 10), min(360, r + 11)
        far[r] = np.tile(distance_transform_edt(np.tile(share[lo0:hi0] < 0.02, (1, 3)), sampling=(STEP * DEG_M / 1000, STEP * k * DEG_M / 1000))[r - lo0], 1)[720:1440]
    sea = (share < 0.98) & np.isfinite(u) & (far < 450) & (np.abs(la) < 80); CELLS = la[sea], lo[sea]; n = len(CELLS[0]); print(n, "cells", flush=True)
    parts = [slice(i, min(n, i + 3000)) for i in range(0, n, 3000)]; wet, hit, when = np.zeros(n), np.zeros(n), np.full((n, EACH * len(STARTS)), np.nan, np.float32)
    from concurrent.futures import ThreadPoolExecutor
    with ThreadPoolExecutor(4) as pool:
        for s, p, a, b, w in pool.map(job, [(s, p) for s in STARTS for p in parts]):
            wet[p] += a; hit[p] += b; k = STARTS.index(s) * EACH; when[p, k:k + EACH] = w
    chance = np.where(wet >= 40, hit / np.maximum(wet, 1), np.nan)
    with np.errstate(all="ignore"):
        import warnings; warnings.simplefilter("ignore"); hours = np.where(hit >= 8, np.nanmedian(when, 1), np.nan)
    a, b = np.full(la.shape, np.nan), np.full(la.shape, np.nan); a[sea], b[sea] = 100 * chance, np.where(np.isfinite(chance), hours, np.nan)
    ok = np.isfinite(a); area = np.cos(np.radians(la)) * (STEP * DEG_M / 1000) ** 2
    stats = {"paths": EACH * len(STARTS), "hours": float(HOURS), "days": float(len(STARTS)), "cells": int(ok.sum()), "area_even_chance_km2": round(float(area[ok & (a >= 50)].sum()), -3), "within_km": 450.0}
    e = layers.write_layer(OUT, "reach", g, a, b, (0.5, 0.25), kind="derived", title="Paths of this model in January 2022 that touch land within three days",
        source="computed by Pelagos from HYCOM GOFS 3.1 currents, ERA5 wind and the Natural Earth coast",
        note="Of 256 paths from each half degree of sea, 32 on each of eight days in January 2022, the share that touches land within 72 hours. Another season has other winds. "
             "Uses the release-conditioned buoy-error model fitted in January 2022; cells with fewer than 8 beaching paths store missing median hour instead of 0. "
             "Paths of single drops, not amounts of oil and not a map of risk; the engine was tested on drifting buoys. For the oil of 2010 neither it nor NOAA's forecasts could be shown to beat an outline that stays put.",
        valid=["2022-01-01T06:00:00Z", "2022-01-11T06:00:00Z"], names=("chance", "hours"), units=("percent", "h"), stats=stats)
    ix = json.loads((OUT / "index.json").read_text(encoding="utf-8")); ix["layers"] = [x for x in ix["layers"] if x["name"] != "reach"] + [e]
    layers.validate_index(ix); (OUT / "index.json").write_text(json.dumps(ix, separators=(",", ":")), encoding="utf-8", newline="\n"); print(stats, [(v["factor"], v["bytes"]) for v in e["levels"]])


if __name__ == "__main__":
    main()
