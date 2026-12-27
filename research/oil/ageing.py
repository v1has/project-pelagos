"""A prototype: how much oil is left, from a small table that the real PyGNOME filled in.

A static page cannot run PyGNOME. But the ageing of oil (evaporation, natural dispersion, emulsion) depends on few things: the oil, the wind and the
warmth of the sea. So PyGNOME is run once for each combination at a steady wind, and the page would walk through the table as the wind changes.
`check` measures what that costs in accuracy, against PyGNOME itself under real changing wind that the table has not seen.

    python research/oil/ageing.py table         # PyGNOME's environment; data/oil/ageing.npz
    python research/oil/ageing.py amounts       # after check; adds to the same file
    python research/oil/ageing.py check         # PyGNOME's environment; docs/experiments/oil-models-ageing.json

One release of 1000 m3 at once. Another amount spreads and ages at another pace: `amounts` shows by how much.
"""

from __future__ import annotations

import json
import logging
import sys
import warnings
import zlib
from concurrent.futures import ProcessPoolExecutor
from datetime import datetime, timedelta
from pathlib import Path

import numpy as np

warnings.filterwarnings("ignore")
ROOT = Path(__file__).resolve().parents[2]; OIL = ROOT / "data" / "oil"
OILS = ("lls", "diesel", "medium", "heavy"); WINDS = np.arange(0.0, 21.0, 2.0); WARM = (5.0, 15.0, 25.0); HOURS = 72


