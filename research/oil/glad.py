"""Test G: 297 drifters of the GLAD experiment (2012), which no model here has seen. Plan: docs/experiments/oil-models-plan.md.

    python research/oil/glad.py prepare                 # project environment
    python research/oil/glad.py adrift coarse|fine      # project environment
    python research/oil/glad.py gnome coarse|fine       # PyGNOME's environment
    python research/oil/glad.py opendrift coarse|fine   # OpenDrift's environment
    python research/oil/glad.py score                   # project environment; docs/experiments/oil-models-glad.json
"""

from __future__ import annotations

import json
import sys
import warnings
from datetime import timedelta
from pathlib import Path

import numpy as np

warnings.filterwarnings("ignore")
ROOT = Path(__file__).resolve().parents[2]; OIL = ROOT / "data" / "oil"; NC = OIL / "nc"; OUT = OIL / "glad"; LEADS = (24, 48, 72)
FIRST, LAST = np.datetime64("2012-07-28T00", "s"), np.datetime64("2012-09-04T00", "s")


def prepare():
    rows = [x.split() for x in open(OIL / "GLAD_15min_filtered.dat") if x.startswith("CARTHE")]
    who = np.array([r[0] for r in rows]); t = np.array([r[1] + "T" + r[2][:5] for r in rows], "M8[m]").astype("M8[s]"); la, lo = (np.array([float(r[k]) for r in rows]) for k in (3, 4))
    full = t == t.astype("M8[h]"); at = {}
    for w, x, a, b in zip(who[full], t[full], la[full], lo[full]):
        at[(w, int(x.astype("M8[h]").astype(int)))] = (a, b)
    ids = sorted(set(who)); out = []
    for s in np.arange(FIRST, LAST + np.timedelta64(1, "s"), np.timedelta64(2, "D")):
        h = int(s.astype("M8[h]").astype(int))
        for w in ids:
            p = [at.get((w, h + L)) for L in (0, *LEADS)]
            if all(p) and all((w, h + k) in at for k in range(0, 73, 6)):
                out.append((s, w, *np.ravel(p)))
    a = np.array([r[2:] for r in out], float); OUT.mkdir(parents=True, exist_ok=True)
    np.savez(OUT / "cases.npz", start=np.array([r[0] for r in out]), who=np.array([r[1] for r in out]), place=a); print(len(out), "cases,", len({r[0] for r in out}), "starts,", len({r[1] for r in out}), "drifters")


def cases():
    d = np.load(OUT / "cases.npz"); return d["start"], d["place"]


def adrift(sea):
    sys.path[:0] = [str(ROOT), str(ROOT / "research" / "oil")]
    from compare import film
    from pelagos.drift import LEFT, Film, Thing, drift
    from pelagos.shore import read
    cur, wind, stokes, land = film(f"current_{sea}_2012", "u", "v"), film("wind_2012", "uw", "vw"), film("waves_2012", "us", "vs"), read(); start, p = cases(); T0 = np.datetime64("2010-05-17", "s")
    LA, LO = np.meshgrid(cur.grid.lat0 + cur.grid.dlat * np.arange(cur.grid.nlat), cur.grid.lon0 + cur.grid.dlon * np.arange(cur.grid.nlon), indexing="ij"); u, v = cur.u.copy(), cur.v.copy()
    for k, h in enumerate(cur.hours):
        a, b = stokes.at(h)(LA, LO); u[k] += np.nan_to_num(a); v[k] += np.nan_to_num(b)
    for name, c, a in (("current", cur, 0.0), ("wind1", cur, 0.01), ("stokes", Film(cur.hours, cur.grid, u, v), 0.0)):
        got = np.full((len(p), 3, 2), np.nan)
        for s in np.unique(start):
            k = start == s; r = drift(p[k, 0], p[k, 1], float((s - T0) / np.timedelta64(1, "h")), 72, c, wind, Thing("drifter", walk=0.0), windage=a, land=land)
            for j, L in enumerate(LEADS):
                ok = ~((r.fate == LEFT) & (r.when <= L)); got[k, j] = np.stack([np.where(ok, r.lat[L], np.nan), np.where(ok, r.lon[L], np.nan)], 1)
        np.save(OUT / f"adrift-{name}-{sea}.npy", got)


def gnome(sea):
    import gnome.scripting as gs
    from gnome.environment import GridCurrent, GridWind
    from gnome.spills import NonWeatheringSubstance
    from gnome.spills.release import Release
    from gnome.spills.spill import Spill
    sys.path.insert(0, str(ROOT / "research" / "oil")); from run_gnome import coast
    cur, wind = GridCurrent.from_netCDF(str(NC / f"current_{sea}_2012.nc"), varnames=["u", "v"]), GridWind.from_netCDF(str(NC / "wind_2012.nc"), varnames=["uw", "vw"]); start, p = cases(); got = np.full((len(p), 3, 2), np.nan)
    for s in np.unique(start):
        k = np.flatnonzero(start == s); t = s.astype("M8[s]").item(); m = gs.Model(start_time=t, duration=timedelta(hours=72), time_step=3600, map=coast(-1.0), uncertain=False)
        m.spills += Spill(release=Release(release_time=t, custom_positions=np.column_stack([p[k, 1], p[k, 0], 0 * k]), num_elements=len(k)), substance=NonWeatheringSubstance(windage_range=(0.01, 0.01), windage_persist=-1))
        m.movers += gs.CurrentMover(current=cur, default_num_method="RK2"); m.movers += gs.WindMover(wind=wind)
        for step in range(73):
            m.step()
            if step in LEADS:
                x = m.get_spill_property("positions"); assert len(x) == len(k); got[k, LEADS.index(step)] = x[:, 1::-1]
    np.save(OUT / f"gnome-wind1-{sea}.npy", got)


