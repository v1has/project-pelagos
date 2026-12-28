"""Six cities for the climb: the ground (DeltaDTM v1.1) and the streets (OpenStreetMap), as small files for the page (web/data/cities).

    python scripts/build_cities.py fetch [city ...]   # streets and elevation tiles, about 135 MB, to data/world
    python scripts/build_cities.py build

The ground is a model of bare earth from radar and laser satellites: over all coasts its mean absolute error is 0.45 m and 91 % of its cells
are right within a metre (Pronk et al. 2024). So the page may show what lies metres below or above the sea, never centimetres, and says so.
Heights are against the EGM2008 geoid, not the local high tide; water is left out (no value) and stays out.
"""
from __future__ import annotations

import gzip
import json
import math
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SRC, OUT = ROOT / "data/world", ROOT / "web/data/cities"
BASE = "https://data.4tu.nl/file/1da2e70f-6c4d-4b03-86bd-b53e789cc629/"
ZIPS = {"cb0b8ee3-b018-4828-a74e-2fb05020b1b6": ["N52E004", "N52E005", "N45E012"], "672eba4c-1334-44c6-8119-8879ded25912": ["S07E106", "N31E121", "N19E072", "N18E072"],
        "037664c6-1494-4889-9689-a56570728320": ["N40W074", "N40W075"]}
# id: centre, width in km, tiles, streets worth drawing
MAIN = "motorway|trunk|primary|secondary|tertiary"
CITIES = {
    "amsterdam": ((52.355, 4.875), 24, ["N52E004", "N52E005"], MAIN),
    "jakarta": ((-6.155, 106.825), 24, ["S07E106"], MAIN),
    "venice": ((45.437, 12.335), 11, ["N45E012"], MAIN + "|residential|unclassified|pedestrian|footway"),
    "shanghai": ((31.225, 121.49), 26, ["N31E121"], MAIN),
    "mumbai": ((18.985, 72.845), 22, ["N18E072", "N19E072"], MAIN),
    "new-york": ((40.715, -73.985), 24, ["N40W075", "N40W074"], MAIN),
}
N = 640                      # cells across
STEP, LOW = 0.25, -10.0      # metres in one count, and what 0 means; 255: water, or no value. 30 m and more is 160: the source stops there.
UNIT = 16383                 # streets: the window is this many units wide
WIDE = {"motorway": 3, "trunk": 3, "primary": 2, "secondary": 2, "tertiary": 1}


def box(name: str) -> tuple[float, float, float, float]:
    (lat, lon), km, *_ = CITIES[name]
    dy = km / 2 / 111.195
    dx = dy / math.cos(math.radians(lat))
    return lon - dx, lat - dy, lon + dx, lat + dy


