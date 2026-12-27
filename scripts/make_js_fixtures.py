"""Generate web/tests/fixtures.json: expected values from the tested Python reference
(pelagos.geo / interp / advect / artifact) that the browser tests must reproduce.

    python scripts/make_js_fixtures.py [--drift]       # --drift: only those of the drift engine, the coast and the events
"""

from __future__ import annotations

import base64
import gzip
import hashlib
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
    out["artifact"] = {
        "gz_b64": base64.b64encode(gzip.compress(raw, mtime=0)).decode(),
        "entry": {"file": "x.prediction.i16.gz", "shape": [2, 2, 3, 4], "scale": 0.01, "offset": 0.0,
                  "missing": -32768, "sha256_uncompressed": hashlib.sha256(raw).hexdigest()},
        "expected": nan_to_none(np.where(q == -32768, np.nan, q * 0.01)),
    }

    # ---- 2026-12-18 audit regressions -------------------------------------------------
    # Regional grid (80W..60W): no data outside its longitude span.
    gr = geo.RegularGrid(20.0, 1.0, 11, 280.0, 1.0, 21)
    fr = rng.normal(size=(gr.nlat, gr.nlon))
    r_lat = np.concatenate([rng.uniform(20, 30, 20), [25.0] * 8])
    r_lon = np.concatenate([rng.uniform(-80, -60, 20), [-81.0, -100.0, 0.0, 120.0, -59.0, -60.0, -80.0, 280.5]])
    out["bilinear_regional"] = {
        "grid": gr.to_dict(), "field": nan_to_none(fr), "lat": r_lat.tolist(), "lon": r_lon.tolist(),
        "expected": nan_to_none(interp.bilinear(fr, gr, r_lat, r_lon)),
    }
    # Exact timestamps: a zero-weight neighbour neither contributes nor masks.
    lt = np.array([0.0, 6.0, 12.0, 18.0])
    ls = np.array([[1.0, 2.0], [3.0, 4.0], [5.0, np.nan], [7.0, 8.0]])
    out["lerp_exact"] = {"times": lt.tolist(), "steps": [nan_to_none(x) for x in ls],
                         "cases": [{"t": t, "expected": nan_to_none(interp.lerp_in_time(ls, lt, t))}
                                   for t in (0.0, 3.0, 6.0, 9.0, 12.0, 15.0, 18.0)]}
    # Flow over the pole: rotation about the z axis (0N 90W) at 20 m/s on the great circle.
    from pelagos.advect import local_basis
    lat2, lon2 = np.meshgrid(ga.lats, ga.lons, indexing="ij")
    vel = 20.0 * np.cross([0.0, 0.0, 1.0], geo.latlon_to_xyz(lat2, lon2))
    e, nb = local_basis(lat2, lon2)
    pu, pv = np.sum(vel * e, axis=-1), np.sum(vel * nb, axis=-1)
    q_lat = np.concatenate([rng.uniform(70, 89.9, 24), rng.uniform(-89.9, -70, 24), rng.uniform(-60, 60, 16)])
    q_lon = rng.uniform(-180, 180, 64)
    pdt, pn = 1800.0, 60
    pl, pnn = advect.advect(q_lat, q_lon, pu, pv, ga, pdt, pn, scheme="rk2")
    out["advect_polar"] = {
        "grid": ga.to_dict(), "dt": pdt, "n": pn,
        "formula": "V = 20 m/s * (z x p): rotation about the 0N 90W axis, through both poles",
        "lat0": q_lat.tolist(), "lon0": q_lon.tolist(), "lat_end": pl[-1].tolist(), "lon_end": pnn[-1].tolist(),
    }
    # Release experiments: RK4 tracks in a time-varying field with a land block.
    from pelagos.release import distance_km, release, ring
    gt = geo.RegularGrid(-60.0, 2.0, 61, 0.0, 2.0, 180)
    la2, lo2 = np.meshgrid(gt.lats, gt.lons, indexing="ij")
    rt = [0.0, 6.0, 12.0, 18.0, 24.0]
    ru = np.stack([2.0 * np.cos(np.radians(la2)) + 1.5 * np.sin(np.radians(3 * lo2) + 0.4 * k) for k in range(5)])
    rv = np.stack([1.2 * np.cos(np.radians(2 * lo2) - 0.5 * k) * np.cos(np.radians(la2)) for k in range(5)])
    ru[:, 28:33, 100:104] = np.nan
    rv[:, 28:33, 100:104] = np.nan
    rla = np.concatenate([rng.uniform(-50, 50, 12), [0.0, 0.0]])
    rlo = np.concatenate([rng.uniform(-180, 180, 12), [199.0, 203.0]])     # just west of the land, and on it
    rel = {}
    for name, frozen in (("evolving", False), ("frozen", True)):
        _, xla, xlo = release(ru, rv, rt, gt, rla, rlo, 3.0, 23.0, frozen=frozen)
        rel[name] = [[None if not np.isfinite(a) else [float(a), float(b)] for a, b in zip(xla[:, j], xlo[:, j])] for j in range(len(rla))]
    rgl, rgo = ring(-35.0, 178.0, 40.0)
    out["release"] = {"grid": gt.to_dict(), "times": rt, "t0": 3.0, "t1": 23.0, "land": [28, 33, 100, 104],
                      "formula": "u = 2 cos(lat) + 1.5 sin(3 lon + 0.4 k); v = 1.2 cos(2 lon - 0.5 k) cos(lat)",
                      "lat": rla.tolist(), "lon": rlo.tolist(), **rel,
                      "ring": {"lat": -35.0, "lon": 178.0, "km": 40.0, "points": [[float(a), float(b)] for a, b in zip(rgl, rgo)]},
                      "distance": [{"p": p, "km": float(distance_km(*p))} for p in ([0, 0, 0, 90], [36.14, -69.38, 36.5, -68.0], [10, 179.5, 12, -179.5])]}
    # Vorticity over f at cell centres, with a missing cell and the equatorial band.
    from pelagos.diagnostics import relative_vorticity, rossby_number
    gz = geo.RegularGrid(-80.0, 2.0, 81, 0.0, 2.0, 180)
    la3, lo3 = np.meshgrid(gz.lats, gz.lons, indexing="ij")
    zu = 1.5 * np.sin(np.radians(6 * lo3)) * np.cos(np.radians(la3)) + 0.8 * np.sin(np.radians(5 * la3))
    zv = 1.1 * np.cos(np.radians(8 * lo3)) * np.cos(np.radians(2 * la3))
    zu[60, 30] = zv[60, 30] = np.nan
    ro = rossby_number(relative_vorticity(zu, zv, gz), gz.lats)
    rows = np.concatenate([rng.integers(1, 80, 56), [60, 60, 61, 60, 40, 41, 0, 80]])
    cols = np.concatenate([rng.integers(0, 180, 56), [30, 31, 30, 33, 10, 10, 5, 5]])
    out["rossby"] = {"grid": gz.to_dict(), "u": nan_to_none(np.round(zu, 6)), "v": nan_to_none(np.round(zv, 6)),
                     "lat": gz.lats[rows].tolist(), "lon": gz.lons[cols].tolist(), "expected": nan_to_none(ro[rows, cols])}
    # Manifest validation: the browser validator must agree with Python on every case.
    sys.path.insert(0, str(ROOT / "tests"))
    from manifest_cases import _DELETE, BAD, _mutate, _valid_manifest  # noqa: E402
    from pelagos.artifact import ArtifactError, validate_manifest  # noqa: E402
    cases = [{"label": "valid", "manifest": _valid_manifest(), "ok": True}]
    for path, value in BAD:
        m = _mutate(list(path), value)
        try:
            text = json.dumps(m, allow_nan=False)
        except ValueError:
            continue  # NaN/Infinity cannot occur in JSON the browser parses
        try:
            validate_manifest(m)
            ok = True
        except ArtifactError:
            ok = False
        cases.append({"label": ".".join(map(str, path)) + "=" + ("<deleted>" if value is _DELETE else str(value)[:30]), "manifest": json.loads(text), "ok": ok})
    out["manifest_cases"] = cases
    out["web"] = web_fixture()
    out["layers"] = layers_fixture()

    dest = ROOT / "web" / "tests" / "fixtures.json"
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text(json.dumps(out, separators=(",", ":")), encoding="utf-8")
    print(f"wrote {dest} ({dest.stat().st_size / 1e6:.2f} MB)")


