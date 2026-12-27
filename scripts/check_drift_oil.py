"""Test B of docs/experiments/adrift-plan.md: the drift engine against the oil of the Deepwater Horizon, 2010.

    python scripts/fetch_drift_sources.py gulf | wind-2010 | oil       # about 100 MB from HYCOM, ERA5 and NOAA/NESDIS
    python scripts/check_drift_oil.py                                  # about a minute; writes docs/experiments/adrift-oil.json

Nothing is fitted here.
"""

from __future__ import annotations

import io
import json
import re
import sys
import zipfile
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
import shapefile
import shapely
from pyproj import CRS, Transformer
from shapely.geometry import shape
from shapely.ops import unary_union

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from pelagos.drift import AFLOAT, DEG_M, Film, Thing, drift, fill  # noqa: E402
from pelagos.geo import RegularGrid  # noqa: E402
from pelagos.shore import read  # noqa: E402

DATA, OUT = ROOT / "data", ROOT / "docs" / "experiments" / "adrift-oil.json"
T0 = np.datetime64("2010-05-17T00", "s")
WELL, OIL, N = (28.738, -88.366), Thing("oil", walk=10.0), 4000
STEP, LAT0, LON0, ROWS, COLS = 0.05, 24.0, -96.0, 142, 280             # cells of the comparison
FIRST, LAST, LEADS = np.datetime64("2010-05-17"), np.datetime64("2010-07-12"), (24, 48, 72)
SHARES = (0.0, 0.01, 0.02, 0.03, 0.04, 0.05)


def films() -> tuple[Film, Film]:
    ax = np.load(DATA / "gulf2010" / "axes.npz"); f = sorted((DATA / "gulf2010").glob("uv_*.npz"))
    uv = [np.concatenate([np.load(x)[k] for x in f]).astype(np.float32) for k in "uv"]
    uv = [np.where(x <= -30000, np.nan, x * 1e-3).astype(np.float32) for x in uv]
    assert len(uv[0]) == len(ax["time"]) and np.nanmax(np.abs(uv[0])) < 4
    both = [fill(a, b, 3) for a, b in zip(*uv)]
    h = (ax["time"] - T0) / np.timedelta64(1, "h"); dy, dx = (float(np.diff(ax[k]).mean()) for k in ("lat", "lon"))
    assert np.allclose(np.diff(ax["lat"]), dy, atol=1e-4) and np.allclose(np.diff(ax["lon"]), dx, atol=1e-4)
    cur = Film(h, RegularGrid(float(ax["lat"][0]), dy, len(ax["lat"]), float(ax["lon"][0]), dx, len(ax["lon"])), *(np.stack([b[k] for b in both]).astype(np.float32) for k in (0, 1)))
    w = np.load(DATA / "era5_gulf_2010.npz")
    return cur, Film((w["time"] - T0) / np.timedelta64(1, "h"), RegularGrid(float(w["lat"][0]), 0.25, len(w["lat"]), float(w["lon"][0]), 0.25, len(w["lon"])), w["u"], w["v"])


def outlines() -> dict:
    """day -> polygon in lon, lat. A day whose file cannot be read is left out."""
    out = {}
    for p in sorted((DATA / "dwh" / "composites").glob("*.zip")):
        day = np.datetime64(re.sub(r"(\d{4})(\d\d)(\d\d).*", r"\1-\2-\3", p.name)); z = zipfile.ZipFile(p)
        base = next(x for x in z.namelist() if x.lower().endswith(".shp"))[:-4]
        part = lambda e: io.BytesIO(z.read(next(x for x in z.namelist() if x.lower() == (base + e).lower())))      # noqa: E731
        try:
            r = shapefile.Reader(shp=part(".shp"), dbf=part(".dbf"), shx=part(".shx")); T = Transformer.from_crs(CRS.from_wkt(part(".prj").read().decode()), 4326, always_xy=True)
            out[day] = unary_union([shapely.transform(shape(s.__geo_interface__), T.transform, interleaved=False).buffer(0) for s in r.shapes() if s.shapeType])
        except Exception as e:
            print(day, "cannot be read:", type(e).__name__)
    return out


