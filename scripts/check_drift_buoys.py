"""Test A of docs/experiments/adrift-plan.md: the drift engine against drifters that have lost their drogue.

    python scripts/check_drift_buoys.py fit      # January 2022: the share of the wind and the spread of the doubt
    python scripts/check_drift_buoys.py test     # July 2022: nothing is fitted; writes docs/experiments/adrift-buoys.json

Needs `python scripts/publish.py site --fetch --out runs/site` (January fields, as on the public page), the July
currents (scripts/fetch_hycom.py) and `python scripts/fetch_drift_sources.py wind-2022` and `drifters`.
"""

from __future__ import annotations

import argparse
import json
import sys
from concurrent.futures import ProcessPoolExecutor
from dataclasses import asdict
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from pelagos import webpack  # noqa: E402
from pelagos.artifact import read_manifest, read_vector_field  # noqa: E402
from pelagos.drift import THINGS, Doubt, Film, Thing, drift, fill, rank_in  # noqa: E402
from pelagos.geo import RegularGrid  # noqa: E402
from pelagos.release import distance_km  # noqa: E402

SITE = ROOT / "runs" / "site" / "artifacts"
OUT = ROOT / "docs" / "experiments" / "adrift-buoys.json"
STARTS, LEADS = (6, 78, 150), (24, 48, 72)
CORK = Thing("buoy", walk=0.0)


def web_film(name: str, role: str, origin, factor: int = 1, cells: int = 3) -> Film:
    """A field of the public site as a Film; hours since `origin`."""
    d = next(SITE.glob(f"{name}*")) / "web"
    ix = webpack.parse_web_index_bytes((d / "index.json").read_bytes())
    f = next(x for x in ix["fields"] if x["role"] == role)
    lv = next(x for x in f["levels"] if x["factor"] == factor)
    raw = np.stack([webpack.read_chunk(d, ix, f, factor, t) for t in range(len(ix["valid_times"]))])
    x = np.where(raw == f["missing"], np.nan, raw * f["scale"] + f.get("offset", 0)).astype(np.float32)
    return as_film(ix["valid_times"], origin, RegularGrid.from_dict(lv["grid"]), x[:, 0], x[:, 1], cells)


def as_film(times, origin, grid, u, v, cells=3) -> Film:
    h = np.array([(np.datetime64(str(t).rstrip("Z"), "s") - origin) / np.timedelta64(1, "h") for t in times], float)
    if cells:
        both = [fill(a, b, cells) for a, b in zip(u, v)]
        u, v = (np.stack([b[k] for b in both]).astype(np.float32) for k in (0, 1))
    return Film(h, grid, u, v)


def undrogued(start: str, origin) -> dict:
    """Drifters whose drogue was lost before the window, complete and with positions good to 0.05 deg."""
    end = str(np.datetime64(start) + np.timedelta64(10, "D"))
    d = pd.read_csv(ROOT / f"data/drifters/tracks_{start}_{end}.csv", skiprows=[1], dtype={"ID": str})
    d["h"] = (pd.to_datetime(d["time"], utc=True).dt.tz_localize(None) - pd.Timestamp(origin)) / pd.Timedelta("1h")
    lost = pd.to_datetime(d.groupby("ID")["drogue_lost_date"].first(), errors="coerce", utc=True).dt.tz_localize(None)
    hours = np.arange(0, 241, 6.0)
    la, lo = (d.pivot(index="h", columns="ID", values=c).reindex(hours) for c in ("latitude", "longitude"))
    er = d.assign(e=d[["err_lat", "err_lon"]].max(axis=1)).pivot(index="h", columns="ID", values="e").reindex(hours)
    keep, count = la.columns, {"in the window": len(la.columns)}
    for why, ok in (("drogue lost before the window, with a date", (lost < pd.Timestamp(origin)) & (lost > pd.Timestamp("1980-01-01"))),
                    ("a position at every step", la.notna().all() & lo.notna().all()), ("position error at most 0.05 deg", er.max() <= 0.05)):
        keep = keep[ok.reindex(keep).fillna(False).to_numpy(bool)]; count[why] = len(keep)
    return {"id": keep.to_numpy(str), "hours": hours, "lat": la[keep].to_numpy(), "lon": (lo[keep].to_numpy() + 180) % 360 - 180, "count": count}


