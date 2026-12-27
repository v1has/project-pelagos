"""Cases of pelagos/drift.py that the browser engine must reproduce (scripts/make_js_fixtures.py, web/tests/drift-tests.js)."""

from __future__ import annotations

from dataclasses import asdict

import numpy as np

import coast_cases
from pelagos import shore
from pelagos.drift import DOUBT, THINGS, Film, disc, drift, fill, normals, rank_in, uniform
from pelagos.geo import RegularGrid

GRID = RegularGrid(30.0, 0.5, 25, 350.0, 0.5, 41)          # across the meridian of Greenwich
HOURS, LAND = [0.0, 6.0, 12.0, 18.0, 24.0, 30.0], [35.0, 36.2, -3.6, -2.75]          # lat, lat, lon, lon: what stands for a coast


def fields():
    la, lo = np.meshgrid(GRID.lats, np.arange(GRID.nlon) * 0.5 - 10.0, indexing="ij")
    u = np.stack([0.6 * np.sin(0.7 * la + 0.05 * k) + 0.02 * lo for k in range(6)]); v = np.stack([0.5 * np.cos(0.6 * lo - 0.1 * k) for k in range(6)])
    u[:, 11:14, 18:24] = np.nan; v[:, 11:14, 18:24] = np.nan
    w = np.stack([9.0 * np.cos(0.3 * lo + 0.2 * k) for k in range(6)]), np.stack([6.0 * np.sin(0.4 * la - 0.1 * k) for k in range(6)])
    f = [fill(a, b, 2) for a, b in zip(u, v)]
    return (u, v), Film(np.array(HOURS), GRID, *(np.stack([x[k] for x in f]) for k in (0, 1))), Film(np.array(HOURS), GRID, *w)


def on_land(lat, lon):
    return (lat >= LAND[0]) & (lat <= LAND[1]) & (lon >= LAND[2]) & (lon <= LAND[3])


CASES = {
    "oil with doubt, a coast and a leak": dict(thing="oil", doubt=True, land=True, delay=True, t0=2.0, hours=24, seed=3),
    "raft in a sea held still": dict(thing="raft", frozen=True, t0=9.0, hours=20, seed=8),
    "person, back in time": dict(thing="person", doubt=True, back=True, t0=28.0, hours=24, seed=5),
    "buoy, no wind": dict(thing="buoy", wind=False, t0=0.0, hours=30, seed=1),
    "a share of the wind of one's own": dict(thing="oil", windage=0.05, current=False, t0=0.0, hours=12, seed=1),
    "over the edge of the data": dict(thing="oil", at=[41.8, 9.6], t0=0.0, hours=24, seed=1),
}


def run(c, n=48):
    _, cur, wind = fields(); la, lo = disc(*c.get("at", (35.6, -2.2)), 60.0, n)
    return drift(la, lo, c["t0"], c["hours"], cur if c.get("current", True) else None, wind if c.get("wind", True) else None, THINGS[c["thing"]], doubt=DOUBT if c.get("doubt") else None,
                 land=on_land if c.get("land") else None, frozen=c.get("frozen", False), delay_h=np.arange(n) * 0.4 if c.get("delay") else 0.0, seed=c["seed"], windage=c.get("windage"), back=c.get("back", False))


def fixture() -> dict:
    _, cur, _ = fields(); none = lambda a: [None if not np.isfinite(x) else float(x) for x in np.ravel(a)]      # noqa: E731
    out = {"grid": GRID.to_dict(), "hours": HOURS, "land": LAND, "things": {k: {x: y for x, y in asdict(t).items() if x not in ("name", "source")} for k, t in THINGS.items()}, "doubt": asdict(DOUBT),
           "noise": {"uniform": [float(x) for x in uniform(7, np.arange(6), 3, 1)], "normals": [[float(x) for x in z] for z in normals(7, np.arange(6), 70, 1)]},
           "filled": {"u": none(cur.u[2]), "v": none(cur.v[2])}, "cases": []}
    for name, c in CASES.items():
        r = run(c); m = c["hours"] // 2
        out["cases"].append({"name": name, **c, "n": len(r.fate), "lat": r.lat[-1].tolist(), "lon": r.lon[-1].tolist(), "mid": [r.lat[m].tolist(), r.lon[m].tolist()], "fate": r.fate.tolist(), "when": none(r.when)})
    r = run(dict(thing="oil", doubt=True, t0=0.0, hours=24, seed=2), 200); at = [[35.6, -2.2], [35.9, -2.0], [36.5, -1.0], [34.8, -2.5], [40.0, 3.0]]
    out["crowd"] = {"lat": r.lat[-1].tolist(), "lon": r.lon[-1].tolist(), "at": at, "rank": [rank_in(r.lat[-1], r.lon[-1], p) for p in at]}
    s = shore.read(); places = [[50.0, -5.3], [25.8, -80.15], [19.7, -155.05], [-15.95, -5.7], [35.6, 139.8], [0.0, 0.0], [-20.3, 57.5], [71.2, 179.9], [71.2, -179.6], [30.0, -40.0]]
    out["shore"] = {"places": [{"at": p, "land": bool(s(np.array(p[0]), np.array(p[1]))), "name": s.name(*p)} for p in places], "land": int(s.land.sum()), "coast": int((s.region > 0).sum())}
    out["coasts"] = coast_cases.fixture()
    return out