def opendrift(sea):
    import logging
    from opendrift.models.oceandrift import OceanDrift
    from opendrift.readers import reader_netCDF_CF_generic as R
    sys.path.insert(0, str(ROOT / "research" / "oil")); from run_openoil import Even
    class Coast(Even):                                                                       # only the land of that reader
        def __init__(self):
            super().__init__("coarse", deep=False, waves=False); self.variables = ["land_binary_mask"]
            self.start_time = self.end_time = self.time_step = None; self.always_valid = True
    r = [R.Reader(str(NC / f"current_{sea}_2012.nc")), R.Reader(str(NC / "wind_2012.nc")), Coast()]; start, p = cases(); got = np.full((len(p), 3, 2), np.nan); logging.disable(logging.CRITICAL)
    for s in np.unique(start):
        k = np.flatnonzero(start == s); t = s.astype("M8[s]").item(); o = OceanDrift(loglevel=50); [o.add_reader(x) for x in r]
        for a, b in (("drift:advection_scheme", "runge-kutta"), ("drift:stokes_drift", False), ("drift:vertical_mixing", False), ("drift:vertical_advection", False), ("general:use_auto_landmask", False), ("seed:ocean_only", False), ("drift:max_speed", 4)):
            o.set_config(a, b)
        o.seed_elements(lon=p[k, 1], lat=p[k, 0], z=0.0, time=t, wind_drift_factor=0.01); o.run(time_step=3600, time_step_output=3600, end_time=t + timedelta(hours=72)); q = o.result.ffill("time")
        for j, L in enumerate(LEADS):
            got[k, j] = np.stack([q.lat.values[:, L], q.lon.values[:, L]], 1)
    np.save(OUT / f"opendrift-wind1-{sea}.npy", got)


def km(a, b):
    r = np.radians; return 2 * 6371.0 * np.arcsin(np.sqrt(np.sin(r(a[..., 0] - b[..., 0]) / 2) ** 2 + np.cos(r(a[..., 0])) * np.cos(r(b[..., 0])) * np.sin(r(a[..., 1] - b[..., 1]) / 2) ** 2))


def score():
    start, p = cases(); true = p[:, 2:].reshape(-1, 3, 2); here = np.repeat(p[:, None, :2], 3, 1); f = {"stay": here} | {x.stem: np.load(x) for x in sorted(OUT.glob("*.npy"))}
    good = np.all([np.isfinite(v).all((1, 2)) for v in f.values()], 0); d = {k: km(v, true)[good] for k, v in f.items()}; s = start[good]; days = np.unique(s); isaac = (s >= np.datetime64("2012-08-24")) & (s <= np.datetime64("2012-08-31"))
    idx = [np.flatnonzero(s == x) for x in days]; rng = np.random.default_rng(0); m = len(days); pick = (rng.integers(0, m, (4000, int(np.ceil(m / 3)), 1)) + np.arange(3)).reshape(4000, -1)[:, :m] % m; rows = [np.concatenate([idx[i] for i in q]) for q in pick]
    def ci(a, b, L):
        x = [np.median(d[a][r, L]) - np.median(d[b][r, L]) for r in rows]; return [round(float(v), 2) for v in (np.median(d[a][:, L]) - np.median(d[b][:, L]), *np.percentile(x, (2.5, 97.5)))]
    out = {"cases": int(good.sum()), "left out, a model has no place for them": int((~good).sum()), "starts": m, "drifters": len(set(np.load(OUT / "cases.npz")["who"][good])),
           "median km": {k: {f"{L} h": round(float(np.median(v[:, j])), 1) for j, L in enumerate(LEADS)} for k, v in d.items()},
           "median km at 72 h, without the starts of 24-31 August (Isaac)": {k: round(float(np.median(v[~isaac, 2])), 1) for k, v in d.items()}, "and only those": {k: round(float(np.median(v[isaac, 2])), 1) for k, v in d.items()},
           "difference of medians at 72 h, km, 95 %": {f"{a} minus {b}": ci(a, b, 2) for a, b in (("adrift-wind1-fine", "adrift-wind1-coarse"), ("adrift-wind1-coarse", "stay"), ("adrift-wind1-fine", "stay"), ("adrift-stokes-coarse", "adrift-current-coarse"), ("adrift-stokes-fine", "adrift-current-fine"), ("adrift-wind1-coarse", "adrift-current-coarse")) if a in d and b in d},
           "same drifter in two engines, km at 72 h [50, 95 %]": {f"{a} - {b}": [round(float(v), 2) for v in np.percentile(km(f[a][good][:, 2], f[b][good][:, 2]), (50, 95))] for sea in ("coarse", "fine") for a, b in ((f"adrift-wind1-{sea}", f"gnome-wind1-{sea}"), (f"adrift-wind1-{sea}", f"opendrift-wind1-{sea}")) if a in f and b in f}}
    (ROOT / "docs" / "experiments" / "oil-models-glad.json").write_text(json.dumps(out, indent=1)); print(json.dumps(out, indent=1))


if __name__ == "__main__":
    globals()[sys.argv[1]](*sys.argv[2:])
