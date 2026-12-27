"""Test C of docs/experiments/events-plan.md: which coast was oiled? Model landings of 2010 against the shoreline surveys (SCAT).

    python research/events/coast.py        # docs/experiments/events-coast.json
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
import shapefile
import shapely

ROOT = Path(__file__).resolve().parents[2]; sys.path[:0] = [str(ROOT), str(ROOT / "scripts"), str(ROOT / "research" / "oil")]
import check_drift_oil as c  # noqa: E402

SCAT, RUNS, STEP, NEAR = ROOT / "data" / "events" / "scat", ROOT / "data" / "oil" / "runs", 0.1, 15.0
SEEN, UNTIL = {"Light", "Moderate", "Heavy"}, "2010-07-31"


def surveys():
    """[lat, lon, date, oiled]: the middle of each zone walked."""
    out = []
    for f in ("SCAT_Shoreline_All_Surveys_Louisiana_2014_09_30", "SCAT_AllZones_Mobile_2014_0927Sorted"):
        for x in shapefile.Reader(str(SCAT / f), encoding="latin1").iterShapeRecords(fields=["SurvDate", "OilCatCode"]):
            d = str(x.record["SurvDate"])
            if "2010-05-08" <= d <= UNTIL and x.shape.points:
                p = x.shape.points[len(x.shape.points) // 2]; out.append((p[1], p[0], d, x.record["OilCatCode"]))
    return out


def km(la, lo, a, b):
    return 111.195 * np.hypot(la[:, None] - a[None], (lo[:, None] - b[None]) * np.cos(np.radians(la))[:, None])


def landed(case):
    """Places where particles ended on land, all starts."""
    la, lo = [], []
    for f in sorted((RUNS / case).glob("*.npz")):
        z = np.load(f)
        if case.startswith("adrift"):
            k = z["fate"] == 1; la.append(z["lat72"][k]); lo.append(z["lon72"][k])
        elif case.startswith("openoil"):
            k = z["fate"] == "stranded"; la.append(z["elat"][k]); lo.append(z["elon"][k])
        else:
            k = z["status72"] == 3; la.append(z["lat72"][k]); lo.append(z["lon72"][k])                 # 3: on land (gnome.basic_types.oil_status)
    return np.concatenate(la), np.concatenate(lo)


def well(n=12000):
    """Oil let go only at the well, 17 May to 13 July, followed to 16 July: places where it landed."""
    from pelagos.drift import ASHORE, drift
    from pelagos.shore import read
    cur, wind = c.films(); hours = int(cur.hours[-1]); wait = 24.0 * 57 * (np.arange(n) + 0.5) / n
    r = drift(np.full(n, c.WELL[0]), np.full(n, c.WELL[1]), 0.0, hours, cur, wind, c.OIL, windage=0.03, land=read(), delay_h=wait, seed=5); k = r.fate == ASHORE
    print("from the well alone:", {int(f): int((r.fate == f).sum()) for f in np.unique(r.fate)}, "median days to land", round(float(np.median(r.when[k] - wait[k]) / 24), 1)); return r.lat[-1][k], r.lon[-1][k]


def auc(x, y):
    a, b = x[y], x[~y]; return float(((a[:, None] > b[None]) + 0.5 * (a[:, None] == b[None])).mean()) if len(a) and len(b) else np.nan


def main():
    s = surveys(); cells = {}
    for la, lo, _, cat in s:
        cells.setdefault((int(np.floor(la / STEP)), int(np.floor(lo / STEP))), []).append(cat in SEEN)
    key = sorted(cells); la, lo = (np.array([(k[i] + 0.5) * STEP for k in key]) for i in (0, 1)); y = np.array([any(cells[k]) for k in key]); days = np.load(ROOT / "data" / "oil" / "starts.npz")["day"]; lines = c.outlines()
    m = {"near the well": -km(la, lo, np.array([c.WELL[0]]), np.array([c.WELL[1]]))[:, 0]}; near = np.zeros(len(key))
    for d in days:
        g = lines[d]; near += np.array([shapely.distance(shapely.transform(g, lambda p, a=a, b=b: np.stack([(p[:, 0] - b) * np.cos(np.radians(a)), p[:, 1] - a], 1) * 111.195), shapely.Point(0, 0)) for a, b in zip(la, lo)]) <= NEAR
    m["staying put"] = near
    for name, case in (("Adrift", "adrift-O-A"), ("Adrift, 1/100 deg", "adrift-O-A-fine"), ("PyGNOME O-C", "gnome-O-C"), ("OpenOil O-C", "openoil-O-C")):
        a, b = landed(case); m[name] = (km(la, lo, a, b) <= NEAR).sum(1).astype(float); print(name, len(a), "landed")
    a, b = well(); m["Adrift from the well alone"] = (km(la, lo, a, b) <= NEAR).sum(1).astype(float)
    rng, blocks = np.random.default_rng(0), np.floor(lo / 0.5).astype(int); ids = np.unique(blocks); at = [np.flatnonzero(blocks == i) for i in ids]; draws = [np.concatenate([at[j] for j in rng.integers(0, len(ids), len(ids))]) for _ in range(4000)]
    def ci(a, b, level):
        d = [auc(m[a][i], y[i]) - auc(m[b][i], y[i]) for i in draws]; return [round(float(v), 3) for v in (auc(m[a], y) - auc(m[b], y), np.nanpercentile(d, (100 - level) / 2), np.nanpercentile(d, 50 + level / 2))]
    own = lambda a: [round(float(v), 3) for v in np.nanpercentile([auc(m[a][i], y[i]) for i in draws], [2.5, 97.5])]      # noqa: E731
    out = {"surveys": len(s), "places": len(key), "oiled": int(y.sum()), "blocks": len(ids), "AUC, 95 %": {k: [round(auc(v, y), 3), *own(k)] for k, v in m.items()},
           "C1 Adrift minus near the well, 97.5 %": ci("Adrift", "near the well", 97.5), "C2 Adrift minus staying put, 97.5 %": ci("Adrift", "staying put", 97.5),
           "C3 Adrift from the well alone minus near the well, 95 %": ci("Adrift from the well alone", "near the well", 95),
           "looks, 95 %": {f"{k} minus Adrift": ci(k, "Adrift", 95) for k in m if k != "Adrift"},
           "oiled places no path reached": {k: int((y & (m[k] == 0)).sum()) for k in m if k != "near the well"}, "places not oiled that were reached": {k: int((~y & (m[k] > 0)).sum()) for k in m if k != "near the well"}}
    (ROOT / "docs" / "experiments" / "events-coast.json").write_text(json.dumps(out, indent=1)); print(json.dumps(out, indent=1))
    np.savez(ROOT / "data" / "events" / "coast.npz", lat=la, lon=lo, oiled=y, **{k.replace(" ", "_").replace("/", "-"): v for k, v in m.items()})


if __name__ == "__main__":
    main()
