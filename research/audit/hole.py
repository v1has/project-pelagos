"""Part H of docs/experiments/audit-plan.md: the run Hole et al. (2019) published, taken apart step by step and then run again.

    python research/audit/hole.py            # in OpenDrift's environment; docs/experiments/audit-hole.json
"""

from __future__ import annotations

import json
import logging
import sys
from datetime import datetime, timedelta
from pathlib import Path

import netCDF4
import numpy as np
from scipy.interpolate import griddata

ROOT = Path(__file__).resolve().parents[2]; OIL, AUD = ROOT / "data" / "oil", ROOT / "data" / "audit"; OUT = ROOT / "docs" / "experiments" / "audit-hole.json"
KY = 111195.0; r3 = lambda x: round(float(x), 3)      # noqa: E731


def load(name):
    with netCDF4.Dataset(OIL / f"shape_Reference_{name}.nc") as d:
        g = lambda k: np.ma.filled(d[k][:].astype(np.float64), np.nan)      # noqa: E731
        return np.asarray(d["time"][:], float), {k: g(k) for k in ("lat", "lon", "z", "status", "x_wind", "y_wind", "x_sea_water_velocity", "y_sea_water_velocity", "wind_drift_factor", "sea_surface_wave_significant_height")}


def steps(t, x):
    """H1: does the recorded forcing explain the recorded movement? The forcing of a record against the step before and the step after it."""
    la, lo = x["lat"], x["lon"]; s = t[1] - t[0]; top = (x["z"][:, :-1] >= -0.01) & (x["z"][:, 1:] >= -0.01) & (x["status"][:, 1:] == 0); dx = np.diff(lo, axis=1) * KY * np.cos(np.radians(la[:, :-1])) / s; dy = np.diff(la, axis=1) * KY / s; out = {}
    for n, j in (("forcing written with the place it moves from", slice(None, -1)), ("forcing written with the place it moved to", slice(1, None))):
        u, v, a, b = (x[k][:, j] for k in ("x_sea_water_velocity", "y_sea_water_velocity", "x_wind", "y_wind")); ok = top & np.isfinite(dx + dy + u + v + a + b) & (np.hypot(dx, dy) > 1e-6); A = np.stack([np.append(u[ok], v[ok]), np.append(a[ok], b[ok])], 1); y = np.append(dx[ok], dy[ok]); q, *_ = np.linalg.lstsq(A, y, rcond=None); e = y - A @ q
        out[n] = {"steps": int(ok.sum()), "times the current": r3(q[0]), "times the wind": r3(q[1]), "left over, rms m/s": r3(e.std()), "movement, rms m/s": r3(np.sqrt((y ** 2).mean()))}
    w = x["x_wind"][np.isfinite(x["x_wind"])]; every = np.nanmean(x["x_wind"], 0)
    out["wind in the file, eastward"] = {"mean m/s": r3(w.mean()), "spread m/s": r3(w.std()), "largest mean over all particles at one time, m/s": r3(np.abs(every).max()), "neighbours alike (correlation of particles next in the list)": r3(np.corrcoef(*(lambda p, q: (p[np.isfinite(p + q)], q[np.isfinite(p + q)]))(x["x_wind"][:-1].ravel(), x["x_wind"][1:].ravel()))[0, 1])}
    return out