LAC, LOC = np.meshgrid(LAT0 + STEP * (np.arange(ROWS) + 0.5), LON0 + STEP * (np.arange(COLS) + 0.5), indexing="ij")
AREA = (STEP * DEG_M / 1000) ** 2 * np.cos(np.radians(LAC))


def cells(poly):
    return shapely.contains_xy(poly, LOC, LAC)


def places(poly, n, seed):
    """n places spread evenly over a polygon."""
    x0, y0, x1, y1 = poly.bounds; rng = np.random.default_rng(seed); la, lo = np.empty(0), np.empty(0)
    while len(la) < n:
        y = np.degrees(np.arcsin(rng.uniform(np.sin(np.radians(y0)), np.sin(np.radians(y1)), 20 * n))); x = rng.uniform(x0, x1, 20 * n)
        k = shapely.contains_xy(poly, x, y); la, lo = np.append(la, y[k]), np.append(lo, x[k])
    return la[:n], lo[:n]


def footprint(lat, lon, area):
    """The cells with the most particles, as many as cover `area` (km2)."""
    r, c = np.floor((lat - LAT0) / STEP).astype(int), np.floor((lon - LON0) / STEP).astype(int); ok = (r >= 0) & (r < ROWS) & (c >= 0) & (c < COLS)
    h = np.zeros((ROWS, COLS)); np.add.at(h, (r[ok], c[ok]), 1.0); d = (h / AREA).ravel()
    # cells with equal counts are taken in a fixed but scattered order
    order = np.lexsort((np.random.default_rng(0).permutation(d.size), -d)); a = np.cumsum(AREA.ravel()[order]); take = order[(a <= area) & (d[order] > 0)]
    out = np.zeros(ROWS * COLS, bool); out[take] = True
    return out.reshape(ROWS, COLS)


def iou(a, b):
    return float((AREA * (a & b)).sum() / (AREA * (a | b)).sum())


def middle(m):
    w = AREA * m; return (LAC * w).sum() / w.sum(), (LOC * w).sum() / w.sum()


def apart(p, q):
    return float(np.hypot(p[0] - q[0], (p[1] - q[1]) * np.cos(np.radians(28.7))) * DEG_M / 1000)