def window(which: str, factor: int = 1):
    if which == "january":
        o = np.datetime64("2022-01-01T06", "s")
        return web_film("hycom", "external", o, factor), web_film("graphcast", "reference", o, cells=0), undrogued("2022-01-01", o)
    o = np.datetime64("2022-07-01T06", "s"); a = ROOT / "artifacts" / "hycom-gofs31-surface-2022-07-01-41steps"
    m = read_manifest(a); u, v = read_vector_field(a, m["fields"][0])
    g0 = RegularGrid.from_dict(m["grid"])
    if factor > 1:                                         # the coarser level of the page, made the same way
        q = np.where(np.isfinite(u) & np.isfinite(v), np.rint(np.stack([u, v]) * 1000), webpack.MISSING).astype(np.int16)
        b = np.stack([webpack.block_mean(q[:, t], factor) for t in range(q.shape[1])], 1)
        u, v = (np.where(x == webpack.MISSING, np.nan, x / 1000).astype(np.float32) for x in b); g0 = webpack.coarse_grid(g0, factor)
    w = np.load(ROOT / "data" / "era5_2022-07.npz")
    g = RegularGrid(float(w["lat"][0]), 1.0, len(w["lat"]), 0.0, 1.0, len(w["lon"]))
    return as_film(m["valid_times"], o, g0, u, v), as_film(w["time"], o, g, w["u"], w["v"], 0), undrogued("2022-07-01", o)