def again(t, x):
    """H2: OpenOil 1.14 from their start, on their currents: the values their particles wrote down, laid on a grid at each time."""
    from opendrift.models.openoil import OpenOil
    from opendrift.readers import reader_netCDF_CF_generic
    la, lo = np.arange(26, 30.51, 0.04), np.arange(-92, -84.4, 0.04); X, Y = np.meshgrid(lo, la); f = AUD / "hole_field.nc"; part = f.with_suffix(".part"); top = (x["z"] >= -0.01) & np.isfinite(x["x_sea_water_velocity"])
    with netCDF4.Dataset(part, "w") as d:
        d.Conventions = "CF-1.7"
        for k, v, at in (("time", t, dict(units="seconds since 1970-01-01 00:00:00", standard_name="time")), ("lat", la, dict(units="degrees_north", standard_name="latitude", axis="Y")), ("lon", lo, dict(units="degrees_east", standard_name="longitude", axis="X"))):
            d.createDimension(k, len(v)); q = d.createVariable(k, "f8", (k,)); q.setncatts(at); q[:] = v
        for k, name in (("u", "x_sea_water_velocity"), ("v", "y_sea_water_velocity")):
            q = d.createVariable(k, "f4", ("time", "lat", "lon")); q.standard_name = name; q.units = "m s-1"
            for i in range(len(t)):
                # the noise of 0.1 m/s that their run added is averaged out in cells of 0.04 degrees
                m = top[:, i]; r, c = np.round((x["lat"][m, i] - la[0]) / 0.04).astype(int), np.round((x["lon"][m, i] - lo[0]) / 0.04).astype(int); ok = (r >= 0) & (r < len(la)) & (c >= 0) & (c < len(lo)); j = r[ok] * len(lo) + c[ok]; n = np.bincount(j, minlength=X.size); s = np.bincount(j, x[name][m, i][ok], X.size); w = n > 0
                z = griddata((X.ravel()[w], Y.ravel()[w]), s[w] / n[w], (X, Y), "linear"); z = np.where(np.isfinite(z), z, griddata((X.ravel()[w], Y.ravel()[w]), s[w] / n[w], (X, Y), "nearest")); q[i] = z
    part.replace(f); logging.disable(logging.CRITICAL); rng = np.random.default_rng(3); first = np.flatnonzero(top[:, 0]); pick = np.sort(rng.choice(first, 4000, replace=False)); start = datetime(1970, 1, 1) + timedelta(seconds=t[0]); out = {}; end = int((t[-1] - t[0]) / 3600)
    for name, step, noise in (("their step (6 h) and noise", 21600, 0.1), ("one hour, no noise", 3600, 0.0)):
        np.random.seed(5); o = OpenOil(loglevel=50, weathering_model="noaa"); o.add_reader(reader_netCDF_CF_generic.Reader(str(f)))
        for k, v in (("environment:constant:x_wind", 0), ("environment:constant:y_wind", 0), ("environment:constant:land_binary_mask", 0), ("environment:constant:horizontal_diffusivity", 0.0), ("drift:advection_scheme", "euler"), ("drift:stokes_drift", False), ("drift:vertical_mixing", False), ("drift:current_uncertainty", noise), ("drift:wind_uncertainty", noise), ("general:use_auto_landmask", False), ("seed:ocean_only", False)):
            o.set_config(k, v)
        o.seed_elements(lon=x["lon"][pick, 0], lat=x["lat"][pick, 0], z=0.0, time=start, number=len(pick), wind_drift_factor=0.03, oil_type="GENERIC LIGHT CRUDE", radius=0)
        o.run(time_step=step, time_step_output=21600, end_time=start + timedelta(hours=end)); La, Lo = (np.asarray(o.result[k].values) for k in ("lat", "lon")); res = {}
        for h in (24, 72, end):
            j = h // 6; k = np.isfinite(La[:, j]) & np.isfinite(x["lat"][pick, j]) & (x["status"][pick, j] == 0); p = np.array([La[k, j].mean(), Lo[k, j].mean()]); q = np.array([x["lat"][pick[k], j].mean(), x["lon"][pick[k], j].mean()]); b = np.array([x["lat"][pick[k], 0].mean(), x["lon"][pick[k], 0].mean()]); km = lambda d: float(np.hypot(d[0] * 111.195, d[1] * 97.5))      # noqa: E731
            gone = np.hypot((x["lat"][pick[k], j] - x["lat"][pick[k], 0]) * 111.195, (x["lon"][pick[k], j] - x["lon"][pick[k], 0]) * 97.5); each = np.hypot((La[k, j] - x["lat"][pick[k], j]) * 111.195, (Lo[k, j] - x["lon"][pick[k], j]) * 97.5); G = lambda a, b: np.histogram2d(a, b, (np.arange(26, 31, .05), np.arange(-92, -84, .05)))[0] > 0      # noqa: E731
            A, B = G(La[k, j], Lo[k, j]), G(x["lat"][pick[k], j], x["lon"][pick[k], j]); res[f"{h} h"] = {"particles": int(k.sum()), "their middle moved, km": round(km(q - b), 1), "our middle from theirs, km": round(km(p - q), 1), "their particles went, km, median": round(float(np.median(gone)), 1), "same particle apart, km, median": round(float(np.median(each)), 1), "overlap of the two slicks, 0.05 deg": r3((A & B).sum() / (A | B).sum())}
        out[name] = res
    return out


if __name__ == "__main__":
    d = {}
    for n in ("May20", "July2"):
        t, x = load(n); d[n] = {"H1": steps(t, x)}
        if n == "May20":
            d[n]["H2"] = again(t, x)
        print(json.dumps(d[n], indent=1), flush=True); OUT.write_text(json.dumps(d, indent=1))
