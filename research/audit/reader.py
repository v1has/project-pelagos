"""Audit A5 and B in OpenDrift's environment: our reader against OpenDrift's own, and 15 minutes against one hour.

    python research/audit/reader.py values                 # 2000 places, hours and depths
    python research/audit/reader.py runs <case> <day no.>  # data/audit/runs/<case>/<day>.npz ; cases: hour, quarter, own-hour, own-rk-hour, old-hour (our reader as it was before 27 December), hour-seed (other random numbers: what counts as no difference)
"""

from __future__ import annotations

import json
import logging
import sys
import time
from datetime import datetime, timedelta
from pathlib import Path

import netCDF4
import numpy as np

ROOT = Path(__file__).resolve().parents[2]; sys.path[:0] = [str(ROOT / "research" / "oil")]
import run_openoil as R  # noqa: E402

AUD = ROOT / "data" / "audit"; OUT = ROOT / "docs" / "experiments" / "audit-reader.json"; FILE = AUD / "sea_with_depth.nc"


def file():
    """One CF file with depth: 0 m from the 1/25 deg surface, the rest from the deep file, on the deep file's own places and hours."""
    if FILE.exists():
        return
    e = R.Even("coarse"); t, la, lo, _ = e.f[("deep_2010", "u")]; X, Y = np.meshgrid(lo, la); part = FILE.with_suffix(".part")
    with netCDF4.Dataset(part, "w") as d:
        d.Conventions = "CF-1.7"
        for k, v, at in (("time", t, dict(units="seconds since 2000-01-01 00:00:00", standard_name="time")), ("depth", np.append(0.0, e.z), dict(units="m", positive="down", standard_name="depth", axis="Z")), ("lat", la, dict(units="degrees_north", standard_name="latitude", axis="Y")), ("lon", lo, dict(units="degrees_east", standard_name="longitude", axis="X"))):
            d.createDimension(k, len(v)); q = d.createVariable(k, "f8", (k,)); q.setncatts(at); q[:] = v
        for k, name in (("u", "x_sea_water_velocity"), ("v", "y_sea_water_velocity")):
            q = d.createVariable(k, "f4", ("time", "depth", "lat", "lon")); q.standard_name = name; q.units = "m s-1"; deep = e.f[("deep_2010", k)][3]
            for i, s in enumerate(t):
                q[i, 0] = e.look((e.cur, k), X.ravel(), Y.ravel(), s).reshape(X.shape); q[i, 1:] = deep[i]
    part.rename(FILE)


def ours():
    """Our reader, made to read exactly that file."""
    e = R.Even("coarse")
    with netCDF4.Dataset(FILE) as d:
        t, la, lo, z = (np.asarray(d[k][:], float) for k in ("time", "lat", "lon", "depth"))
        for k in "uv":
            a = np.asarray(d[k][:], np.float32); e.f[(e.cur, k)] = (t, la, lo, a[:, 0]); e.f[("deep_2010", k)] = (t, la, lo, a[:, 1:])
    e.z = z[1:]; e.xmin, e.xmax, e.ymin, e.ymax = lo[0], lo[-1], la[0], la[-1]; return e


def values():
    file(); a, b = ours(), R.reader_netCDF_CF_generic.Reader(str(FILE)); rng = np.random.default_rng(0); keys = ["x_sea_water_velocity", "y_sea_water_velocity"]; out = {}
    for name, deepest in (("surface", 0.0), ("0 to 40 m", 40.0)):
        gap = []
        for _ in range(40):
            t = datetime(2010, 5, 18) + timedelta(minutes=int(rng.integers(0, 57 * 1440))); n = 50; x, y, z = rng.uniform(-93, -84, n), rng.uniform(25, 30, n), -rng.uniform(0, 1, n) * deepest
            p = a.get_variables(keys, t, x, y, z); q, _ = b.get_variables_interpolated(keys, profiles=None, time=t, lon=x, lat=y, z=z); gap.append(np.hypot(p[keys[0]] - np.ma.filled(q[keys[0]], np.nan), p[keys[1]] - np.ma.filled(q[keys[1]], np.nan)))
        g = np.concatenate(gap); out[name] = {"places": len(g), "without a value in OpenDrift's": int(np.isnan(g).sum()), "difference m/s, median, 99 %, largest": [float(f"{v:.2g}") for v in np.nanpercentile(g, (50, 99, 100))]}
    out["layers of the file, m"] = b.z.tolist(); return out


def runs(case, i):
    """As made (O-C) on this one sea. own: with OpenDrift's reader for the current in place of ours. quarter: steps of 15 minutes."""
    logging.disable(logging.CRITICAL); f = AUD / "runs" / f"openoil-{case}" / f"{i}.npz"
    if f.exists():
        return
    file(); S = np.load(R.OIL / "starts.npz"); c = R.CASES["O-C"]; e = ours()
    if case.startswith("old"):
        e.f = {k: (t, a[0] + (a[1] - a[0]) * np.arange(len(a)), o[0] + (o[1] - o[0]) * np.arange(len(o)), v) for k, (t, a, o, v) in e.f.items()}
    wind = R.reader_netCDF_CF_generic.Reader(str(R.NC / "wind_2010.nc")); t0 = time.time(); o = R.OpenOil(loglevel=50, weathering_model="noaa", seed=6 if "seed" in case else 0)
    if case.startswith("own"):
        o.add_reader([R.reader_netCDF_CF_generic.Reader(str(FILE))])
    o.add_reader([wind, e])
    for k, v in (("environment:constant:horizontal_diffusivity", 0.0), ("general:use_auto_landmask", False), ("drift:advection_scheme", "euler" if "rk" not in case else "runge-kutta"), ("drift:stokes_drift", True), ("drift:vertical_mixing", True), ("drift:max_speed", 4), ("general:coastline_action", "stranding"), ("seed:ocean_only", False), ("processes:dispersion", True), ("processes:evaporation", True), ("processes:emulsification", True), ("vertical_mixing:timestep", 60.0)):
        o.set_config(k, v)
    start = datetime.fromisoformat(str(S["day"][i])) + timedelta(hours=18); wait = np.ceil(S["wait"]); k2 = np.arange(len(wait)) % 2 == 0
    for w in np.unique(wait):
        k = (wait == w) & k2; o.seed_elements(lon=S["lon"][i][k], lat=S["lat"][i][k], z=0.0, time=start + timedelta(hours=float(w)), number=int(k.sum()), wind_drift_factor=c["wind"], oil_type=R.LLS, m3_per_hour=float(k.sum()) * 2 * 48730 / 4000, radius=0)
    o.run(time_step=900 if "quarter" in case else 3600, time_step_output=3600, end_time=start + timedelta(hours=72), export_variables=["mass_oil", "z"]); r = o.result; g = lambda k: np.asarray(r[k].values, float)[:, 72]      # noqa: E731
    f.parent.mkdir(parents=True, exist_ok=True); np.savez_compressed(f, day=str(S["day"][i]), lat72=g("lat"), lon72=g("lon"), z72=g("z"), mass72=g("mass_oil"), on72=np.isfinite(g("lat")) & (g("status") == o.status_categories.index("active")), seconds=time.time() - t0); print(case, i, round(time.time() - t0, 1))


if __name__ == "__main__":
    if sys.argv[1] == "values":
        d = json.loads(OUT.read_text()) if OUT.exists() else {}; d["values"] = values(); OUT.write_text(json.dumps(d, indent=1)); print(json.dumps(d["values"], indent=1))
    else:
        for i in sys.argv[3:]:
            runs(sys.argv[2], int(i))
