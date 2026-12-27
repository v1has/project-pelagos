"""Part A of docs/experiments/audit-plan.md: are the currents and winds that all models were given what we say they are?

    python research/audit/inputs.py doors buoys drifters published coast        # docs/experiments/audit-inputs.json
"""

from __future__ import annotations

import csv
import gzip
import json
import sys
from pathlib import Path

import netCDF4
import numpy as np

ROOT = Path(__file__).resolve().parents[2]; sys.path[:0] = [str(ROOT), str(ROOT / "scripts"), str(ROOT / "research" / "oil")]
AUD, NC, OUT = ROOT / "data" / "audit", ROOT / "data" / "oil" / "nc", ROOT / "docs" / "experiments" / "audit-inputs.json"
E0 = np.datetime64("2000-01-01", "s"); r3 = lambda x: round(float(x), 3)      # noqa: E731


class Field:
    """A NetCDF file as any model would see it: read by the netCDF library, linear in place and time. Written anew, not taken from the code on trial."""

    def __init__(self, name, a, b, level=None):
        with netCDF4.Dataset(NC / f"{name}.nc") as d:
            self.t, self.la, self.lo = (np.asarray(d[k][:], float) for k in ("time", "lat", "lon")); g = lambda k: np.asarray(d[k][:] if level is None else d[k][:, level], np.float32); self.a, self.b = g(a), g(b)      # noqa: E731

    def __call__(self, t, la, lo, a=None, b=None):
        a, b = (self.a if a is None else a), (self.b if b is None else b); t = np.asarray((np.asarray(t, "M8[s]") - E0) / np.timedelta64(1, "s"), float); w = []
        for x, ax in ((t, self.t), (np.asarray(la, float), self.la), (np.asarray(lo, float), self.lo)):
            i = np.clip(np.searchsorted(ax, x, side="right") - 1, 0, len(ax) - 2); f = (x - ax[i]) / (ax[i + 1] - ax[i]); w.append((i, np.where((f >= -1e-6) & (f <= 1 + 1e-6), f, np.nan)))
        out = []
        for z in (a, b):
            s = 0.0
            for p in (0, 1):
                for q in (0, 1):
                    for r in (0, 1):
                        s = s + z[w[0][0] + p, w[1][0] + q, w[2][0] + r] * (w[0][1] if p else 1 - w[0][1]) * (w[1][1] if q else 1 - w[1][1]) * (w[2][1] if r else 1 - w[2][1])
            out.append(s)
        return out


def match(u, v, x, y):
    """Agreement of two sets of vectors: correlation of both parts together, size of the difference, ratio of the speeds."""
    k = np.isfinite(u + v + x + y); u, v, x, y = u[k], v[k], x[k], y[k]; return r3((u * x + v * y).sum() / np.sqrt((u * u + v * v).sum() * (x * x + y * y).sum())), r3(np.sqrt(((u - x) ** 2 + (v - y) ** 2).mean())), r3(np.hypot(u, v).mean() / np.hypot(x, y).mean()), int(k.sum())


def trial(f, t, la, lo, x, y):
    """Our field against measured vectors, as used and spoiled in every way we can think of."""
    out = {"as used: correlation, rms m/s, ratio of speed, cases": match(*f(t, la, lo), x, y)}; u, v = f(t, la, lo); up = lambda a: a[:, ::-1]      # noqa: E731
    out |= {"u and v swapped": match(v, u, x, y)[0], "u turned": match(-u, v, x, y)[0], "v turned": match(u, -v, x, y)[0], "both turned": match(-u, -v, x, y)[0], "north and south turned round": match(*f(t, la, lo, up(f.a), up(f.b)), x, y)[0]}
    by = {h: match(*f(np.asarray(t, "M8[s]") + np.timedelta64(h, "h"), la, lo), x, y)[0] for h in range(-12, 13, 3)}; out["by hours the clock is moved"] = by; best = max(by, key=by.get)
    rest = [out[k] for k in ("u and v swapped", "u turned", "v turned", "both turned", "north and south turned round")]; out["pass"] = bool(out["as used: correlation, rms m/s, ratio of speed, cases"][0] > max(rest) and abs(best) <= 3); out["best clock, h"] = best; return out


