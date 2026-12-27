"""Fetch what the drift checks need, into data/ (ignored by Git). Public data, no account.

    python scripts/fetch_drift_sources.py gulf       # HYCOM Gulf of Mexico 1/25 deg reanalysis, May-July 2010
    python scripts/fetch_drift_sources.py wind-2010  # ERA5 10 m wind over the Gulf, same period
    python scripts/fetch_drift_sources.py oil        # NOAA/NESDIS daily satellite outlines of the Deepwater Horizon oil
    python scripts/fetch_drift_sources.py wind-2022  # ERA5 10 m wind, global 1 deg, 1-11 July 2022
    python scripts/fetch_drift_sources.py drifters   # NOAA drifters, January and July 2022

The July 2022 surface currents come from the existing command:
    python scripts/fetch_hycom.py --start 2022-07-01T06 --end 2022-07-11T06 --every 6

Every step is kept in its own file, so an interrupted run goes on where it stopped.
"""

from __future__ import annotations

import json
import re
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from pelagos.ocean import dap2  # noqa: E402
from pelagos.providers.http import fetch  # noqa: E402

DATA = ROOT / "data"
GULF = "https://tds.hycom.org/thredds/dodsC/GOMu0.04/expt_50.1/data/netcdf/2010"
ERA5 = "https://storage.googleapis.com/gcp-public-data-arco-era5/ar/full_37-1h-0p25deg-chunk-1.zarr-v3"
OIL = "https://satepsanone.nesdis.noaa.gov/pub/OMS/disasters/DeepwaterHorizon/composites/2010/"
FIRST, LAST = np.datetime64("2010-05-17T00", "s"), np.datetime64("2010-07-16T00", "s")
ROWS, COLS = (140, 325), (40, 400)          # 23.72-31.12 N, 96.4-82.0 W at 0.04 deg


def gulf():
    out = DATA / "gulf2010"; out.mkdir(parents=True, exist_ok=True)
    q = lambda s: s.replace("[", "%5B").replace("]", "%5D")
    ax = dap2.parse_dods(dap2.fetch(GULF + q(".dods?time[0:1:2919],lat[0:1:345],lon[0:1:540]")))
    t = np.datetime64("2000-01-01", "s") + (ax["time"] * 3600).round().astype("timedelta64[s]")
    k = np.flatnonzero((t >= FIRST) & (t <= LAST))
    np.savez(out / "axes.npz", time=t[k], lat=ax["lat"][ROWS[0]:ROWS[1] + 1], lon=ax["lon"][COLS[0]:COLS[1] + 1])

    def one(i):
        f = out / f"uv_{i:04d}.npz"
        if f.exists():
            return
        n = min(i + 7, k[-1])
        slab = f"[{i}:1:{n}][0][{ROWS[0]}:1:{ROWS[1]}][{COLS[0]}:1:{COLS[1]}]"
        a = dap2.parse_dods(dap2.fetch(GULF + q(f".dods?water_u.water_u{slab},water_v.water_v{slab}"), attempts=8, timeout=240))
        np.savez_compressed(f, u=a["water_u"][:, 0], v=a["water_v"][:, 0])
        print(f.name, flush=True)

    with ThreadPoolExecutor(8) as pool:
        list(pool.map(one, range(k[0], k[-1] + 1, 8)))


def era5(first, last, every_h, name, box=None, stride=1):
    """10 m wind from the public ARCO-ERA5 copy (ECMWF/Copernicus, via Google). Kept as float32, south to north."""
    import numcodecs
    out = DATA / f"{name}.npz"
    if out.exists():
        return
    z = json.loads(fetch(f"{ERA5}/10m_u_component_of_wind/.zarray", max_bytes=1 << 20))
    codec = numcodecs.get_codec(z["compressor"])
    hours = np.arange(first, last + np.timedelta64(1, "s"), np.timedelta64(every_h, "h"))
    lat, lon = 90 - 0.25 * np.arange(721), 0.25 * np.arange(1440)
    r = np.arange(0, 721, stride)[::-1]; c = np.arange(0, 1440, stride)
    if box:
        s, n, w, e = box
        r = r[(lat[r] >= s) & (lat[r] <= n)]; c = c[(lon[c] >= w % 360) & (lon[c] <= e % 360)]

    def one(job):
        t, var = job
        h = int((t - np.datetime64("1900-01-01T00", "s")) / np.timedelta64(1, "h"))
        b = fetch(f"{ERA5}/{var}/{h}.0.0", max_bytes=16 << 20)
        return np.frombuffer(codec.decode(b), "<f4").reshape(721, 1440)[np.ix_(r, c)].copy()

    with ThreadPoolExecutor(8) as pool:
        u = np.stack(list(pool.map(one, [(t, "10m_u_component_of_wind") for t in hours])))
        v = np.stack(list(pool.map(one, [(t, "10m_v_component_of_wind") for t in hours])))
    np.savez_compressed(out, time=hours, lat=lat[r], lon=lon[c], u=u, v=v)
    print(out, u.shape)


def oil():
    out = DATA / "dwh" / "composites"; out.mkdir(parents=True, exist_ok=True)
    names = sorted(set(re.findall(rb'href="(2010\d{4}_Composite\.zip)"', fetch(OIL, max_bytes=1 << 20))))
    for n in (x.decode() for x in names):
        if not (out / n).exists():
            (out / n).write_bytes(fetch(OIL + n, max_bytes=4 << 20))
    print(len(names), "outlines")


def drifters():
    from pelagos.ocean.drifters import download
    for a, b in (("2022-01-01T06", "2022-01-11T06"), ("2022-07-01T06", "2022-07-11T06")):
        print(download(np.datetime64(a), np.datetime64(b), DATA / "drifters"))


JOBS = {"gulf": gulf, "oil": oil, "drifters": drifters,
        "wind-2010": lambda: era5(FIRST, LAST, 3, "era5_gulf_2010", box=(22, 32, -98, -80)),
        "wind-2022": lambda: era5(np.datetime64("2022-07-01T06", "s"), np.datetime64("2022-07-11T06", "s"), 6, "era5_2022-07", stride=4)}

if __name__ == "__main__":
    if len(sys.argv) != 2 or sys.argv[1] not in JOBS:
        raise SystemExit(__doc__)
    t0 = time.time(); JOBS[sys.argv[1]](); print(f"{time.time() - t0:.0f} s")
