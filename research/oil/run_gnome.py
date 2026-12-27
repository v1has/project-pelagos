"""Run PyGNOME (the real package, 1.1.23) on the shared inputs. Runs in its own environment, see README.md.

    python research/oil/run_gnome.py O-A O-C ...          # all starts; data/oil/runs/gnome-<case>/<day>.npz
"""

from __future__ import annotations

import argparse
import logging
import os
import time
import warnings
from concurrent.futures import ProcessPoolExecutor
from datetime import datetime, timedelta
from pathlib import Path

import numpy as np

warnings.filterwarnings("ignore")
import gnome.scripting as gs  # noqa: E402
from gnome.environment import GridCurrent, GridWind, Water, Waves  # noqa: E402
from gnome.maps.map import RasterMap  # noqa: E402
from gnome.basic_types import oil_status  # noqa: E402
from gnome.spills import GnomeOil, NonWeatheringSubstance  # noqa: E402
from gnome.spills.release import Release  # noqa: E402
from gnome.spills.spill import Spill  # noqa: E402
from gnome.utilities.projections import GeoProjection  # noqa: E402

OIL = Path(__file__).resolve().parents[2] / "data" / "oil"; NC = OIL / "nc"
STARTS, RUNS = Path(os.environ.get("PELAGOS_STARTS", OIL / "starts.npz")), Path(os.environ.get("PELAGOS_RUNS", OIL / "runs"))      # other starts and hours: research/events/dwh_starts.py
CASES = {"O-A": {"sea": "coarse", "made": False}, "O-A-still": {"sea": "coarse", "made": False, "walk": 0.0}, "O-A-fine": {"sea": "fine", "made": False}, "O-B": {"sea": "coarse", "made": True}, "O-C": {"sea": "fine", "made": True},
         "O-A-quarter": {"sea": "coarse", "made": False, "step": 900}, "O-C-quarter": {"sea": "fine", "made": True, "step": 900}}      # for docs/experiments/audit-plan.md, B


def coast(refloat):
    L = np.load(OIL / "land.npz"); land = L["land"]                                       # rows south to north; the raster is (x, y) with y from north to south
    r = np.ascontiguousarray(land[::-1].T.astype(np.uint8)); la, lo = L["lat"], L["lon"]; box = ((lo[0] - 0.025, la[0] - 0.025), (lo[-1] + 0.025, la[-1] + 0.025))
    p = GeoProjection(box, r.shape); m = RasterMap(raster=r, projection=p, refloat_halflife=refloat, map_bounds=[(box[0][0], box[0][1]), (box[0][0], box[1][1]), (box[1][0], box[1][1]), (box[1][0], box[0][1])])
    k, c = (x.ravel() for x in np.meshgrid(np.arange(0, len(la), 3), np.arange(0, len(lo), 3), indexing="ij")); got = np.asarray(m.on_land_points(np.column_stack([lo[c], la[k], 0.0 * lo[c]])))
    assert (got.astype(bool).ravel() == land[k, c]).all(), "the coast is not where it should be"
    return m


KEEP = {}


def fields(sea):
    if sea not in KEEP:
        KEEP[sea] = (GridCurrent.from_netCDF(str(NC / f"current_{sea}_2010.nc"), varnames=["u", "v"]), GridWind.from_netCDF(str(NC / "wind_2010.nc"), varnames=["uw", "vw"]))
    return KEEP[sea]


def one(job):
    name, i = job; c = CASES[name]; S = np.load(STARTS); day = S["day"][i]; f = RUNS / f"gnome-{name}" / f"{day}.npz"
    if f.exists():
        return None
    logging.disable(logging.CRITICAL); t0 = time.time(); np.random.seed(5); cur, wind = fields(c["sea"]); start = datetime.fromisoformat(str(day)) + timedelta(hours=int(S["hour"][i]) if "hour" in S else 18); made = c["made"]
    m = gs.Model(start_time=start, duration=timedelta(hours=72), time_step=c.get("step", 3600), map=coast(1.0 if made else -1.0), uncertain=False)
    water = Water(temperature=301.0, salinity=34.0); windage = dict(windage_range=(0.01, 0.04), windage_persist=900) if made else dict(windage_range=(0.03, 0.03), windage_persist=-1)
    sub = lambda: GnomeOil(filename=str(OIL / "lls.json"), water=water, **windage) if made else NonWeatheringSubstance(**windage)      # noqa: E731
    first = S["wait"] == 0; spot = np.column_stack([S["lon"][i], S["lat"][i], np.zeros(len(first))]); a, b = int(first.sum()), int((~first).sum())
    rho = 850.0; m.spills += Spill(release=Release(release_time=start, custom_positions=spot[first], num_elements=a), substance=sub(), amount=48730 * rho, units="kg")
    m.spills += gs.point_line_spill(num_elements=b, start_position=tuple(spot[-1]), release_time=start, end_release_time=start + timedelta(hours=72), substance=sub(), amount=48730 * rho * b / a, units="kg")
    m.movers += gs.CurrentMover(current=cur, default_num_method="RK2"); m.movers += gs.WindMover(wind=wind); m.movers += gs.RandomMover(diffusion_coef=1e4 * c.get("walk", 10.0))
    if made:
        m.environment += [water, wind, Waves(wind=wind, water=water)]; m.add_weathering("standard")
    out, afloat = {}, oil_status.in_water
    for n in range(72 * 3600 // c.get("step", 3600) + 1):
        got = m.step(); step = n * c.get("step", 3600) / 3600
        if step in (24, 48, 72) or ("hour" in S and step % 3 == 0):
            x = m.get_spill_property("positions"); s = m.get_spill_property("status_codes"); w = m.get_spill_property("mass")
            out |= {f"lat{step:.0f}": x[:, 1].copy(), f"lon{step:.0f}": x[:, 0].copy(), f"z{step:.0f}": -x[:, 2], f"mass{step:.0f}": w.copy(), f"on{step:.0f}": s == afloat, f"status{step:.0f}": s.copy()}
    bal = {k: float(v) for k, v in m.mass_balance.items() if np.isscalar(v)} if hasattr(m, "mass_balance") else {}
    f.parent.mkdir(parents=True, exist_ok=True); np.savez_compressed(f, **out, balance=np.array(list(bal.items()), dtype=object).astype(str), seconds=time.time() - t0)
    return name, str(day), round(time.time() - t0, 1), len(out["lat72"]), dict(zip(*(z.tolist() for z in np.unique(out["status72"], return_counts=True)))), bal


if __name__ == "__main__":
    p = argparse.ArgumentParser(); p.add_argument("cases", nargs="+"); p.add_argument("--days", type=int); p.add_argument("--procs", type=int, default=4); a = p.parse_args()
    m = len(np.load(STARTS)["day"]); pick = range(m) if not a.days else np.linspace(2, m - 4, a.days).astype(int)
    with ProcessPoolExecutor(a.procs) as pool:
        for r in pool.map(one, [(c, int(i)) for c in a.cases for i in pick]):
            print(r, flush=True) if r else None