def age(oil, warm, wind, amount=1000):
    """PyGNOME: shares evaporated and dispersed at hours 0..72. wind: one speed per hour, m/s."""
    import gnome.scripting as gs
    from gnome.environment import Water, Waves
    from gnome.spills import GnomeOil
    logging.disable(logging.CRITICAL); np.random.seed(1); t = datetime(2010, 6, 1); water = Water(temperature=273.15 + warm, salinity=34.0)
    w = gs.wind_from_values([(t + timedelta(hours=k), float(v), 270.0) for k, v in enumerate(wind)], units="m/s") if hasattr(wind, "__len__") else gs.constant_wind(float(wind), 270, "m/s")
    m = gs.Model(start_time=t, duration=timedelta(hours=HOURS), time_step=900, uncertain=False)
    m.spills += gs.point_line_spill(num_elements=200, start_position=(-88.0, 28.0, 0.0), release_time=t, substance=GnomeOil(filename=str(OIL / "oils" / f"{oil}.json"), water=water), amount=amount, units="m^3")
    m.environment += [water, w, Waves(wind=w, water=water)]; m.add_weathering("standard"); out = np.zeros((HOURS + 1, 2))
    for k in range(HOURS * 4 + 1):
        m.step()
        if k % 4 == 0:
            b = [sc for sc in m.spills.items()][0].mass_balance; out[k // 4] = [b.get("evaporated", 0.0) / b["amount_released"], b.get("natural_dispersion", 0.0) / b["amount_released"]]
    return out


def amounts():
    """How much the size of the spill matters, at 25 C and a steady wind: share afloat after 72 h."""
    jobs = [(o, 25.0, v, a) for o in ("lls", "medium", "heavy") for v in (4.0, 8.0, 12.0) for a in (10, 1000, 100000)]
    with ProcessPoolExecutor(2) as pool:
        got = [round(float(1 - x[72].sum()), 3) for x in pool.map(job, jobs)]
    f = ROOT / "docs" / "experiments" / "oil-models-ageing.json"; d = json.loads(f.read_text()); d["afloat after 72 h for 10, 1000 and 100 000 m3"] = {f"{o}, {v:.0f} m/s": got[3 * k:3 * k + 3] for k, (o, _, v, _) in enumerate(jobs[::3])}; f.write_text(json.dumps(d, indent=1)); print(json.dumps(d, indent=1))


def job(a):
    return age(*a)


def table():
    jobs = [(o, w, v) for o in OILS for w in WARM for v in WINDS]
    with ProcessPoolExecutor(3) as pool:
        got = np.stack(list(pool.map(job, jobs, chunksize=4))).reshape(len(OILS), len(WARM), len(WINDS), HOURS + 1, 2)
    np.savez_compressed(OIL / "ageing.npz", share=got); print(got[:, 1, :, 72, 0].round(2), got[:, 1, :, 72, 1].round(3), sep="\n")


def walk(tab, warm, wind):
    """What the page would do. tab: (warmth, wind, hour, 2), whole numbers of 1/255. State: share evaporated and dispersed so far."""
    x = np.clip((warm - WARM[0]) / 10.0, 0, len(WARM) - 1 - 1e-9); i = int(x); T = tab[i] * (1 - (x - i)) + tab[i + 1] * (x - i); e = d = 0.0; out = [(0.0, 0.0)]; hrs = np.arange(HOURS + 1.0)
    for v in wind[:HOURS]:
        y = np.clip(v / 2.0, 0, len(WINDS) - 1 - 1e-9); j = int(y); A = T[j] * (1 - (y - j)) + T[j + 1] * (y - j)
        E, D = np.maximum.accumulate(A[:, 0]) + 1e-9 * hrs, A[:, 1]; k = np.interp(e, E, hrs); n = min(k + 1, HOURS); k = n - 1       # the hour at which this wind would have brought it as far
        gone = np.interp(k, hrs, E) + np.interp(k, hrs, D); left = 1 - e - d; f = left / max(1 - gone, 1e-6)
        e += (np.interp(n, hrs, E) - np.interp(k, hrs, E)) * f; d += (np.interp(n, hrs, D) - np.interp(k, hrs, D)) * f; out.append((e, d))
    return np.array(out)


def check():
    z = np.load(OIL / "ageing.npz")["share"]; b = np.round(z * 255).astype(np.uint8); rng = np.random.default_rng(3); tab = b / 255
    size = len(zlib.compress(np.diff(b.astype(np.int16), axis=3, prepend=0).astype(np.int8).tobytes(), 9))
    import netCDF4
    with netCDF4.Dataset(OIL / "nc" / "wind_2010.nc") as d:
        s = np.hypot(d["uw"][:], d["vw"][:])
    jobs = []
    for n in range(48):
        i, r, c = rng.integers(0, s.shape[0] - 25), rng.integers(4, 30), rng.integers(4, 60); boost = (1.0, 1.0, 2.0)[n % 3]                       # every third twice as windy: the Gulf in summer is calm
        jobs.append((OILS[n % 4], float(rng.uniform(5, 25)), np.interp(np.arange(HOURS + 1), 3 * np.arange(25), s[i:i + 25, r, c] * boost)))
    with ProcessPoolExecutor(3) as pool:
        true = list(pool.map(job, jobs, chunksize=2))
    out = {"table bytes, compressed": size, "histories": len(jobs), "wind m/s, middle and largest": [round(float(np.median([j[2].mean() for j in jobs])), 1), round(float(max(j[2].max() for j in jobs)), 1)]}; rows = {o: [] for o in OILS}
    for (o, w, v), t in zip(jobs, true):
        rows[o].append(walk(tab[OILS.index(o)], w, v)[[24, 48, 72]] - t[[24, 48, 72]])
    every = np.concatenate([np.array(v) for v in rows.values()]); left = -every.sum(2)
    out["share still afloat, error in points of 100"] = {f"{L} h": {"mean": round(float(100 * left[:, k].mean()), 2), "typical (median size)": round(float(100 * np.median(np.abs(left[:, k]))), 2), "largest": round(float(100 * np.abs(left[:, k]).max()), 2)} for k, L in enumerate((24, 48, 72))}
    out["the same at 72 h by oil, largest"] = {o: round(float(100 * np.abs(np.array(v).sum(2)[:, 2]).max()), 2) for o, v in rows.items()}
    out["afloat after 72 h by PyGNOME, smallest and largest"] = [round(float(x), 3) for x in (min(1 - t[72].sum() for t in true), max(1 - t[72].sum() for t in true))]
    (ROOT / "docs" / "experiments" / "oil-models-ageing.json").write_text(json.dumps(out, indent=1)); print(json.dumps(out, indent=1))


if __name__ == "__main__":
    {"table": table, "check": check, "amounts": amounts}[sys.argv[1]]()
