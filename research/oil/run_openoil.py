"""Run OpenOil (the real package, OpenDrift 1.14) on the shared inputs. Runs in its own environment, see README.md.

    python research/oil/run_openoil.py O-A O-C ...        # all 48 days; data/oil/runs/openoil-<case>/<day>.npz
    python research/oil/run_openoil.py O-C --days 3       # a few days, to try it
"""

from __future__ import annotations

import argparse
import json
import logging
import os
import sys
import time
import warnings
from concurrent.futures import ProcessPoolExecutor
from datetime import datetime, timedelta
from pathlib import Path

import netCDF4
import numpy as np

warnings.filterwarnings("ignore")
from opendrift.models.openoil import OpenOil  # noqa: E402
from opendrift.readers import reader_netCDF_CF_generic  # noqa: E402
from opendrift.readers.basereader.continuous import ContinuousReader  # noqa: E402

OIL = Path(__file__).resolve().parents[2] / "data" / "oil"; NC = OIL / "nc"
STARTS, RUNS = Path(os.environ.get("PELAGOS_STARTS", OIL / "starts.npz")), Path(os.environ.get("PELAGOS_RUNS", OIL / "runs"))      # other starts and hours: research/events/dwh_starts.py
LLS, HEAVY = "LIGHT LOUISIANNA SWEET, BP", "IFO 300"
SAME = {"wind": 0.03, "stokes": False, "mixing": False, "weather": False, "walk": 10.0, "scheme": "runge-kutta", "doubt": False, "deep": False}
MADE = {"wind": 0.02, "stokes": True, "mixing": True, "weather": True, "walk": 0.0, "scheme": "euler", "doubt": True, "deep": True}
CASES = {"O-A": SAME | {"sea": "coarse"}, "O-A-still": SAME | {"sea": "coarse", "walk": 0.0}, "O-A-fine": SAME | {"sea": "fine"}, "O-B": MADE | {"sea": "coarse"}, "O-C": MADE | {"sea": "fine"}}
C = CASES["O-C"]
CASES |= {"D-no-stokes": C | {"stokes": False}, "D-wind3": C | {"stokes": False, "wind": 0.03}, "D-no-mixing": C | {"mixing": False}, "D-no-weather": C | {"weather": False},
          "D-no-well": C | {"well": 0.0}, "D-more-well": C | {"well": 25380 / 14619}, "D-heavy": C | {"oil": "heavy"}, "D-walk10": C | {"walk": 10.0}}


