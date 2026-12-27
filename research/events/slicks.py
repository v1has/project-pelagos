"""Test N of docs/experiments/events-plan.md: four slicks in the North Sea, 10 June 2015, and four buoys. No tides in the currents.

    python research/events/slicks.py        # docs/experiments/events-slicks.json
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path

import numpy as np
import shapefile

ROOT = Path(__file__).resolve().parents[2]; sys.path.insert(0, str(ROOT))
from pelagos.drift import Film, Thing, drift, fill  # noqa: E402
from pelagos.geo import RegularGrid  # noqa: E402

EV = ROOT / "data" / "events"; T0 = np.datetime64("2015-06-10T00", "s"); H = lambda t: (t - T0) / np.timedelta64(1, "h")      # noqa: E731
km = lambda a, b: 111.195 * float(np.hypot(a[0] - b[0], (a[1] - b[1]) * np.cos(np.radians(a[0]))))      # noqa: E731
STILL = Thing("still", walk=0.0)


def films():
    a, w = np.load(EV / "hycom_2015.npz"), np.load(EV / "era5_2015.npz"); both = [fill(u, v, 3) for u, v in zip(a["u"], a["v"])]
    g = lambda z: RegularGrid(float(z["lat"][0]), float(np.diff(z["lat"]).mean()), len(z["lat"]), float(z["lon"][0]), float(np.diff(z["lon"]).mean()), len(z["lon"]))      # noqa: E731
    return Film(H(a["time"]), g(a), np.stack([b[0] for b in both]), np.stack([b[1] for b in both])), Film(H(w["time"]), g(w), w["u"].astype(float), w["v"].astype(float))


def go(at, t, hours, cur, wind, share):
    """Place after `hours` (a fraction is worked out between whole hours)."""
    r = drift([at[0]], [at[1]], t, int(np.ceil(hours)), cur, wind, STILL, windage=share, seed=1); k = min(int(hours), int(np.ceil(hours)) - 1); f = hours - k
    return tuple(float(x[k, 0] + (x[k + 1, 0] - x[k, 0]) * f) for x in (r.lat, r.lon))


def main():
    cur, wind = films(); calm = Film(cur.hours, cur.grid, cur.u * 0, cur.v * 0); out = {"slicks": {}, "buoys": {}}; ways = lambda s: {"Adrift": (cur, s), "wind only": (calm, s), "current only": (cur, 0.0)}      # noqa: E731
    for oil in ("PO", "E40", "E60", "E80"):
        seen = []
        for f in sorted((EV / "norse").glob(f"{oil}_*.shp")):
            t = re.findall(r"(\d{8}T\d{6})Z", f.name); r = shapefile.Reader(str(f)).record(0).as_dict(); a, b = (np.datetime64(f"{x[:4]}-{x[4:6]}-{x[6:8]}T{x[9:11]}:{x[11:13]}:{x[13:]}", "s") for x in t[:2])
            seen.append((float(H(a) + H(b)) / 2, (r["Lat"], r["Lon"]), r["SHAPE_Area"] / 1e6))
        first = next(i for i, s in enumerate(seen) if s[0] > 5.7); t0, at, _ = seen[first]; t1, end, _ = seen[-1]; d = {"start, h": t0, "start": at, "end": end, "hours": round(t1 - t0, 2), "outlines": len(seen) - first, "km2, first and last": [round(seen[first][2], 2), round(seen[-1][2], 2)], "it moved, km": round(km(at, end), 2)}
        for name, (c, s) in ways(0.03).items():
            d[f"{name}, km off"] = round(km(go(at, t0, t1 - t0, c, wind, s), end), 2)
        path = [km(at, s[1]) for s in seen[first:]]; d["farthest from the start, km"] = round(max(path), 2); d["Adrift, km off at each outline"] = [round(km(go(at, t0, s[0] - t0, cur, wind, 0.03), s[1]), 2) for s in seen[first + 1:]]; d["staying put at each"] = [round(x, 2) for x in path[1:]]
        out["slicks"][oil] = d
    for f in sorted((EV / "norse").glob("ovp_*.csv")):
        rows = [x.split(",") for x in f.read_text(errors="ignore").splitlines()[1:] if x.count(",") > 4]; t = np.array([np.datetime64(f"{r[0].strip()}T{r[1].strip()}", "s") for r in rows]); p = np.array([[float(r[2]), float(r[3])] for r in rows]); o = np.argsort(t); t, p = H(t[o]), p[o]; d = {}
        name = f.name.split("-")[0][4:]; begin = max(6.0, float(np.ceil(t[0]))); at = lambda h: (float(np.interp(h, t, p[:, 0])), float(np.interp(h, t, p[:, 1])))      # noqa: B023, E731
        for L in (24, 48, 72):
            starts = [h for h in np.arange(begin, t[-1] - L, 12) if np.diff(t[(t >= h) & (t <= h + L)]).max(initial=0) < 3]
            if starts:
                d[f"{L} h"] = {"starts": len(starts), "it moved, km": round(float(np.median([km(at(h), at(h + L)) for h in starts])), 1)} | {f"{n}, km off": round(float(np.median([km(go(at(h), h, L, c, wind, s), at(h + L)) for h in starts])), 1) for n, (c, s) in ways(0.01).items()}
        out["buoys"][name] = d
    (ROOT / "docs" / "experiments" / "events-slicks.json").write_text(json.dumps(out, indent=1)); print(json.dumps(out, indent=1))


if __name__ == "__main__":
    main()