def fetch_tiles(names: list[str]) -> None:
    """Take single tiles out of the zip files on the server, one request each (remote_zip.py)."""
    from remote_zip import archive, member

    need = {t for n in names for t in CITIES[n][2]}
    (SRC / "dtm").mkdir(parents=True, exist_ok=True)
    for u, tiles in ZIPS.items():
        lack = [t for t in tiles if t in need and not (SRC / "dtm" / f"DeltaDTM_v1_1_{t}.tif").exists()]
        if lack:
            z, r = archive(BASE + u)
            for t in lack:
                name = f"DeltaDTM_v1_1_{t}.tif"
                (SRC / "dtm" / name).write_bytes(member(BASE + u, z, r, name))
                print(t, (SRC / "dtm" / name).stat().st_size // 1000, "kB", flush=True)


def fetch(names: list[str]) -> None:
    fetch_tiles(names)
    (SRC / "osm").mkdir(parents=True, exist_ok=True)
    for n in names:
        f = SRC / "osm" / f"{n}.json"
        if f.exists():
            continue
        w, s, e, no = box(n)
        q = f'[out:json][timeout:80];way["highway"~"^({CITIES[n][3]})$"]({s:.4f},{w:.4f},{no:.4f},{e:.4f});out tags geom;'
        for host in ("https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter"):
            try:
                r = urllib.request.Request(host, data=urllib.parse.urlencode({"data": q}).encode(), headers={"User-Agent": "coastal-visualisation-build/1.0"})
                with urllib.request.urlopen(r, timeout=95) as a:
                    raw = a.read()
                ways = json.loads(raw)["elements"]
                slim = [[x["tags"].get("highway"), [[round(p["lat"], 5), round(p["lon"], 5)] for p in x["geometry"]]] for x in ways if x.get("geometry")]
                f.write_text(json.dumps({"time": time.strftime("%Y-%m-%d"), "ways": slim}, separators=(",", ":")))
                print(n, len(slim), f.stat().st_size // 1000, "kB", flush=True)
                break
            except Exception as x:  # noqa: BLE001 - try the other server
                print(n, host.split("/")[2], x, flush=True)
                time.sleep(3)


def ground(name: str):
    import numpy as np

    from geotiff import Tiff
    b = box(name)
    tiles = [Tiff(str(SRC / "dtm" / f"DeltaDTM_v1_1_{t}.tif")) for t in CITIES[name][2]]
    parts, (sx, step) = [t.window(*b) for t in tiles], tiles[0].step       # north of 50 degrees a cell is wider in degrees than it is high
    if any(max(abs(t.step[0] - sx), abs(t.step[1] - step)) > 1e-9 for t in tiles):
        raise ValueError("tiles of different cells")
    west, north = min(o[0] for _, o in parts), max(o[1] for _, o in parts)
    h = max(round((north - o[1]) / step) + a.shape[0] for a, o in parts)
    w = max(round((o[0] - west) / sx) + a.shape[1] for a, o in parts)
    full = np.full((h, w), np.nan, np.float32)
    for a, o in parts:
        r, c = round((north - o[1]) / step), round((o[0] - west) / sx)
        full[r:r + a.shape[0], c:c + a.shape[1]] = a
    # Mean of the ground inside each cell; a cell more than half of which has none is water.
    rows = np.clip(((north - (b[3] - np.arange(N + 1) * (b[3] - b[1]) / N)) / step), 0, h).round().astype(int)
    cols = np.clip(((b[0] + np.arange(N + 1) * (b[2] - b[0]) / N) - west) / sx, 0, w).round().astype(int)
    ok = np.isfinite(full)
    s = np.zeros((h + 1, w + 1), np.float64)
    n = np.zeros((h + 1, w + 1), np.int32)
    s[1:, 1:], n[1:, 1:] = np.where(ok, full, 0), ok
    for q in (s, n):
        for axis in (0, 1):
            np.cumsum(q, axis=axis, out=q)
    r0, r1, c0, c1 = rows[:-1], np.maximum(rows[1:], rows[:-1] + 1).clip(max=h), cols[:-1], np.maximum(cols[1:], cols[:-1] + 1).clip(max=w)
    def total(q):
        return q[np.ix_(r1, c1)] - q[np.ix_(r0, c1)] - q[np.ix_(r1, c0)] + q[np.ix_(r0, c0)]
    size = np.outer(r1 - r0, c1 - c0)
    k = total(n)
    out = np.where(k * 2 > size, total(s) / np.maximum(k, 1), np.nan)
    land = full[ok]
    share = {str(m): round(float((land < m).mean()), 4) for m in (-4, -2, 0, 1, 2, 5, 10)}
    return out, share, round(float(ok.mean()), 4)


def thin(p, tol: float):
    """Douglas and Peucker: the points a street needs, none further than tol from the line that is left."""
    keep, stack = {0, len(p) - 1}, [(0, len(p) - 1)]
    while stack:
        a, b = stack.pop()
        (x0, y0), (x1, y1) = p[a], p[b]
        dx, dy = x1 - x0, y1 - y0
        q = math.hypot(dx, dy)
        best, at = tol, None
        for i in range(a + 1, b):
            d = abs(dx * (p[i][1] - y0) - dy * (p[i][0] - x0)) / q if q else math.hypot(p[i][0] - x0, p[i][1] - y0)
            if d > best:
                best, at = d, i
        if at is not None:
            keep.add(at)
            stack += [(a, at), (at, b)]
    return [p[i] for i in sorted(keep)]


def streets(name: str) -> tuple[list[int], str]:
    """[class, points, x, y, dx, dy, ...] for each way, in units of the window from its south-west corner."""
    src = json.loads((SRC / "osm" / f"{name}.json").read_text())
    w, s, e, n = box(name)
    out, tol = [], UNIT * 6 / (CITIES[name][1] * 1000)
    for kind, pts in src["ways"]:
        q, run = [(round((lo - w) / (e - w) * UNIT), round((la - s) / (n - s) * UNIT)) for la, lo in pts], []
        for x in [*q, None]:              # only what lies inside the window
            if x and 0 <= x[0] <= UNIT and 0 <= x[1] <= UNIT:
                run.append(x)
                continue
            if len(run) > 1:
                t = thin(run, tol)
                out += [WIDE.get(kind, 0), len(t), *t[0]] + [v for a, b in zip(t, t[1:]) for v in (b[0] - a[0], b[1] - a[1])]
            run = []
    return out, src["time"]


def build(names: list[str]) -> None:
    import numpy as np
    OUT.mkdir(parents=True, exist_ok=True)
    for n in names:
        g, share, dry = ground(n)
        q = np.where(np.isfinite(g), np.clip(np.round((g - LOW) / STEP), 0, 160), 255).astype(np.uint8)
        d = np.diff(q.astype(np.int16), axis=1, prepend=0).astype(np.uint8)          # differences along a row pack better
        roads, day = streets(n)
        raw = d.tobytes() + np.array(roads, "<i2").tobytes()
        (OUT / f"{n}.bin.gz").write_bytes(gzip.compress(raw, 9, mtime=0))
        (SRC / f"{n}.meta.json").write_text(json.dumps({"id": n, "at": CITIES[n][0], "km": CITIES[n][1], "box": [round(v, 5) for v in box(n)], "lower": share, "land": dry, "roads": len(roads), "streets": day}))
        print(n, (OUT / f"{n}.bin.gz").stat().st_size // 1000, "kB", share, "land", dry, flush=True)
    metas = [json.loads(f.read_text()) for f in (SRC / f"{n}.meta.json" for n in CITIES) if f.exists()]
    (OUT / "index.json").write_text(json.dumps({"format": "pelagos-cities", "version": 1, "n": N, "step": STEP, "low": LOW, "unit": UNIT, "cities": metas}, indent=1))


if __name__ == "__main__":
    if sys.argv[1] == "fetch":
        fetch(sys.argv[2:] or list(CITIES))
    else:
        build(sys.argv[2:] or list(CITIES))