def doors():
    out = {}; f = Field("current_coarse_2010", "u", "v")
    for p in sorted((AUD / "ncss").glob("*.nc")):
        with netCDF4.Dataset(p) as d:
            t = E0 + np.timedelta64(round(float(d["time"][0]) * 3600), "s") if "2000-01-01" in d["time"].units else np.datetime64(netCDF4.num2date(d["time"][0], d["time"].units).isoformat()); u, v = (np.ma.filled(np.ma.squeeze(d[k][:]).astype(float), np.nan) for k in ("water_u", "water_v")); la, lo = np.asarray(d["lat"][:], float), np.asarray(d["lon"][:], float); z = np.ravel(d["depth"][:]).tolist() if "depth" in d.variables else None
        L, O = np.meshgrid(la, lo, indexing="ij"); k = np.isfinite(u) & (L < 31) & (O > -94); a, b = f(np.full(k.sum(), t), L[k], O[k]); e = np.maximum(abs(a - u[k]), abs(b - v[k])); dry = ~np.isfinite(u)
        a2, b2 = f(np.full(dry.sum(), t), L[dry], O[dry]); out[p.stem] = {"time in the file": str(t), "depth": z, "sea cells": int(k.sum()), "largest difference, m/s": float(f"{np.nanmax(e):.2g}"), "land cells": int(dry.sum()), "of them given a current by us": round(float((np.hypot(a2, b2) > 0).mean()), 3), "fastest sea, m/s": r3(np.nanmax(np.hypot(u, v)))}
    out["pass"] = all(x["largest difference, m/s"] < 0.001 for x in out.values()); return out


def buoys():
    f = Field("wind_2010", "uw", "vw"); T, A, O, X, Y, out = [], [], [], [], [], {}; at = {"42040": (29.208, -88.226), "42039": (28.788, -86.008), "42036": (28.5, -84.517), "42001": (25.897, -89.668), "42002": (26.091, -93.758), "42003": (25.925, -85.612), "42019": (27.907, -95.352), "42012": (30.065, -87.555)}
    for p in sorted((AUD / "ndbc").glob("*.gz")):
        rows = [x.split() for x in gzip.open(p, "rt") if x[:4] == "2010"]; t = np.array([np.datetime64(f"{r[0]}-{r[1]}-{r[2]}T{r[3]}:{r[4]}", "s") for r in rows]); d, s = (np.array([float(r[i]) for r in rows]) for i in (5, 6)); k = (d < 361) & (s < 90) & (t >= np.datetime64("2010-05-17T12")) & (t <= np.datetime64("2010-07-15T12")); b = p.name[:5]
        x, y = -s[k] * np.sin(np.radians(d[k])), -s[k] * np.cos(np.radians(d[k])); la, lo = (np.full(k.sum(), v) for v in at[b]); out[b] = match(*f(t[k], la, lo), x, y); [q.append(w) for q, w in ((T, t[k]), (A, la), (O, lo), (X, x), (Y, y))]
    return {"note": "buoys measure at 4 to 5 m, ERA5 is for 10 m; direction is where the wind comes from, turned by us; ERA5 took these buoys in", "all": trial(f, *map(np.concatenate, (T, A, O, X, Y))), "each": out}


def drifters():
    R = list(csv.reader(open(AUD / "gdp_gulf_2010.csv")))[2:]; num = lambda s: float(s) if s not in ("", "NaN") else np.nan      # noqa: E731
    t = np.array([np.datetime64(r[1][:-1], "s") for r in R]); la, lo, x, y = (np.array([num(r[i]) for r in R]) for i in (2, 3, 4, 5)); lost = np.array([np.datetime64(r[6][:-1], "s") if r[6] and r[6] != "NaN" else np.datetime64("2100-01-01", "s") for r in R]); on = lost > t
    k = (abs(x) < 5) & (abs(y) < 5) & (lo > -95) & (lo < -82.6) & (la < 30.5) & (t >= np.datetime64("2010-05-17T12")) & (t <= np.datetime64("2010-07-15T12")); out = {"drifters": len({r[0] for r, q in zip(R, k) if q}), "note": "drogued drifters follow the water at 15 m, ours is the surface; the reanalysis did not know them one by one"}
    for name, name2 in (("1/25 deg", "current_coarse_2010"), ("1/100 deg", "current_fine_2010")):
        f = Field(name2, "u", "v"); out[name] = trial(f, t[k], la[k], lo[k], x[k], y[k]); out[name + ", drogue on"] = match(*f(t[k & on], la[k & on], lo[k & on]), x[k & on], y[k & on])
    return out


