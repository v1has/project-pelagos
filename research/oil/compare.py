"""Adrift on the shared inputs, and the scores of all models. Plan: docs/experiments/oil-models-plan.md.

    python research/oil/compare.py adrift     # runs Adrift (pelagos/drift.py, untouched): O-A, O-A-still, O-A-fine
    python research/oil/compare.py score      # docs/experiments/oil-models.json, from data/oil/runs/
"""

from __future__ import annotations

import json
import sys
import time
from concurrent.futures import ProcessPoolExecutor
from dataclasses import replace
from pathlib import Path

import netCDF4
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT), str(ROOT / "scripts")]

import check_drift_oil as c  # noqa: E402
from pelagos.drift import AFLOAT, Film, drift  # noqa: E402
from pelagos.geo import RegularGrid  # noqa: E402
from pelagos.shore import read  # noqa: E402

OIL = ROOT / "data" / "oil"; RUNS = OIL / "runs"; OUT = ROOT / "docs" / "experiments" / "oil-models.json"
LEADS = (24, 48, 72)
S = {k: v for k, v in np.load(OIL / "starts.npz").items()} if (OIL / "starts.npz").exists() else {}


def film(name, a, b):
    with netCDF4.Dataset(OIL / "nc" / f"{name}.nc") as d:
        t, la, lo = (np.asarray(d[k][:], float) for k in ("time", "lat", "lon")); u, v = (np.asarray(d[k][:], np.float32) for k in (a, b))
    t0 = float((c.T0 - np.datetime64("2000-01-01", "s")) / np.timedelta64(1, "s"))
    return Film((t - t0) / 3600, RegularGrid(float(la[0]), float((la[-1] - la[0]) / (len(la) - 1)), len(la), float(lo[0]), float((lo[-1] - lo[0]) / (len(lo) - 1)), len(lo)), u, v)      # until 27 Dec 2026: the first gap, stored rounded; see audit-results.md


CASES = {"O-A": ("coarse", 10.0), "O-A-still": ("coarse", 0.0), "O-A-fine": ("fine", 10.0)}


def one(job):
    name, i = job; sea, walk = CASES[name]; day = S["day"][i]; f = RUNS / f"adrift-{name}" / f"{day}.npz"
    if f.exists():
        return
    t0 = time.time(); start = float((day - c.T0.astype("datetime64[D]")) / np.timedelta64(1, "h")) + 18
    r = drift(S["lat"][i], S["lon"][i], start, 72, SEA[sea], WIND, replace(c.OIL, walk=walk), windage=0.03, land=LAND, delay_h=S["wait"], seed=5); out = {}
    for L in LEADS:
        out |= {f"lat{L}": r.lat[L], f"lon{L}": r.lon[L], f"on{L}": (r.fate_at(L) == AFLOAT) & (S["wait"] <= L)}
    f.parent.mkdir(parents=True, exist_ok=True); np.savez_compressed(f, **out, fate=r.fate, when=r.when, seconds=time.time() - t0)


def adrift(names):
    global SEA, WIND, LAND
    WIND, LAND = film("wind_2010", "uw", "vw"), read()
    for sea in {CASES[n][0] for n in names}:
        SEA = {sea: film(f"current_{sea}_2010", "u", "v")}
        with ProcessPoolExecutor(4) as pool:
            list(pool.map(one, [(n, i) for n in names if CASES[n][0] == sea for i in range(len(S["day"]))], chunksize=4))


# ------------------------------------------------------------------ scores
def print_of(lat, lon, w, area):
    """The cells with the most oil per km2, as many as cover `area`: check_drift_oil.footprint, with weights."""
    r, k = np.floor((lat - c.LAT0) / c.STEP).astype(int), np.floor((lon - c.LON0) / c.STEP).astype(int); ok = (r >= 0) & (r < c.ROWS) & (k >= 0) & (k < c.COLS)
    h = np.zeros((c.ROWS, c.COLS)); np.add.at(h, (r[ok], k[ok]), w[ok]); d = (h / c.AREA).ravel()
    order = np.lexsort((np.random.default_rng(0).permutation(d.size), -d)); a = np.cumsum(c.AREA.ravel()[order]); take = order[(a <= area) & (d[order] > 0)]
    out = np.zeros(d.size, bool); out[take] = True
    return out.reshape(h.shape)


def fss(a, b, half=2):
    """Fractions skill score (Roberts and Lean 2008) with a square of 5 by 5 cells, about 25 km."""
    def share(m):
        s = np.pad(m.astype(float), ((half + 1, half), (half + 1, half))).cumsum(0).cumsum(1); n = 2 * half + 1
        return (s[n:, n:] - s[:-n, n:] - s[n:, :-n] + s[:-n, :-n]) / n ** 2
    f, o = share(a), share(b)
    return float(1 - ((f - o) ** 2).sum() / ((f ** 2).sum() + (o ** 2).sum()))


def boot(x, level=95.0, n=20000):
    x = np.asarray(x); rng = np.random.default_rng(0); m = len(x); i = (rng.integers(0, m, (n, int(np.ceil(m / 5)), 1)) + np.arange(5)).reshape(n, -1)[:, :m] % m
    b = np.median(x[i], 1); e = (100 - level) / 2
    return [round(float(v), 4) for v in (np.median(x), np.percentile(b, e), np.percentile(b, 100 - e))]