def cases(cur: Film, buoys: dict) -> list[dict]:
    """Every start of every drifter that has model water (not filled in from beside it) there."""
    out = []
    for s in STARTS:
        k = int(s // 6); la, lo = buoys["lat"][k], buoys["lon"][k]
        u, v = cur.at(s)(la, lo)
        for j in np.flatnonzero(np.isfinite(u)):
            out.append({"id": buoys["id"][j], "t0": s, "lat": la[j], "lon": lo[j], "speed": float(np.hypot(u[j], v[j])),
                        "to": [(buoys["lat"][k + L // 6, j], buoys["lon"][k + L // 6, j]) for L in LEADS]})
    return out


def errors(cur, wind, cs, a, lead=2, thing=CORK):
    """Distance (km) of one particle per case from the drifter; NaN if it left the data."""
    e = np.full(len(cs), np.nan)
    for s in STARTS:
        i = [k for k, c in enumerate(cs) if c["t0"] == s]
        r = drift([cs[k]["lat"] for k in i], [cs[k]["lon"] for k in i], s, LEADS[lead], cur, wind, thing, windage=a)
        to = np.array([cs[k]["to"][lead] for k in i])
        e[i] = np.where(r.fate == 0, distance_km(r.lat[-1], r.lon[-1], to[:, 0], to[:, 1]), np.nan)
    return e


def ranks(cur, wind, cs, a, doubt, members=200, seed=11):
    """rank_in of every drifter in its own crowd, (case, lead)."""
    out = np.full((len(cs), len(LEADS)), np.nan)
    for s in STARTS:
        i = [k for k, c in enumerate(cs) if c["t0"] == s]
        la, lo = (np.repeat([cs[k][q] for k in i], members) for q in ("lat", "lon"))
        r = drift(la, lo, s, 72, cur, wind, CORK, windage=a, doubt=doubt, seed=seed + s)
        for j, L in enumerate(LEADS):
            x, y = r.lat[L].reshape(len(i), members), r.lon[L].reshape(len(i), members)
            alive = (r.when > L).reshape(len(i), members)
            for n, k in enumerate(i):
                if alive[n].mean() > 0.5:
                    out[k, j] = rank_in(x[n][alive[n]], y[n][alive[n]], cs[k]["to"][j])
    return out


def by_drifter(cs, x, f, n=10000, seed=0):
    """Statistic f of x with a 95 % interval from resampling drifters, not cases."""
    ids = np.array([c["id"] for c in cs]); ok = np.isfinite(x); names, at = np.unique(ids[ok], return_inverse=True); x = np.asarray(x, float)[ok]
    groups = [np.flatnonzero(at == k) for k in range(len(names))]; rng = np.random.default_rng(seed)
    b = [f(x[np.concatenate([groups[k] for k in rng.integers(0, len(names), len(names))])]) for _ in range(n)]
    return {"value": float(f(x)), "low": float(np.percentile(b, 2.5)), "high": float(np.percentile(b, 97.5)), "cases": int(ok.sum()), "drifters": len(names)}


def _share(job):
    doubt, a, seed = job
    r = ranks(CUR, WIND, SOME, a, doubt, members=100, seed=seed)
    return [float(np.nanmean(r[:, j] < q)) for q in (0.5, 0.9) for j in range(3)]


def fit() -> None:
    global CUR, WIND, SOME
    CUR, WIND, buoys = window("january"); cs = cases(CUR, buoys); print(buoys["count"], len(cs), "cases", flush=True)
    # the page can also run on currents averaged over 2 x 2 or 4 x 4 cells
    levels = {f"{0.24 * k:.2f}": float(np.nanmedian(errors(web_film("hycom", "external", np.datetime64("2022-01-01T06", "s"), k), WIND, cs, 0.01))) for k in (1, 2, 4)}
    shares = np.arange(0, 0.0401, 0.0025); e = np.stack([errors(CUR, WIND, cs, a) for a in shares])
    ok = np.isfinite(e).all(0); med = np.median(e[:, ok], 1); a = float(shares[np.argmin(med)])
    print("median distance at 72 h by share of the wind:", {f"{100 * x:.2f}%": round(float(m), 1) for x, m in zip(shares, med)}, flush=True)
    SOME = [c for k, c in enumerate(cs) if k % 2 == 0]        # half of the cases are enough to choose three numbers
    want = np.array([0.5] * 3 + [0.9] * 3); best = None
    grid = [Doubt(s, b, T) for s in STILLS for b in PARTS for T in MEMORY]
    with ProcessPoolExecutor(4) as pool:                       # the fields are inherited by fork
        for d, got in zip(grid, pool.map(_share, [(d, a, 11) for d in grid])):
            miss = float(((np.array(got) - want) ** 2).sum())
            print(d, np.round(got, 2), round(miss, 4), flush=True)
            if best is None or miss < best[0]:
                best = (miss, d, got)
    out = {"window": "2022-01-01T06Z to 2022-01-11T06Z", "drifters": buoys["count"], "cases": len(cs), "windage": a,
           "median_km_72h_by_windage": {f"{x:.4f}": float(m) for x, m in zip(shares, med)}, "doubt": asdict(best[1]), "median_km_72h_by_cell_of_the_currents": levels,
           "shares_50_at_24_48_72_then_90": best[2]}
    write("fit", out)


def test(factor: int) -> None:
    f = json.loads(OUT.read_text())["fit"]; a, doubt = f["windage"], Doubt(**f["doubt"])
    cur, wind, buoys = window("july", factor); cs = cases(cur, buoys); print(buoys["count"], len(cs), "cases", flush=True)
    speed = np.array([c["speed"] for c in cs]); cut = np.quantile(speed, (1 / 3, 2 / 3)); third = np.digitize(speed, cut)
    r = ranks(cur, wind, cs, a, doubt)
    inside = {f"{int(100 * q)}% region, {L} h": by_drifter(cs, np.where(np.isfinite(r[:, j]), r[:, j] < q, np.nan), np.mean)
              for q in (0.5, 0.9) for j, L in enumerate(LEADS)}
    thirds = {name: by_drifter(cs, np.where((third == k) & np.isfinite(r[:, 2]), r[:, 2] < 0.9, np.nan), np.mean)
              for k, name in enumerate(("slowest third", "middle third", "fastest third"))}
    far = {}
    for j, L in enumerate(LEADS):
        e, dry = errors(cur, wind, cs, a, j), errors(cur, wind, cs, 0.0, j); to = np.array([c["to"][j] for c in cs])
        stay = np.where(np.isfinite(e), distance_km(np.array([c["lat"] for c in cs]), np.array([c["lon"] for c in cs]), to[:, 0], to[:, 1]), np.nan)
        far[f"{L} h"] = {"model": by_drifter(cs, e, np.median), "currents alone": by_drifter(cs, dry, np.median), "staying put": by_drifter(cs, stay, np.median),
                         "currents alone minus model": by_drifter(cs, dry - e, np.median), "staying put minus model": by_drifter(cs, stay - e, np.median)}
    write("test" if factor == 2 else "test at 0.24 deg", {"currents": f"{0.24 * factor:.2f} deg", "window": "2022-07-01T06Z to 2022-07-11T06Z", "drifters": buoys["count"], "cases": len(cs), "left the data": int(np.isnan(r[:, 2]).sum()),
                   "inside": inside, "inside the 90% region at 72 h by speed of the current": thirds, "speed_cuts_m_s": cut.tolist(), "median_km": far})


STILLS, PARTS, MEMORY = (0.06, 0.08, 0.10, 0.12), (0.3, 0.45, 0.6, 0.75), (12, 24, 48)     # a first look with shares from 0.15 and memories to 96 h had its best at an edge


def write(key, value) -> None:
    d = json.loads(OUT.read_text()) if OUT.exists() else {}
    d[key] = value; OUT.write_text(json.dumps(d, indent=1)); print(json.dumps(value, indent=1))


if __name__ == "__main__":
    ap = argparse.ArgumentParser(); ap.add_argument("what", choices=("fit", "test")); arg = ap.parse_args()
    fit() if arg.what == "fit" else (test(2), test(1))