def published():
    out = {}; W, C, F, S = Field("wind_2010", "uw", "vw"), Field("current_coarse_2010", "u", "v"), Field("current_fine_2010", "u", "v"), Field("waves_2010", "us", "vs"); H = Field("waves_2010", "hs", "tp")
    for name in ("May20", "July2"):
        with netCDF4.Dataset(ROOT / "data" / "oil" / f"shape_Reference_{name}.nc") as d:
            t = np.datetime64("1970-01-01", "s") + np.asarray(d["time"][:]).astype("m8[s]"); g = lambda k: np.ma.filled(d[k][::23].astype(float), np.nan); q = {k: g(k) for k in ("lat", "lon", "z", "x_wind", "y_wind", "x_sea_water_velocity", "y_sea_water_velocity", "sea_surface_wave_stokes_drift_x_velocity", "sea_surface_wave_stokes_drift_y_velocity", "sea_surface_wave_significant_height")}      # noqa: E731
        T = np.broadcast_to(t, q["lat"].shape); k = np.isfinite(q["lat"]) & (q["z"] >= -0.01) & (q["lon"] > -94) & (q["lon"] < -83) & (q["lat"] < 31); g = lambda f, a, b: trial(f, T[k], q["lat"][k], q["lon"][k], q[a][k], q[b][k])      # noqa: E731
        hs = H(T[k], q["lat"][k], q["lon"][k])[0]; ok = np.isfinite(hs) & np.isfinite(q["sea_surface_wave_significant_height"][k])
        out[name] = {"wind": g(W, "x_wind", "y_wind"), "current, 1/25 deg": g(C, "x_sea_water_velocity", "y_sea_water_velocity"), "current, 1/100 deg": g(F, "x_sea_water_velocity", "y_sea_water_velocity"), "Stokes drift": g(S, "sea_surface_wave_stokes_drift_x_velocity", "sea_surface_wave_stokes_drift_y_velocity"),
                     "wave height, correlation and ratio": [r3(np.corrcoef(hs[ok], q["sea_surface_wave_significant_height"][k][ok])[0, 1]) if ok.sum() > 9 and np.std(q["sea_surface_wave_significant_height"][k][ok]) > 0 else None, r3(hs[ok].mean() / max(1e-9, q["sea_surface_wave_significant_height"][k][ok].mean()))]}
    return out


def coast():
    """Particles of the old Adrift runs in cells where the model of the sea had no value. A place counts if any of the four values around it was made up."""
    import check_drift_oil as c
    ax = np.load(ROOT / "data" / "gulf2010" / "axes.npz"); f = sorted((ROOT / "data" / "gulf2010").glob("uv_*.npz")); sea = np.load(f[0])["u"][0] > -30000
    from pelagos.drift import fill
    g = np.where(sea, 0.0, np.nan); near = np.isfinite(fill(g, g, 3)[0]); S = np.load(ROOT / "data" / "oil" / "starts.npz"); n = {"all sea": 0, "partly carried on": 0, "partly zero": 0}; land = c.read(); wet_zero = 0; total = 0
    la0, lo0, dy, dx = float(ax["lat"][0]), float(ax["lon"][0]), float(np.diff(ax["lat"]).mean()), float(np.diff(ax["lon"]).mean()); w = {}
    for i, day in enumerate(S["day"]):
        z = np.load(ROOT / "data" / "oil" / "runs" / "adrift-O-A" / f"{day}.npz")
        for L in (24, 48, 72):
            on = z[f"on{L}"]; r, q = np.floor((z[f"lat{L}"][on] - la0) / dy).astype(int), np.floor((z[f"lon{L}"][on] - lo0) / dx).astype(int); a = np.stack([sea[r + p, q + s] for p in (0, 1) for s in (0, 1)]).all(0); b = np.stack([near[r + p, q + s] for p in (0, 1) for s in (0, 1)]).all(0); n["all sea"] += int(a.sum()); n["partly carried on"] += int((b & ~a).sum()); n["partly zero"] += int((~b).sum())
    t = sum(n.values()); return {k: round(v / t, 4) for k, v in n.items()} | {"particle positions": t, "how": "afloat at 24, 48 and 72 h, 52 starts"}


if __name__ == "__main__":
    for x in sys.argv[1:]:
        got = globals()[x](); d = json.loads(OUT.read_text()) if OUT.exists() else {}; d[x] = got; OUT.write_text(json.dumps(d, indent=1)); print("==", x, json.dumps(got, indent=None)[:3300], flush=True)