def one(job):
    day, how, a = job; start = float((day - T0.astype("datetime64[D]")) / np.timedelta64(1, "h")) + 18.0; poly = DAYS[day]
    la, lo = places(poly, N, 5); well = 3 * N // 10                      # three of ten days' worth of oil
    la, lo = np.append(la, np.full(well, WELL[0])), np.append(lo, np.full(well, WELL[1])); wait = np.append(np.zeros(N), 72.0 * (np.arange(well) + 0.5) / well)
    r = drift(la, lo, start, 72, None if how == "wind alone" else CUR, WIND, OIL, windage=a, land=LAND, delay_h=wait, seed=5)
    was = cells(poly); size = float((AREA * was).sum()); out = {}
    for L in LEADS:
        then = DAYS.get(day + np.timedelta64(L // 24, "D"))
        if then is None:
            continue
        on = (r.fate_at(L) == AFLOAT) & (wait <= L); f, o = footprint(r.lat[L][on], r.lon[L][on], size), cells(then)
        out[L] = {"iou": iou(f, o), "stay": iou(was, o), "km": apart(middle(f), middle(o)), "stay_km": apart(middle(was), middle(o)), "moved": size,
                  "grew": float((AREA * o).sum()) / size}
    return out


def middle_of(days, x, n=10000):
    """Median with a 95 % interval from resampling blocks of five days in a row (circular)."""
    x = np.asarray(x); rng = np.random.default_rng(0); m = len(x); k = int(np.ceil(m / 5))
    i = (rng.integers(0, m, (n, k, 1)) + np.arange(5)).reshape(n, -1)[:, :m] % m; b = np.median(x[i], 1)
    return {"median": float(np.median(x)), "low": float(np.percentile(b, 2.5)), "high": float(np.percentile(b, 97.5)), "days": m}


def main() -> None:
    global CUR, WIND, DAYS, LAND
    (CUR, WIND), DAYS, LAND = films(), outlines(), read()
    starts = [d for d in DAYS if FIRST <= d <= LAST]; ways = [("model", 0.03), ("wind alone", 0.03)] + [("sweep", a) for a in SHARES if a != 0.03]
    jobs = [(d, how, a) for how, a in ways for d in starts]
    with ProcessPoolExecutor(4) as pool:
        got = list(pool.map(one, jobs, chunksize=4))
    n = len(starts); by = {w: got[k * n:(k + 1) * n] for k, w in enumerate(ways)}; out = {"starts": n, "oil_km2": None}
    for L in LEADS:
        m = [(d, x[L]) for d, x in zip(starts, by[ways[0]]) if L in x]; days = [d for d, _ in m]; c = lambda k, w=ways[0]: np.array([x[L][k] for x in by[w] if L in x])      # noqa: E731
        out[f"{L} h"] = {"overlap": {"model": middle_of(days, c("iou")), "staying put": middle_of(days, c("stay")), "model minus staying put": middle_of(days, c("iou") - c("stay")),
                                     "days the model is better": int((c("iou") > c("stay")).sum()),
                                     "currents alone": middle_of(days, c("iou", ("sweep", 0.0))), "wind alone": middle_of(days, c("iou", ("wind alone", 0.03)))},
                         "middle_km": {"model": middle_of(days, c("km")), "staying put": middle_of(days, c("stay_km")), "model minus staying put": middle_of(days, c("km") - c("stay_km")),
                                       "currents alone": middle_of(days, c("km", ("sweep", 0.0))), "wind alone": middle_of(days, c("km", ("wind alone", 0.03)))},
                         "overlap_by_share_of_wind": {f"{a:.2f}": float(np.median(c("iou", ways[0] if a == 0.03 else ("sweep", a)))) for a in SHARES},
                         "area_after_over_before": [float(x) for x in np.percentile(c("grew"), (10, 50, 90))]}
    out["oil_km2"] = [round(got[k][24]["moved"]) if 24 in got[k] else None for k in range(n)]; out["days"] = [str(d) for d in starts]
    out["each"] = {f"{L} h": [[round(x[L][k], 3) for k in ("iou", "stay", "km", "stay_km")] if L in x else None for x in by[ways[0]]] for L in LEADS}
    OUT.write_text(json.dumps(out, indent=1)); print(json.dumps({k: v for k, v in out.items() if k.endswith(" h")}, indent=1))


def look() -> None:
    """Made after the test and not part of it: does the middle of the oil move the way the model says?"""
    (cur, wind), days, land = films(), outlines(), read()
    for L in (24, 72):
        rows = []
        for d in days:
            then = days.get(d + np.timedelta64(L // 24, "D"))
            if not FIRST <= d <= LAST or then is None:
                continue
            start = float((d - T0.astype("datetime64[D]")) / np.timedelta64(1, "h")) + 18; la, lo = places(days[d], 600, 1)
            r = drift(la, lo, start, L, cur, wind, OIL, windage=0.03, land=land, seed=1); on = r.fate == AFLOAT; a, b = middle(cells(days[d])), middle(cells(then))
            rows.append([(b[1] - a[1]) * 97.6, (b[0] - a[0]) * 111.2, (r.lon[-1][on].mean() - lo.mean()) * 97.6, (r.lat[-1][on].mean() - la.mean()) * 111.2])
        x = np.array(rows); print(f"{L} h, {len(x)} starts: correlation of modelled and observed shift, east {np.corrcoef(x[:, 0], x[:, 2])[0, 1]:.2f}, north {np.corrcoef(x[:, 1], x[:, 3])[0, 1]:.2f}")


if __name__ == "__main__":
    look() if sys.argv[1:] == ["look"] else main()
