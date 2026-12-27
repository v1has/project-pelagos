"""Fetch what the comparison of oil models needs, into data/oil/ (ignored by Git). Public data, no account.

    python research/oil/fetch.py fine-2010    # HYCOM-TSIS 1/100 deg Gulf reanalysis (COAPS), every second point, 3-hourly
    python research/oil/fetch.py fine-2012    # the same for the GLAD drifters
    python research/oil/fetch.py coarse-2012  # HYCOM GOMu0.04 1/25 deg, as already used for 2010
    python research/oil/fetch.py deep-2010    # GOMu0.04 at 4, 10, 20 and 30 m; temperature and salinity at the surface, daily
    python research/oil/fetch.py air-2010     # ERA5: Stokes drift, wave height and period, sea temperature
    python research/oil/fetch.py air-2012     # ERA5: the same, and the wind
    python research/oil/fetch.py glad         # 297 drifters of 2012 (GRIIDC, CC0)
    python research/oil/fetch.py 2016         # LASER drifters (GRIIDC, CC0), the 1/100 deg model at every eighth point, ERA5 wind
    python research/oil/fetch.py paper        # output of the simulations of Hole et al. 2019 (GRIIDC, CC0), 1.1 GB

Needs also, from scripts/fetch_drift_sources.py: gulf, wind-2010, oil. Every step is kept, so a broken run goes on.
"""

from __future__ import annotations

import http.client
import json
import re
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numcodecs
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT), str(ROOT / "scripts")]

from fetch_drift_sources import ERA5  # noqa: E402
from pelagos.ocean import dap2  # noqa: E402
from pelagos.providers.http import fetch  # noqa: E402

DATA = ROOT / "data" / "oil"
TDS = "https://tds.hycom.org/thredds/dodsC"
q = lambda s: s.replace("[", "%5B").replace("]", "%5D")      # noqa: E731
SPAN = {2010: ("2010-05-17", "2010-07-16"), 2012: ("2012-07-25", "2012-09-08"), 2016: ("2016-01-22", "2016-03-10")}
BOX = {2010: (23.8, 30.8, -95.0, -82.4), 2012: (22.8, 30.6, -93.0, -83.0), 2016: (20.5, 30.9, -96.8, -82.0)}
WAVES = {"us": "u_component_stokes_drift", "vs": "v_component_stokes_drift", "hs": "significant_height_of_combined_wind_waves_and_swell",
         "tp": "peak_wave_period", "tz": "mean_zero_crossing_wave_period", "sst": "sea_surface_temperature"}


def get(u):
    for k in range(6):                                                                    # an answer cut off half way is asked for again
        try:
            return dap2.parse_dods(dap2.fetch(u, attempts=8, timeout=240))
        except (http.client.HTTPException, ConnectionError, TimeoutError):
            time.sleep(3 * (k + 1))
    raise SystemExit(f"no whole answer: {u[:120]}")


def hours(year, every):
    a, b = (np.datetime64(x, "s") for x in SPAN[year])
    return np.arange(a, b + np.timedelta64(1, "s"), np.timedelta64(every, "h"))


def many(one, jobs, n=8):
    with ThreadPoolExecutor(n) as pool:
        return list(pool.map(one, jobs))


def fine(year, step=2):
    out = DATA / f"fine{year}"; out.mkdir(parents=True, exist_ok=True); base = f"{TDS}/GOMb0.01/reanalysis/{year}/3z.dods"
    ax = get(base + q("?Latitude[0:1:1536],Longitude[0:1:2100]")); s, n, w, e = BOX[year]
    r = np.flatnonzero((ax["Latitude"] >= s) & (ax["Latitude"] <= n))[::step]; c = np.flatnonzero((ax["Longitude"] >= w) & (ax["Longitude"] <= e))[::step]
    t = hours(year, 3); np.savez(out / "axes.npz", time=t, lat=ax["Latitude"][r], lon=ax["Longitude"][c])

    def one(x):
        f = out / f"{str(x)[:13]}.npz"
        if f.exists():
            return
        k = int((x - np.datetime64(f"{year}-01-01", "s")) / np.timedelta64(1, "h")); slab = f"[{k}:1:{k}][0:1:0][{r[0]}:{step}:{r[-1]}][{c[0]}:{step}:{c[-1]}]"
        a = [np.squeeze(get(base + q(f"?{v}.{v}{slab}"))[v]) for v in "uv"]
        assert a[0].shape == (len(r), len(c))
        a = [np.where(np.abs(b) > 50, -32768, np.round(np.clip(b, -30, 30) * 1000)).astype("<i2") for b in a]          # mm/s
        np.savez_compressed(f, u=a[0], v=a[1])
    many(one, t)


