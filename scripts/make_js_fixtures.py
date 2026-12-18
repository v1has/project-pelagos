"""Generate web/tests/fixtures.json: expected values from the tested Python reference
(pelagos.geo / interp / advect / artifact) that the browser tests must reproduce.

    python scripts/make_js_fixtures.py
"""

from __future__ import annotations

import base64
import gzip
import json
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from pelagos import advect, geo, interp  # noqa: E402
from pelagos.artifact import quantize  # noqa: E402


def nan_to_none(a):
    a = np.asarray(a, dtype=np.float64)
    return [None if not np.isfinite(x) else float(x) for x in a.ravel()]


def main() -> None:
    rng = np.random.default_rng(42)
    out: dict = {}

    pts = [(0, 0), (0, 90), (0, -90), (45, 10), (-33.5, 151.2), (89.9, -179.9), (-90, 0)]
    out["latlon_to_xyz"] = [{"lat": a, "lon": b, "xyz": [float(x) for x in geo.latlon_to_xyz(a, b)]} for a, b in pts]

    # Small periodic grid with a missing cell, like a land point.
    g = geo.RegularGrid(-60.0, 3.0, 41, 0.0, 4.0, 90)
    f = rng.normal(size=(g.nlat, g.nlon)).astype(np.float64)
    f[20, 45] = np.nan
    q_lat = np.concatenate([rng.uniform(-60, 60, 40), [-61.0, 61.0, 0.0, 0.0, 0.0, 1.5]])
    q_lon = np.concatenate([rng.uniform(-180, 180, 40), [10.0, 10.0, 358.0, -1.0, 179.9, 180.0]])
    out["bilinear"] = {
        "grid": g.to_dict(), "field": nan_to_none(f), "lat": q_lat.tolist(), "lon": q_lon.tolist(),
        "expected": nan_to_none(interp.bilinear(f, g, q_lat, q_lon)),
    }
    times = [0.0, 6.0, 12.0, 24.0]
    out["time_weights"] = [{"times": times, "t": t, "expected": list(map(float, interp.time_weights(np.array(times), t)))}
                           for t in (-3.0, 0.0, 3.0, 6.0, 7.5, 23.0, 24.0, 30.0)]

    # GPU advection vs the RK2 reference: a smooth, divergent, rotating field.
    ga = geo.RegularGrid(-90.0, 1.0, 181, 0.0, 1.0, 360)
    lat2, lon2 = np.meshgrid(ga.lats, ga.lons, indexing="ij")
    u = 12 * np.cos(np.radians(lat2)) + 6 * np.sin(np.radians(2 * lon2)) * np.cos(np.radians(lat2))
    v = 5 * np.sin(np.radians(3 * lon2)) * np.cos(np.radians(lat2)) ** 2
    plat = rng.uniform(-70, 70, 64)
    plon = rng.uniform(-180, 180, 64)
    dt, n = 1800.0, 60
    tl, tn = advect.advect(plat, plon, u, v, ga, dt, n, scheme="rk2")
    out["advect"] = {
        "grid": ga.to_dict(), "dt": dt, "n": n,
        # The browser test rebuilds u, v from this formula on the same grid.
        "formula": "u = 12 cos(lat) + 6 sin(2 lon) cos(lat); v = 5 sin(3 lon) cos(lat)^2",
        "lat0": plat.tolist(), "lon0": plon.tolist(), "lat_end": tl[-1].tolist(), "lon_end": tn[-1].tolist(),
    }

    # Artifact decode: a tiny int16 gzip payload and its manifest entry.
    vals = rng.normal(scale=5, size=(2, 2, 3, 4))
    vals[0, 0, 1, 2] = np.nan
    q = quantize(vals, 0.01, 0.0)
    raw = q.astype("<i2").tobytes()
    import hashlib
    out["artifact"] = {
        "gz_b64": base64.b64encode(gzip.compress(raw, mtime=0)).decode(),
        "entry": {"file": "x.prediction.i16.gz", "shape": [2, 2, 3, 4], "scale": 0.01, "offset": 0.0,
                  "missing": -32768, "sha256_uncompressed": hashlib.sha256(raw).hexdigest()},
        "expected": nan_to_none(np.where(q == -32768, np.nan, q * 0.01)),
    }

    dest = ROOT / "web" / "tests" / "fixtures.json"
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text(json.dumps(out, separators=(",", ":")), encoding="utf-8")
    print(f"wrote {dest} ({dest.stat().st_size / 1e6:.2f} MB)")


if __name__ == "__main__":
    main()