class Even(ContinuousReader):
    """Fields on even grids in memory: linear in place and time, and in depth for the current. Land: the cell a place is in.

    The spacing is taken from both ends of an axis. Until 27 December 2026 it was the first gap, which HYCOM stores rounded; the runs kept in
    docs/experiments/oil-models*.json were made that way. What it did to them: docs/experiments/audit-results.md."""

    def __init__(self, sea, deep=True, waves=True):
        self.name = "pelagos " + sea; self.proj4 = "+proj=latlong"; self.f = {}
        def load(file, *keys):
            with netCDF4.Dataset(NC / f"{file}.nc") as d:
                t, la, lo = (np.asarray(d[k][:], float) for k in ("time", "lat", "lon"))
                for k in keys:
                    self.f[(file, k)] = (t, la, lo, np.asarray(d[k][:], np.float32))
                return np.asarray(d["depth"][:], float) if "depth" in d.variables else None
        self.cur = f"current_{sea}_2010"; load(self.cur, "u", "v"); self.z = None
        if deep:
            self.z = load("deep_2010", "u", "v"); load("ts_2010", "sst", "salt")
        if waves:
            load("waves_2010", "us", "vs", "hs", "tp", "tz")
        L = np.load(OIL / "land.npz"); self.land, self.la, self.lo = L["land"], L["lat"], L["lon"]
        self.plain = {"land_binary_mask": None, "x_sea_water_velocity": "u", "y_sea_water_velocity": "v"}
        if deep:
            self.plain |= {"sea_water_temperature": ("ts_2010", "sst"), "sea_water_salinity": ("ts_2010", "salt")}
        if waves:
            self.plain |= {"sea_surface_wave_stokes_drift_x_velocity": ("waves_2010", "us"), "sea_surface_wave_stokes_drift_y_velocity": ("waves_2010", "vs"), "sea_surface_wave_significant_height": ("waves_2010", "hs"),
                           "sea_surface_wave_period_at_variance_spectral_density_maximum": ("waves_2010", "tp"), "sea_surface_wave_mean_period_from_variance_spectral_density_second_frequency_moment": ("waves_2010", "tz")}
        self.variables = list(self.plain); t = self.f[(self.cur, "u")][0]; e = datetime(2000, 1, 1)
        self.start_time, self.end_time, self.time_step = e + timedelta(seconds=t[0]), e + timedelta(seconds=t[-1]), timedelta(hours=1); self.times = None
        _, la, lo, _ = self.f[(self.cur, "u")]; self.xmin, self.xmax, self.ymin, self.ymax = lo[0], lo[-1], la[0], la[-1]; self.delta_x = self.delta_y = None
        super().__init__()

    def look(self, key, x, y, t, level=None):
        T, la, lo, a = self.f[key]; i = int(np.clip(np.searchsorted(T, t, side="right") - 1, 0, len(T) - 2)); w = float(np.clip((t - T[i]) / (T[i + 1] - T[i]), 0, 1))
        r = np.clip((y - la[0]) / (la[-1] - la[0]) * (len(la) - 1), 0, len(la) - 1.000001); c = np.clip((x - lo[0]) / (lo[-1] - lo[0]) * (len(lo) - 1), 0, len(lo) - 1.000001); r0, c0 = r.astype(int), c.astype(int); p, q = r - r0, c - c0
        g = lambda k: (lambda b: (b[r0, c0] * (1 - q) + b[r0, c0 + 1] * q) * (1 - p) + (b[r0 + 1, c0] * (1 - q) + b[r0 + 1, c0 + 1] * q) * p)(a[k] if level is None else a[k, level])      # noqa: E731
        return g(i) * (1 - w) + g(i + 1) * w

    def get_variables(self, wanted, time=None, x=None, y=None, z=None):
        x, y = np.atleast_1d(np.asarray(x, float)), np.atleast_1d(np.asarray(y, float)); t = (time - datetime(2000, 1, 1)).total_seconds(); out = {"x": x, "y": y, "z": z, "time": time}
        for v in wanted:
            k = self.plain[v]
            if k is None:
                r = np.clip(np.floor((y - self.la[0]) / 0.05 + 0.5).astype(int), 0, len(self.la) - 1); c = np.clip(np.floor((x - self.lo[0]) / 0.05 + 0.5).astype(int), 0, len(self.lo) - 1); out[v] = self.land[r, c].astype(float)
            elif isinstance(k, tuple):
                out[v] = self.look(k, x, y, t)
            else:
                a = self.look((self.cur, k), x, y, t)
                if self.z is not None and z is not None and np.any(np.asarray(z) < 0):
                    d = -np.broadcast_to(np.asarray(z, float), x.shape); s = np.append(0.0, self.z); lay = np.stack([a] + [self.look(("deep_2010", k), x, y, t, i) for i in range(len(self.z))])
                    j = np.clip(np.searchsorted(s, d, side="right") - 1, 0, len(s) - 2); w = np.clip((d - s[j]) / (s[j + 1] - s[j]), 0, 1); n = np.arange(len(x)); a = lay[j, n] * (1 - w) + lay[j + 1, n] * w
                out[v] = a
        return out


KEEP = {}


def readers(c):
    """Same conditions: OpenDrift's own NetCDF reader on Pelagos' files. As made: the reader above, which adds depth."""
    k = (c["sea"], c["deep"])
    if k not in KEEP:
        own = Even(c["sea"], c["deep"], waves=c["deep"]); wind = reader_netCDF_CF_generic.Reader(str(NC / "wind_2010.nc")); r = [wind, own]
        if not c["deep"]:
            r = [reader_netCDF_CF_generic.Reader(str(NC / f"current_{c['sea']}_2010.nc")), wind, own]
        KEEP[k] = r
    return KEEP[k]