def layers_fixture() -> dict:
    """Two small static layers, their files, samples read by Python, and its verdict on bad indexes."""
    import tempfile
    from pelagos import layers
    from pelagos.artifact import ArtifactError
    from layer_cases import BAD, DELETE, make_layers, mutate
    with tempfile.TemporaryDirectory() as d:
        ix = make_layers(Path(d))
        files = {lv["file"]: base64.b64encode((Path(d) / lv["file"]).read_bytes()).decode() for la in ix["layers"] for lv in la["levels"]}
        (Path(d) / "index.json").write_text(json.dumps(ix))
        a, b, _, _ = layers.read_layer(Path(d), "ground")
    cases = []
    for path, value in BAD:
        m = mutate(ix, path, value)
        try:
            layers.validate_index(m)
            ok = True
        except ArtifactError:
            ok = False
        cases.append({"label": ".".join(map(str, path)) + "=" + ("<deleted>" if value is DELETE else str(value)[:30]), "index": m, "ok": ok})
    return {"index": ix, "files": files, "cases": cases, "ground_row_20": [a[20].tolist(), b[20].tolist()]}


def web_fixture() -> dict:
    """A small web derivative built by pelagos.webpack, and index mutations with Python's
    verdict on each, for the browser suite to reproduce."""
    import copy
    import tempfile
    sys.path.insert(0, str(ROOT / "tests"))
    from pelagos import webpack
    from pelagos.artifact import ArtifactError
    from web_cases import BAD_INDEX, make_artifact
    old, webpack.FINE_GRID_CELLS = webpack.FINE_GRID_CELLS, 1000
    try:
        with tempfile.TemporaryDirectory() as d:
            web = webpack.build(make_artifact(Path(d)), log=lambda *_: None).parent
            ix = json.loads((web / "index.json").read_text())
            f = ix["fields"][0]
            chunks = {c["file"]: base64.b64encode((web / c["file"]).read_bytes()).decode()
                      for lv in f["levels"] for c in lv["chunks"] if lv["factor"] != 1 or c["file"].endswith("0000.bin.gz")}
            q = webpack.read_chunk(web, ix, f, 1, 0)
            inter = q.transpose(1, 2, 0).astype("<i2").tobytes()
    finally:
        webpack.FINE_GRID_CELLS = old
    cases = []
    for path, value in BAD_INDEX:
        m = copy.deepcopy(ix)
        o = m
        for k in path[:-1]:
            o = o[k]
        o[path[-1]] = value
        try:
            webpack.validate_web_index(m)
            ok = True
        except ArtifactError:
            ok = False
        cases.append({"path": list(path), "value": value, "ok": ok})
    return {"index": ix, "chunks": chunks, "native0_sha256": hashlib.sha256(inter).hexdigest(), "cases": cases}


def drift_fixtures() -> None:
    sys.path.insert(0, str(ROOT / "tests"))
    import drift_cases
    p = ROOT / "web" / "tests" / "drift-fixtures.json"
    p.write_text(json.dumps(drift_cases.fixture(), separators=(",", ":")) + "\n", encoding="utf-8", newline="\n"); print(f"wrote {p} ({p.stat().st_size / 1e6:.2f} MB)")


def event_fixture() -> None:
    """An invented event of another sort, for web/tests/event-tests.js."""
    import base64
    import tempfile
    import test_events
    from pelagos import events
    with tempfile.TemporaryDirectory() as tmp:
        head = events.save(Path(tmp), *test_events.wave()); z = (Path(tmp) / "event.bin.gz").read_bytes()
    p = ROOT / "web" / "tests" / "event-fixture.json"; p.write_text(json.dumps({"head": head, "bin": base64.b64encode(z).decode(), "bad": [[list(a), b] for a, b in test_events.BAD]}, separators=(",", ":")) + "\n", encoding="utf-8", newline="\n"); print(f"wrote {p}")


if __name__ == "__main__":
    if "--drift" not in sys.argv:
        main()
    drift_fixtures()
    event_fixture()
