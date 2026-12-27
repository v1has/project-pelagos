"""Build web/data/adrift/: what the experiment "adrift" is held against on the page.

    python scripts/build_adrift.py          # after scripts/check_drift_oil.py; the sources are those of the two checks

buoys.json   852 drifters without a drogue, 1 to 11 January 2022, a position every 6 hours (NOAA AOML). These are the buoys
             the doubt was fitted on; the test on others is in docs/experiments/adrift-buoys.json.
spill.json   three starts of the Deepwater Horizon check: the days at the 90th, the 50th and the 10th percentile of "model
             minus staying put" at 72 h, that is a good, a middling and a bad day of the model. Outlines by NOAA/NESDIS.
spill.bin.gz currents (HYCOM, every second point of 1/25 degree) and wind (ERA5, 0.5 degree) of those days, every 6 h, int16.
"""

from __future__ import annotations

import gzip
import hashlib
import json
import sys
from pathlib import Path

import numpy as np
import shapely

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT), str(ROOT / "scripts")]
import check_drift_buoys as buoys  # noqa: E402
import check_drift_oil as oil  # noqa: E402

OUT, SCALE, MISSING = ROOT / "web" / "data" / "adrift", 0.005, -32768
BOX = (25.0, 31.0, -93.0, -83.0)
LEAK = 3 / 10


def save(name, d):
    p = OUT / name; p.write_text(json.dumps(d, separators=(",", ":")) + "\n", encoding="utf-8", newline="\n"); print(name, p.stat().st_size)


def drifters() -> None:
    b = buoys.undrogued("2022-01-01", np.datetime64("2022-01-01T06", "s")); rows = []
    for j in range(len(b["id"])):
        la, lo = np.rint(b["lat"][:, j] * 100).astype(int), np.rint(np.unwrap(b["lon"][:, j], period=360) * 100).astype(int)
        rows.append([[int(la[0]), *map(int, np.diff(la))], [int(lo[0]), *map(int, np.diff(lo))]])
    save("buoys.json", {"format": "pelagos-buoys", "format_version": 1, "start": "2022-01-01T06:00:00Z", "step_hours": 6, "steps": 41, "unit_deg": 0.01,
                        "source": "NOAA AOML Global Drifter Program, 6-hourly (drifter_6hour_qc); drifters that had lost their drogue", "buoys": rows})


def cut(film, box, every, hours):
    g = film.grid; r = np.flatnonzero((g.lats >= box[0] - 1e-6) & (g.lats <= box[1] + 1e-6))[::every]; lon = (g.lon0 + g.dlon * np.arange(g.nlon) + 180) % 360 - 180
    c = np.flatnonzero((lon >= box[2] - 1e-6) & (lon <= box[3] + 1e-6))[::every]; k = [int(np.flatnonzero(film.hours == h)[0]) for h in hours]
    a = np.stack([x[k][:, r][:, :, c] for x in (film.u, film.v)], 1); q = np.where(np.isfinite(a), np.rint(a / SCALE), MISSING).astype("<i2")
    return q, {"lat0": round(float(g.lats[r[0]]), 4), "dlat": round(g.dlat * every, 4), "nlat": len(r), "lon0": round(float(lon[c[0]]), 4), "dlon": round(g.dlon * every, 4), "nlon": len(c)}


def shuffled(q):
    b = q.tobytes(); return b[0::2] + b[1::2]


def rings(p):
    """Outer edges and the edges of the holes (the page fills them even-odd); specks below about 5 km2 are left out."""
    return [[[int(round(100 * y)), int(round(100 * x))] for x, y in r.coords] for q in shapely.get_parts(p) if q.geom_type == "Polygon" and q.area > 0.0005
            for r in (q.exterior, *(h for h in q.interiors if shapely.Polygon(h).area > 0.0005))]


def spill() -> None:
    res = json.loads(oil.OUT.read_text()); days = res["days"]; e = [(x[0] - x[1], d, x) for d, x in zip(days, res["each"]["72 h"]) if x]; e.sort()
    pick = [e[round(q * (len(e) - 1))] for q in (0.9, 0.5, 0.1)]; cur, wind = oil.films(); outl = oil.outlines(); blob, cases = [], []
    for (gain, day, x), name in zip(pick, ("a good day", "a middling day", "a bad day")):
        d = np.datetime64(day); t0 = float((d - oil.T0.astype("datetime64[D]")) / np.timedelta64(1, "h")) + 18; H = [t0 + h for h in range(0, 73, 6)]
        qc, gc = cut(cur, BOX, 2, H); qw, gw = cut(wind, BOX, 2, H); blob += [shuffled(qc), shuffled(qw)]
        shapes = {}
        for k in range(4):
            p = outl.get(d + np.timedelta64(k, "D"))
            if p is not None:
                shapes[str(24 * k)] = rings(shapely.simplify(p, 0.008))
        cases.append({"name": name, "start": f"{day}T18:00:00Z", "current": gc, "wind": gw, "outlines": shapes, "python": {"overlap": x[0], "stay": x[1]}})
    raw = b"".join(blob); z = gzip.compress(raw, 9, mtime=0); (OUT / "spill.bin.gz").write_bytes(z); r72 = res["72 h"]["overlap"]
    save("spill.json", {"format": "pelagos-spill", "format_version": 1, "step_hours": 6, "steps": 13, "scale": SCALE, "missing": MISSING, "bytes": len(z), "raw_bytes": len(raw), "sha256": hashlib.sha256(z).hexdigest(),
                        "well": list(oil.WELL), "leak": LEAK, "cell": oil.STEP, "days": r72["model"]["days"], "days_model_better": r72["days the model is better"], "median_overlap": round(r72["model"]["median"], 3), "median_stay": round(r72["staying put"]["median"], 3),
                        "source": "Outlines: NOAA/NESDIS daily composites. Currents: HYCOM Gulf of Mexico reanalysis (GOMu0.04 expt_50.1). Wind: ERA5 (ECMWF/Copernicus).", "cases": cases})
    print(len(z), [(c["name"], c["start"], c["python"], list(c["outlines"]), sum(len(r) for r in c["outlines"]["0"])) for c in cases])


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True); drifters(); spill()