def coarse(year, what, levels, every, name):
    """GOMu0.04 reanalysis 50.1: what = the variables, levels = indices of depth."""
    out = DATA / name; out.mkdir(parents=True, exist_ok=True); base = f"{TDS}/GOMu0.04/expt_50.1/data/netcdf/{year}.dods"
    nt = int(re.search(rb"time = (\d+)", dap2.fetch(base.replace(".dods", ".dds")))[1])               # a few steps are missing
    ax = get(base + q(f"?time[0:1:{nt - 1}],lat[0:1:345],lon[0:1:540],depth[0:1:39]"))
    s, n, w, e = BOX[year]; r = np.flatnonzero((ax["lat"] >= s) & (ax["lat"] <= n)); c = np.flatnonzero((ax["lon"] >= w) & (ax["lon"] <= e))
    have = np.datetime64("2000-01-01", "s") + (ax["time"] * 3600).round().astype("timedelta64[s]"); t = hours(year, every); k = np.searchsorted(have, t)
    good = (k < len(have)) & (have[np.minimum(k, len(have) - 1)] == t); print(name, "missing steps:", [str(x) for x in t[~good]]); t, k = t[good], k[good]
    np.savez(out / "axes.npz", time=t, lat=ax["lat"][r], lon=ax["lon"][c], depth=ax["depth"][list(levels)])

    def one(job):
        x, i = job; f = out / f"{str(x)[:13]}.npz"
        if f.exists():
            return
        got = {v: np.stack([np.squeeze(get(base + q(f"?{v}.{v}[{i}:1:{i}][{z}:1:{z}][{r[0]}:1:{r[-1]}][{c[0]}:1:{c[-1]}]"))[v]) for z in levels]) for v in what}
        np.savez_compressed(f, **got)
    many(one, list(zip(t, k)))


def air(year, names):
    """ERA5 from the public ARCO copy, 3-hourly, 0.25 deg, south to north."""
    lat, lon = 90 - 0.25 * np.arange(721), 0.25 * np.arange(1440)
    r = np.arange(721)[::-1]; r = r[(lat[r] >= (20 if year == 2016 else 22)) & (lat[r] <= 32)]; c = np.flatnonzero((lon >= 262) & (lon <= 280)); t = hours(year, 3)
    for key, var in names.items():
        out = DATA / f"era5_{year}_{key}.npz"; DATA.mkdir(parents=True, exist_ok=True)
        if out.exists():
            continue
        codec = numcodecs.get_codec(json.loads(fetch(f"{ERA5}/{var}/.zarray", max_bytes=1 << 20))["compressor"])

        def one(x):
            h = int((x - np.datetime64("1900-01-01T00", "s")) / np.timedelta64(1, "h"))
            return np.frombuffer(codec.decode(fetch(f"{ERA5}/{var}/{h}.0.0", max_bytes=16 << 20)), "<f4").reshape(721, 1440)[np.ix_(r, c)].copy()
        a = np.stack(many(one, t)); np.savez_compressed(out, time=t, lat=lat[r], lon=lon[c] - 360, x=a); print(out.name, a.shape, np.nanmin(a), np.nanmax(a), flush=True)


def griidc(files):
    DATA.mkdir(parents=True, exist_ok=True)
    for i, name in files.items():
        if not (DATA / name).exists():
            subprocess.run(["curl", "-sf", "--retry", "4", "-o", str(DATA / (name + ".part")), f"https://data.griidc.org/api/file/download/{i}"], check=True)
            (DATA / (name + ".part")).rename(DATA / name)


JOBS = {"fine-2010": lambda: fine(2010), "fine-2012": lambda: fine(2012),
        "coarse-2012": lambda: coarse(2012, ("water_u", "water_v"), (0,), 3, "coarse2012"),
        "deep-2010": lambda: (coarse(2010, ("water_u", "water_v"), (2, 5, 8, 10), 6, "deep2010"), coarse(2010, ("water_temp", "salinity"), (0,), 24, "ts2010")),
        "air-2010": lambda: air(2010, WAVES),
        "air-2012": lambda: air(2012, {"u": "10m_u_component_of_wind", "v": "10m_v_component_of_wind"} | {k: WAVES[k] for k in ("us", "vs", "hs", "tp")}),
        "2016": lambda: (griidc({161950: "laser.dat"}), air(2016, {"u": "10m_u_component_of_wind", "v": "10m_v_component_of_wind"}), fine(2016, 8)),
        "glad": lambda: griidc({169841: "GLAD_15min_filtered.dat"}),
        "paper": lambda: griidc({197758: "shape_Reference_May20.nc", 197757: "shape_Reference_July2.nc"})}

if __name__ == "__main__":
    if len(sys.argv) != 2 or sys.argv[1] not in JOBS:
        raise SystemExit(__doc__)
    t0 = time.time(); JOBS[sys.argv[1]](); print(f"{sys.argv[1]}: {time.time() - t0:.0f} s")