def day_scores(job):
    model, i = job; day = S["day"][i]; was = c.cells(DAYS[day]); size = float((c.AREA * was).sum()); out = {}
    z = None if model == "stay" else np.load(RUNS / model / f"{day}.npz")
    for L in LEADS:
        then = DAYS.get(day + np.timedelta64(L // 24, "D"))
        if then is None:
            continue
        o = c.cells(then)
        if z is None:
            f, extra = was, {}
        else:
            on = z[f"on{L}"] & np.isfinite(z[f"lat{L}"]); w = np.ones(len(on))
            if f"mass{L}" in z:
                w = np.nan_to_num(z[f"mass{L}"])
            if f"z{L}" in z:
                on = on & (z[f"z{L}"] >= -0.01)
            f = print_of(z[f"lat{L}"][on], z[f"lon{L}"][on], w[on], size); extra = {"cover": float((c.AREA * f).sum()) / size}
        out[L] = {"iou": c.iou(f, o), "fss": fss(f, o), "km": c.apart(c.middle(f), c.middle(o)), **extra}
    return out


def score():
    global DAYS
    DAYS = c.outlines(); models = ["stay"] + sorted(p.name for p in RUNS.iterdir() if len(list(p.glob("*.npz"))) == len(S["day"])); n = len(S["day"])
    with ProcessPoolExecutor(4, initializer=_days, initargs=(DAYS,)) as pool:
        got = list(pool.map(day_scores, [(m, i) for m in models for i in range(n)], chunksize=8))
    by = {m: got[k * n:(k + 1) * n] for k, m in enumerate(models)}; have = {L: [i for i in range(n) if L in by["stay"][i]] for L in LEADS}
    col = lambda m, L, k: np.array([by[m][i][L][k] for i in have[L]])      # noqa: E731
    out = {"starts": {f"{L} h": len(have[L]) for L in LEADS}, "models": {}, "questions": {}}
    for m in models:
        out["models"][m] = {f"{L} h": {k: round(float(np.median(col(m, L, k))), 4) for k in ("iou", "fss", "km")}
                            | {f"{k} minus {q}": boot(col(m, L, k) - col(b, L, k)) for q, b in (("stay", "stay"), ("Adrift", "adrift-O-A")) + ((("full OpenOil", "openoil-O-C"),) if m.startswith("openoil-D") else ()) for k in ("iou", "fss", "km") if m != b and b in by}
                            | {"days better than stay": int((col(m, L, "iou") > col("stay", L, "iou")).sum())} | ({"cover": round(float(np.median(col(m, L, "cover"))), 3)} if m != "stay" else {}) for L in LEADS}
    for q, (a, b) in {"1 OpenOil O-C minus stay": ("openoil-O-C", "stay"), "2 OpenOil O-C minus Adrift O-A": ("openoil-O-C", "adrift-O-A"), "3 PyGNOME O-C minus Adrift O-A": ("gnome-O-C", "adrift-O-A")}.items():
        if a in by:
            d = boot(col(a, 72, "iou") - col(b, 72, "iou"), 100 - 5 / 3); out["questions"][q] = {"overlap at 72 h, median and 98.3 % interval": d, "answer": "better" if d[1] > 0 else "worse" if d[2] < 0 else "no difference shown"}
    out["each"] = {m: [[round(by[m][i][72][k], 3) for k in ("iou", "fss", "km")] if i in have[72] else None for i in range(n)] for m in models}; out["days"] = [str(d) for d in S["day"]]
    out["apart"] = apart(); OUT.write_text(json.dumps(out, indent=1)); show(out)


def _days(d):
    global DAYS
    DAYS = d


def apart():
    """How far the same particle is from itself in another model, no random walk, the 4000 of the slick, afloat in both."""
    out = {}
    for a, b in (("adrift", "gnome"), ("adrift", "openoil"), ("gnome", "openoil")):
        x = {L: [] for L in LEADS}; stuck = []
        for day in S["day"]:
            p, q = (RUNS / f"{m}-O-A-still" / f"{day}.npz" for m in (a, b))
            if not (p.exists() and q.exists()):
                continue
            p, q = np.load(p), np.load(q)
            for L in LEADS:
                k = p[f"on{L}"][:4000] & q[f"on{L}"][:4000]; la, lo, lb, mo = (z[f"{v}{L}"][:4000][k] for z in (p, q) for v in ("lat", "lon"))
                x[L].append(np.hypot(la - lb, (lo - mo) * np.cos(np.radians(la))) * c.DEG_M / 1000)
            stuck.append([4000 - int(z["on72"][:4000].sum()) for z in (p, q)])
        if stuck:
            out[f"{a} - {b}"] = {f"{L} h km [50, 95 %]": [round(float(v), 3) for v in np.percentile(np.concatenate(x[L]), (50, 95))] for L in LEADS} | {"on land, share": [round(float(v) / 4000, 4) for v in np.mean(stuck, 0)]}
    return out


def show(out):
    print(f"{'72 h':24s} overlap    fss     km | overlap minus stay            | overlap minus Adrift          | days  cover")
    for m, v in out["models"].items():
        v = v["72 h"]; f = lambda k: "{:+.3f} [{:+.3f}, {:+.3f}]".format(*v[k]) if k in v else " " * 24      # noqa: E731
        print(f"{m:24s} {v['iou']:.3f}  {v['fss']:.3f}  {v['km']:5.1f} | {f('iou minus stay'):29s} | {f('iou minus Adrift'):29s} | {v['days better than stay']:3d}  {v.get('cover', '')}")
    for m, v in out["models"].items():
        if m.startswith("openoil-D"):
            print(f"{m:24s} minus full OpenOil:", *(f"{k} {v['72 h'][f'{k} minus full OpenOil']}" for k in ("iou", "fss", "km")))
    print(json.dumps(out["questions"], indent=1)); print(json.dumps(out["apart"], indent=1))


if __name__ == "__main__":
    adrift(sys.argv[2:] or ["O-A", "O-A-still"]) if sys.argv[1] == "adrift" else score()