def one(job):
    name, i = job; c = CASES[name]; S = np.load(STARTS); day = S["day"][i]; f = RUNS / f"openoil-{name}" / f"{day}.npz"
    if f.exists():
        return None
    logging.disable(logging.CRITICAL); np.random.seed(5); t0 = time.time()
    o = OpenOil(loglevel=50, weathering_model="noaa"); [o.add_reader(r) for r in readers(c)]
    put = lambda k, v: o.set_config(k, v)      # noqa: E731
    put("environment:constant:horizontal_diffusivity", c["walk"]); put("general:use_auto_landmask", False); put("drift:advection_scheme", c["scheme"]); put("drift:stokes_drift", c["stokes"]); put("drift:vertical_mixing", c["mixing"]); put("drift:max_speed", 4)
    put("general:coastline_action", "stranding"); put("seed:ocean_only", False)
    for k in ("dispersion", "evaporation", "emulsification"):
        put(f"processes:{k}", c["weather"])
    if not c["doubt"]:
        put("drift:current_uncertainty", 0.0); put("drift:wind_uncertainty", 0.0)
    if c["mixing"]:
        put("vertical_mixing:timestep", 60.0)
    start = datetime.fromisoformat(str(day)) + timedelta(hours=int(S["hour"][i]) if "hour" in S else 18); wait = S["wait"]; keep = np.ones(len(wait), bool) if c.get("well", 1.0) else wait == 0
    lat, lon, wait = S["lat"][i][keep], S["lon"][i][keep], wait[keep]; n = len(lat)
    oil = HEAVY if c.get("oil") else LLS
    when = np.array([start + timedelta(hours=float(np.ceil(w))) for w in wait])
    for w in np.unique(when):                                                             # released on the hour, as the step is one hour
        k = when == w; o.seed_elements(lon=lon[k], lat=lat[k], z=0.0, time=w, number=int(k.sum()), wind_drift_factor=c["wind"], oil_type=oil, m3_per_hour=float(k.sum()) * 48730 / int((S["wait"] == 0).sum()) * (1.0 if w == start else c.get("well", 1.0)), radius=0)
    o.run(time_step=3600, time_step_output=3600, end_time=start + timedelta(hours=72), export_variables=["mass_oil", "z", "mass_evaporated", "mass_dispersed"])
    r = o.result; out = {}
    n = r.sizes["trajectory"]; st = r.status.values; names = o.status_categories
    for L in (24, 48, 72) if "hour" not in S else range(0, 73, 3):
        la, lo, z, m, s = (np.asarray(r[k].values, float)[:, L] for k in ("lat", "lon", "z", "mass_oil", "status")); a = np.isfinite(la)
        out |= {f"lat{L}": la, f"lon{L}": lo, f"z{L}": z, f"mass{L}" if L else "mass_at_start": m, f"on{L}": a & (s == names.index("active"))}
    end = [np.flatnonzero(np.isfinite(r.lat.values[j])) for j in range(n)]; last = np.array([e[-1] if len(e) else 0 for e in end]); j = np.arange(n); g = lambda k: np.asarray(r[k].values, float)[j, last]      # noqa: E731
    fate = np.array([names[int(x)] if np.isfinite(x) else "never" for x in st[j, last]])
    f.parent.mkdir(parents=True, exist_ok=True); np.savez_compressed(f, **out, who=np.asarray(r.trajectory.values, int), fate=fate, last=last, mass0=np.nanmax(np.asarray(r.mass_oil.values, float), 1), left=g("mass_oil"), evap=g("mass_evaporated"), disp=g("mass_dispersed"), elat=g("lat"), elon=g("lon"), seconds=time.time() - t0)
    return name, str(day), round(time.time() - t0, 1), n, dict(zip(*np.unique(fate, return_counts=True)))


if __name__ == "__main__":
    p = argparse.ArgumentParser(); p.add_argument("cases", nargs="+"); p.add_argument("--days", type=int); p.add_argument("--procs", type=int, default=4); a = p.parse_args()
    m = len(np.load(STARTS)["day"]); pick = range(m) if not a.days else np.linspace(2, m - 4, a.days).astype(int)
    with ProcessPoolExecutor(a.procs) as pool:
        for r in pool.map(one, [(c, int(i)) for c in a.cases for i in pick]):
            print(r, flush=True) if r else None
