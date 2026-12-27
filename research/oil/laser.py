"""Test L: the drifters of LASER, winter 2016. The questions were fixed before the data were fetched: docs/experiments/oil-models-plan.md.

    python research/oil/laser.py       # docs/experiments/oil-models-laser.json
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]; sys.path[:0] = [str(ROOT), str(ROOT / "research" / "oil")]
from forcing import filled, metres, steps, to_grid  # noqa: E402
from glad import km  # noqa: E402
from pelagos.drift import LEFT, Film, Thing, drift  # noqa: E402
from pelagos.geo import RegularGrid  # noqa: E402
from pelagos.shore import read  # noqa: E402

OIL = ROOT / "data" / "oil"; T0 = np.datetime64("2016-01-22", "s"); hours = lambda t: (t - T0) / np.timedelta64(1, "h")      # noqa: E731


def cases(kinds):
    at = {}
    for x in open(OIL / "laser.dat"):
        r = x.split()
        if len(r) > 5 and r[0][0] in kinds and r[2][3:5] == "00":
            at[(r[0], int(np.datetime64(f"{r[1]}T{r[2][:2]}", "h").astype(int)))] = (float(r[3]), float(r[4]))
    ids = sorted({k[0] for k in at}); count = lambda h: sum((w, h) in at for w in ids)      # noqa: E731
    day = next(d for d in np.arange(np.datetime64("2016-01-20"), np.datetime64("2016-03-01")) if count(int(d.astype("M8[h]").astype(int))) >= 100); out = []
    for d in day + np.arange(0, 40, 2):
        h = int(d.astype("M8[h]").astype(int)); out += [(d, w, *at[(w, h)], *at[(w, h + 24)], *at[(w, h + 48)], *at[(w, h + 72)]) for w in ids if all((w, h + k) in at for k in range(0, 73, 6))]
    return np.array([r[0] for r in out], "M8[s]"), np.array([r[2:] for r in out], float), len({r[1] for r in out})


def main():
    ax, (u, v) = steps(OIL / "fine2016", "uv"); assert len(ax["time"]) == u.shape[0]; dl = float(np.diff(ax["lon"]).mean()); lat = np.arange(ax["lat"][0], ax["lat"][-1], dl); u, v = (to_grid(ax["lat"], lat, metres(a)) for a in (u, v)); raw = u, v
    u, v = filled(u.copy(), v.copy(), 2); h = hours(ax["time"]); full = Film(h, RegularGrid(float(lat[0]), dl, len(lat), float(ax["lon"][0]), dl, len(ax["lon"])), u, v); a, b = len(lat) // 6, len(ax["lon"]) // 6
    mean = lambda x: x[:, :a * 6, :b * 6].reshape(-1, a, 6, b, 6).mean((2, 4)); thin = Film(h, RegularGrid(full.grid.lat0 + 2.5 * dl, 6 * dl, a, full.grid.lon0 + 2.5 * dl, 6 * dl, b), mean(u), mean(v)); del raw      # noqa: E731
    w = [np.load(OIL / f"era5_2016_{k}.npz") for k in "uv"]; wind = Film(hours(w[0]["time"]), RegularGrid(float(w[0]["lat"][0]), 0.25, len(w[0]["lat"]), float(w[0]["lon"][0]), 0.25, len(w[0]["lon"])), w[0]["x"], w[1]["x"]); land = read(); out = {}
    for name, kinds in (("with drogue (the test)", "LM"), ("without drogue (a look)", "UV")):
        start, p, who = cases(kinds); true = p[:, 2:].reshape(-1, 3, 2); d = {"stay": km(np.repeat(p[:, None, :2], 3, 1), true)}
        for m, c, share in (("0.48 deg", thin, 0.01), ("0.08 deg", full, 0.01), ("0.48 deg, no wind", thin, 0.0), ("wind alone, 1 %", None, 0.01)):
            e = np.full((len(p), 3), np.nan)
            for s in np.unique(start):
                k = start == s; r = drift(p[k, 0], p[k, 1], float(hours(s)), 72, c, wind, Thing("drifter", walk=0.0), windage=share, land=land)
                for j, L in enumerate((24, 48, 72)):
                    e[k, j] = np.where((r.fate == LEFT) & (r.when <= L), np.nan, km(np.stack([r.lat[L], r.lon[L]], 1), true[k, j]))
            d[m] = e
        good = np.all([np.isfinite(x).all(1) for x in d.values()], 0); s = start[good]; d = {k: x[good] for k, x in d.items()}; days = np.unique(s); idx = [np.flatnonzero(s == x) for x in days]; n = len(days); rng = np.random.default_rng(0)
        rows = [np.concatenate([idx[i] for i in q]) for q in (rng.integers(0, n, (4000, int(np.ceil(n / 3)), 1)) + np.arange(3)).reshape(4000, -1)[:, :n] % n]
        def ci(a, b, level):
            x = [np.median(d[a][r, 2]) - np.median(d[b][r, 2]) for r in rows]; return [round(float(v), 2) for v in (np.median(d[a][:, 2]) - np.median(d[b][:, 2]), np.percentile(x, (100 - level) / 2), np.percentile(x, 50 + level / 2))]
        out[name] = {"cases": int(good.sum()), "left out": int((~good).sum()), "starts": n, "first": str(days[0])[:10], "last": str(days[-1])[:10], "drifters": who, "median km": {k: [round(float(v), 1) for v in np.median(x, 0)] for k, x in d.items()},
                     "L1: 0.48 deg minus stay, 72 h, 97.5 %": ci("0.48 deg", "stay", 97.5), "L2: 0.48 deg minus 0.08 deg, 72 h, 97.5 %": ci("0.48 deg", "0.08 deg", 97.5)}
    (ROOT / "docs" / "experiments" / "oil-models-laser.json").write_text(json.dumps(out, indent=1)); print(json.dumps(out, indent=1))


if __name__ == "__main__":
    main()
