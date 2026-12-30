"""The drifting buoys the doubt of the drift engine was fitted on (the lab, web/src/lab-afloat.js, says how it did on them).

    python scripts/build_adrift.py          # the source is that of scripts/check_drift_buoys.py

docs/experiments/adrift-tracks.json   852 drifters without a drogue, 1 to 11 January 2022, a position every 6 hours (NOAA AOML). These are the buoys
             the doubt was fitted on; the test on others is in docs/experiments/adrift-buoys.json.

The oil of 2010 is an event of its own: scripts/build_event_dwh.py, which uses cut() from here. Until 27 December 2026 this
script also made spill.json, three starts picked by the score of the model; what came of them is in docs/experiments/adrift-oil.json.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT), str(ROOT / "scripts")]
import check_drift_buoys as buoys  # noqa: E402

OUT, SCALE, MISSING = ROOT / "docs" / "experiments", 0.005, -32768
BOX = (25.0, 31.0, -93.0, -83.0)


def save(name, d):
    p = OUT / name; p.write_text(json.dumps(d, separators=(",", ":")) + "\n", encoding="utf-8", newline="\n"); print(name, p.stat().st_size)


def drifters() -> None:
    b = buoys.undrogued("2022-01-01", np.datetime64("2022-01-01T06", "s")); rows = []
    for j in range(len(b["id"])):
        la, lo = np.rint(b["lat"][:, j] * 100).astype(int), np.rint(np.unwrap(b["lon"][:, j], period=360) * 100).astype(int)
        rows.append([[int(la[0]), *map(int, np.diff(la))], [int(lo[0]), *map(int, np.diff(lo))]])
    save("adrift-tracks.json", {"format": "pelagos-buoys", "format_version": 1, "start": "2022-01-01T06:00:00Z", "step_hours": 6, "steps": 41, "unit_deg": 0.01,
                        "source": "NOAA AOML Global Drifter Program, 6-hourly (drifter_6hour_qc); drifters that had lost their drogue", "buoys": rows})


def cut(film, box, every, hours):
    g = film.grid; r = np.flatnonzero((g.lats >= box[0] - 1e-6) & (g.lats <= box[1] + 1e-6))[::every]; lon = (g.lon0 + g.dlon * np.arange(g.nlon) + 180) % 360 - 180
    c = np.flatnonzero((lon >= box[2] - 1e-6) & (lon <= box[3] + 1e-6))[::every]; k = [int(np.flatnonzero(film.hours == h)[0]) for h in hours]
    a = np.stack([x[k][:, r][:, :, c] for x in (film.u, film.v)], 1); q = np.where(np.isfinite(a), np.rint(a / SCALE), MISSING).astype("<i2")
    return q, {"lat0": round(float(g.lats[r[0]]), 4), "dlat": round(g.dlat * every, 4), "nlat": len(r), "lon0": round(float(lon[c[0]]), 4), "dlon": round(g.dlon * every, 4), "nlon": len(c)}


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True); drifters()
