"""OpenOil from any start, with every hour kept; and what such a run weighs once it is packed for a web page.

    python research/oil/tracks.py starts        # project environment: the first places of the two published simulations
    python research/oil/tracks.py run May20     # OpenDrift's environment (also July2)
    python research/oil/tracks.py pack          # project environment; docs/experiments/oil-models-pack.json
"""

from __future__ import annotations

import gzip
import json
import sys
import time
from datetime import timedelta
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]; OIL = ROOT / "data" / "oil"; sys.path[:0] = [str(ROOT), str(ROOT / "research" / "oil")]
N, WELL = 4000, (28.738, -88.366)


def starts():
    import netCDF4
    for name in ("May20", "July2"):
        with netCDF4.Dataset(OIL / f"shape_Reference_{name}.nc") as d:
            t = np.datetime64("1970-01-01", "s") + np.asarray(d["time"][:]).astype("m8[s]"); la, lo, z = (np.ma.filled(d[k][:, 0].astype(float), np.nan) for k in ("lat", "lon", "z"))
        k = np.flatnonzero(np.isfinite(la) & (z >= -0.01)); k = np.random.default_rng(5).permutation(k)[:N]; h = int((t[-1] - t[0]) / np.timedelta64(1, "h")); w = 700 * h // 24        # 8460 new for 48 730 there, a day
        np.savez(OIL / f"start_{name}.npz", t=t[0], hours=h, lat=np.append(la[k], np.full(w, WELL[0])), lon=np.append(lo[k], np.full(w, WELL[1])), wait=np.append(np.zeros(N), h * (np.arange(w) + 0.5) / w)); print(name, t[0], h, len(k), w)


def run(name):
    import logging
    from run_openoil import CASES, LLS, OpenOil, readers
    logging.disable(logging.CRITICAL); np.random.seed(5); c = CASES["O-C"]; s = np.load(OIL / f"start_{name}.npz"); start = s["t"].item(); hours = int(s["hours"]); t0 = time.time(); o = OpenOil(loglevel=50, weathering_model="noaa"); [o.add_reader(r) for r in readers(c)]
    for k, v in (("general:use_auto_landmask", False), ("drift:max_speed", 4), ("seed:ocean_only", False), ("general:coastline_action", "stranding")):
        o.set_config(k, v)
    when = np.ceil(s["wait"])
    for w in np.unique(when):
        k = when == w; o.seed_elements(lon=s["lon"][k], lat=s["lat"][k], z=0.0, time=start + timedelta(hours=float(w)), number=int(k.sum()), wind_drift_factor=c["wind"], oil_type=LLS, m3_per_hour=float(k.sum()) * 48730 / N, radius=0)
    o.run(time_step=3600, time_step_output=3600, end_time=start + timedelta(hours=hours), export_variables=["mass_oil", "z"]); r = o.result; g = lambda k: np.asarray(r[k].values, np.float32)      # noqa: E731
    np.savez_compressed(OIL / f"track_{name}.npz", lat=g("lat"), lon=g("lon"), z=g("z"), mass=g("mass_oil"), status=g("status"), names=np.array(o.status_categories)); print(name, g("lat").shape, round(time.time() - t0, 1), "s")


def pack():
    """Every third hour of 72; places to about 100 m in 16 bits, share left and fate in a byte each; differences in time, then gzip."""
    out = {}
    for name in ("May20", "July2"):
        z = np.load(OIL / f"track_{name}.npz")
        for n in (1200, 4000):
            la, lo, m, s = (z[k][:n, :73:3].astype(float) for k in ("lat", "lon", "mass", "status")); gone = ~np.isfinite(la); last = np.maximum.accumulate(np.where(gone, 0, np.arange(la.shape[1])), 1); r = np.arange(len(la))[:, None]
            la, lo, m, s = (a[r, last] for a in (la, lo, m, s)); a0, o0 = la.min(), lo.min(); q = 0.001
            I = [np.round((la - a0) / q).astype(np.int32), np.round((lo - o0) / q).astype(np.int32)]; assert max(i.max() for i in I) < 65536; left = np.round(255 * m / np.nanmax(m[:, :1])).clip(0, 255).astype(np.uint8); fate = np.where(s > 0, 1, 0).astype(np.uint8)
            order = np.lexsort((I[1][:, 0] // 100, I[0][:, 0] // 100)); body = b"".join(np.diff(i[order], axis=1, prepend=0).astype("<i2").T.tobytes() for i in I) + np.diff(left[order].astype(np.int16), axis=1, prepend=0).astype(np.int8).T.tobytes() + np.packbits(fate[order]).tobytes(); size = len(gzip.compress(body, 9, mtime=0))
            back = np.cumsum(np.frombuffer(body[:2 * la.size], "<i2").reshape(la.shape[1], -1).T.astype(np.int64), 1) * q + a0; err = float(np.abs(back - la[order]).max()) * 111.2
            out[f"{name}, {n} particles"] = {"steps": la.shape[1], "kB raw": round(len(body) / 1000), "kB gzip": round(size / 1000), "largest error north-south, km": round(err, 3)}
    (ROOT / "docs" / "experiments" / "oil-models-pack.json").write_text(json.dumps(out, indent=1)); print(json.dumps(out, indent=1))


if __name__ == "__main__":
    globals()[sys.argv[1]](*sys.argv[2:])
