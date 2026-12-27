"""Test P: the simulations Hole et al. (2019) published, scored like all others; Adrift from the same start.

    python research/oil/paper.py              # docs/experiments/oil-models-paper.json
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import netCDF4
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT), str(ROOT / "scripts"), str(ROOT / "research" / "oil")]

import check_drift_oil as c  # noqa: E402
from compare import OIL, film, fss, print_of  # noqa: E402
from pelagos.drift import AFLOAT, drift  # noqa: E402
from pelagos.shore import read  # noqa: E402

T00 = np.datetime64("1970-01-01", "s")


def load(name):
    with netCDF4.Dataset(OIL / f"shape_Reference_{name}.nc") as d:
        d.set_auto_mask(True); t = T00 + np.asarray(d["time"][:]).astype("m8[s]")
        g = lambda k: np.ma.filled(d[k][:].astype(np.float32), np.nan)      # noqa: E731
        x = {k: g(k) for k in ("lat", "lon", "z", "mass_oil", "status")}
        for k in ("sea_surface_wave_stokes_drift_x_velocity", "sea_surface_wave_significant_height", "wind_drift_factor", "x_wind", "age_seconds"):
            v = g(k); x[k] = v; print(f"   {k}: min {np.nanmin(v):.4g} median {np.nanmedian(v):.4g} max {np.nanmax(v):.4g}")
    if x["lat"].shape[0] == len(t):
        x = {k: v.T for k, v in x.items()}
    return t, x


def main():
    days, wind, land, sea, out = c.outlines(), film("wind_2010", "uw", "vw"), read(), film("current_coarse_2010", "u", "v"), {}
    for name in ("May20", "July2"):
        print(name); t, x = load(name); d0 = t[0].astype("M8[D]"); first = x["z"][:, 0] >= -0.01; ok0 = first & np.isfinite(x["lat"][:, 0])
        la, lo = x["lat"][ok0, 0], x["lon"][ok0, 0]; h = np.zeros((c.ROWS, c.COLS), int); np.add.at(h, (((la - c.LAT0) / c.STEP).astype(int), ((lo - c.LON0) / c.STEP).astype(int)), 1); was = h > 0; size = float((c.AREA * was).sum())
        print(f"   {ok0.sum()} on the sea at the start, {size:.0f} km2; outline of that day " + (f"{(c.AREA * c.cells(days[d0])).sum():.0f} km2, shared {c.iou(was, c.cells(days[d0])):.2f}" if d0 in days else "missing"))
        rng = np.random.default_rng(5); k = rng.permutation(len(la))[:4000]; n = len(t); hrs = int((t[-1] - t[0]) / np.timedelta64(1, "h")); well = 400 * hrs // 24
        r = drift(np.append(la[k], np.full(well, c.WELL[0])).astype(float), np.append(lo[k], np.full(well, c.WELL[1])).astype(float), float((t[0] - c.T0) / np.timedelta64(1, "h")), hrs, sea, wind, c.OIL,
                  windage=0.03, land=land, delay_h=np.append(np.zeros(4000), hrs * (np.arange(well) + 0.5) / well), seed=5); wait = np.append(np.zeros(4000), hrs * (np.arange(well) + 0.5) / well); rows = []
        k = OIL / f"track_{name}.npz"; again = np.load(k) if k.exists() else None
        for j in range(n):
            L = int((t[j] - t[0]) / np.timedelta64(1, "h")); day = t[j].astype("M8[D]")
            if t[j] != day + np.timedelta64(18, "h") or day not in days or day == d0:
                continue
            o = c.cells(days[day]); on = np.isfinite(x["lat"][:, j]) & (x["status"][:, j] == 0) & (x["z"][:, j] >= -0.01); w = np.nan_to_num(x["mass_oil"][on, j])
            f = print_of(x["lat"][on, j], x["lon"][on, j], w, size); a = (r.fate_at(L) == AFLOAT) & (wait <= L); g = print_of(r.lat[L][a], r.lon[L][a], np.ones(a.sum()), size)
            put = [("stay", was), ("published OpenOil", f), ("Adrift", g)]
            if again is not None:                                                           # OpenOil 1.14 from the same start, with 1/100 deg currents and ERA5 wind and waves
                q = np.isfinite(again["lat"][:, L]) & (again["status"][:, L] == list(again["names"]).index("active")) & (again["z"][:, L] >= -0.01); put.append(("OpenOil again", print_of(again["lat"][q, L], again["lon"][q, L], np.nan_to_num(again["mass"][q, L]), size)))
            rows.append({"day": str(day), "hours": L} | {m: {"iou": round(c.iou(p, o), 3), "fss": round(fss(p, o), 3), "km": round(c.apart(c.middle(p), c.middle(o)), 1)} for m, p in put} | {"cover": round(float((c.AREA * f).sum()) / size, 2)})
            print("  ", day, L, "h ", " | ".join(f"{m}: {v['iou']:.3f} {v['fss']:.3f} {v['km']:.0f} km" for m, v in rows[-1].items() if isinstance(v, dict)), rows[-1]["cover"])
        out[name] = rows
    (ROOT / "docs" / "experiments" / "oil-models-paper.json").write_text(json.dumps(out, indent=1))


if __name__ == "__main__":
    main()
