"""Test O of docs/experiments/arrivals-plan.md: spills other than 2010, outlines 12 to 84 hours apart, Adrift as shipped against staying put.

    python research/arrivals/fetch.py slicks     # the outlines (CC BY-NC 4.0: not in the page)
    python research/arrivals/spills.py fetch     # small boxes of HYCOM and ERA5, about 20 MB
    python research/arrivals/spills.py           # docs/experiments/arrivals-spills.json
"""

from __future__ import annotations

import datetime as D
import io
import json
import re
import subprocess
import sys
import zipfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import shapefile

ROOT = Path(__file__).resolve().parents[2]; sys.path.insert(0, str(ROOT))
from pelagos.drift import AFLOAT, THINGS, Film, Thing, drift, fill  # noqa: E402
from pelagos.geo import RegularGrid  # noqa: E402

DATA = ROOT / "data" / "arrivals" / "slicks"; EPOCH = D.datetime(2019, 1, 1); KM = 111.195
KIND = {"PL": "platform or pipeline", "SH": "ship", "NL": "natural seep", "PP": "power plant or port"}


def rings(raw):
    """Every ring of an outline as (longitude, latitude); holes run the other way round."""
    z, f = raw; r = shapefile.Reader(shp=io.BytesIO(z.read(f)), shx=io.BytesIO(z.read(f[:-3] + "shx")), dbf=io.BytesIO(z.read(f[:-3] + "dbf")))
    for s in r.shapes():
        p = np.array(s.points, float).reshape(-1, np.array(s.points).shape[-1] if len(s.points) else 2)[:, :2]; parts = [*s.parts, len(p)]
        yield from (p[i:j] for i, j in zip(parts, parts[1:]) if j - i > 3)


def outline(rs):
    """Area in km2 and middle by area."""
    A = X = Y = 0.0; la0 = np.concatenate(rs)[:, 1].mean(); lo0 = np.concatenate(rs)[:, 0].mean(); c = np.cos(np.radians(la0))
    for p in rs:
        x, y = (p[:, 0] - lo0) * c * KM, (p[:, 1] - la0) * KM; k = x * np.roll(y, -1) - np.roll(x, -1) * y; A += k.sum() / 2; X += ((x + np.roll(x, -1)) * k).sum() / 6; Y += ((y + np.roll(y, -1)) * k).sum() / 6
    return abs(A), (la0 + Y / A / KM, lo0 + X / A / KM / c)


def inside(rs, la, lo):
    """Even-odd rule on a lattice, one row at a time (checked against every edge at every place: the same, a hundred times faster)."""
    a = np.concatenate(rs); b = np.concatenate([np.roll(p, -1, 0) for p in rs]); hit = np.zeros(la.shape, bool)
    for r in range(len(la)):
        y = la[r, 0]; k = (a[:, 1] > y) != (b[:, 1] > y); e, f = a[k], b[k]; x = np.sort((f[:, 0] - e[:, 0]) * (y - e[:, 1]) / (f[:, 1] - e[:, 1]) + e[:, 0]); hit[r] = (len(x) - np.searchsorted(x, lo[r], side="right")) % 2 == 1
    return hit


def spread(rs, n=400):
    """n places evenly over the outline, on a lattice fine enough."""
    P = np.concatenate(rs); a, b = P.min(0), P.max(0); area, _ = outline(rs); c = np.cos(np.radians(P[:, 1].mean())); m = n
    for _ in range(12):
        d = np.sqrt(area / m) / KM; lo, la = np.meshgrid(np.arange(a[0] + d / 2 / c, b[0], d / c), np.arange(a[1] + d / 2, b[1], d)); k = inside(rs, la, lo)
        if k.sum() >= n:
            break
        m *= 1.6
    la, lo = la[k], lo[k]; pick = np.linspace(0, len(la) - 1, min(n, len(la))).astype(int); return la[pick], lo[pick]


def spills():
    z = zipfile.ZipFile(DATA / "imagine.zip"); seen = {}
    for f in sorted(z.namelist()):
        m = re.search(r"/(\d{8})-(\d{4})-(\w{3})-(\w\w)-\w-\d\d-S\d/result\.shp$", f)
        if m and m[4] in KIND:
            rs = list(rings((z, f)))
            if rs:
                seen.setdefault((m[3], m[4]), []).append({"t": (D.datetime.strptime(m[1] + m[2], "%Y%m%d%H%M") - EPOCH).total_seconds() / 3600, "rings": rs, "name": f.split("/")[1]})
    out = []
    for key, s in seen.items():
        s.sort(key=lambda x: x["t"]); chain = [[s[0]]]
        for x in s:
            x["km2"], x["at"] = outline(x["rings"])
        for a, b in zip(s, s[1:]):
            chain.append([b]) if b["t"] - a["t"] > 240 else chain[-1].append(b)
        for c in chain:
            pairs = [(a, b) for i, a in enumerate(c) for b in c[i + 1:] if 12 <= b["t"] - a["t"] <= 84 and min(a["km2"], b["km2"]) >= 1 and off(a["at"], b["at"]) <= 3.6 * (b["t"] - a["t"])]
            if pairs:
                out.append({"name": f"{key[0]} {(EPOCH + D.timedelta(hours=c[0]['t'])):%Y-%m}", "kind": KIND[key[1]], "pairs": pairs})
    return out


def off(a, b):
    return KM * float(np.hypot(a[0] - b[0], (a[1] - b[1]) * np.cos(np.radians(a[0]))))


def file(p):
    a = p[0]; return DATA / f"{a['name']}"


def fetch():
    jobs = {p[0]["name"]: p[0] | {"end": max(q[1]["t"] for q in s["pairs"] if q[0] is p[0])} for s in spills() for p in s["pairs"]}; print(len(jobs), "starts")

    def one(a):
        la, lo = a["at"]; t0 = EPOCH + D.timedelta(hours=np.floor(a["t"] / 3) * 3); t1 = EPOCH + D.timedelta(hours=np.ceil(a["end"] / 3) * 3 + 3); f = DATA / f"{a['name']}.nc"; w = DATA / f"{a['name']}.json"
        if not f.exists() or f.stat().st_size < 4000:
            u = f"https://ncss.hycom.org/thredds/ncss/GLBy0.08/expt_93.0/uv3z?var=water_u&var=water_v&north={la + 2.2:.2f}&south={la - 2.2:.2f}&west={lo - 2.6:.2f}&east={lo + 2.6:.2f}&time_start={t0:%Y-%m-%dT%H:%M:%SZ}&time_end={t1:%Y-%m-%dT%H:%M:%SZ}&vertCoord=0&accept=netcdf"
            r = subprocess.run(["curl", "-sSfL", "-m", "200", "--retry", "2", "-o", str(f), u], capture_output=True, text=True)
            if r.returncode:
                return f"{a['name']}: HYCOM {r.stderr[:120]}"
        if not w.exists():
            g = [(round(la) + i / 2, round(lo) + j / 2) for i in range(-4, 5, 2) for j in range(-4, 5, 2)]; u = f"https://archive-api.open-meteo.com/v1/archive?latitude={','.join(str(x[0]) for x in g)}&longitude={','.join(str(x[1]) for x in g)}&start_date={t0:%Y-%m-%d}&end_date={t1:%Y-%m-%d}&hourly=wind_speed_10m,wind_direction_10m&models=era5&wind_speed_unit=ms&cell_selection=nearest"
            r = subprocess.run(["curl", "-sSfL", "-m", "60", "--retry", "3", u], capture_output=True, text=True)
            if r.returncode or '"error"' in r.stdout[:60]:
                return f"{a['name']}: wind {r.stderr[:80]}{r.stdout[:120]}"
            q = json.loads(r.stdout); w.write_text(json.dumps({"grid": g, "time": q[0]["hourly"]["time"], "speed": [x["hourly"]["wind_speed_10m"] for x in q], "from": [x["hourly"]["wind_direction_10m"] for x in q]}))
        return "ok"
    with ThreadPoolExecutor(5) as pool:
        said = list(pool.map(one, jobs.values()))
    print(said.count("ok"), "ready;", [s for s in said if s != "ok"][:8])


def films(name):
    import netCDF4
    with netCDF4.Dataset(DATA / f"{name}.nc") as d:
        T = d["time"]; base = D.datetime.strptime(re.search(r"\d{4}-\d\d-\d\d \d\d:\d\d", T.units)[0], "%Y-%m-%d %H:%M"); h = np.array([(base - EPOCH).total_seconds() / 3600 + float(x) for x in T[:]]); la, lo = d["lat"][:].filled(), d["lon"][:].filled()
        u, v = (np.ma.filled(np.squeeze(d[k][:]).astype("f8"), np.nan) for k in ("water_u", "water_v"))
    lo = np.where(lo > 180, lo - 360, lo); ny = len(la); step = float(np.diff(la).mean()); both = [fill(a, b, 3) for a, b in zip(u, v)]; assert np.allclose(np.diff(la), step, atol=1e-3)
    cur = Film(h, RegularGrid(float(la[0]), step, ny, float(lo[0]), float(np.diff(lo).mean()), len(lo)), np.stack([b[0] for b in both]), np.stack([b[1] for b in both]))
    w = json.loads((DATA / f"{name}.json").read_text()); t = np.array([(D.datetime.fromisoformat(x) - EPOCH).total_seconds() / 3600 for x in w["time"]]); s, a = np.array(w["speed"], float).T.reshape(-1, 5, 5), np.radians(np.array(w["from"], float).T.reshape(-1, 5, 5))
    return cur, Film(t, RegularGrid(w["grid"][0][0], 1.0, 5, w["grid"][0][1], 1.0, 5), -s * np.sin(a), -s * np.cos(a))


def go(a, b, cur, wind, thing=THINGS["oil"], windage=0.03):
    la, lo = spread(a["rings"]); hours = b["t"] - a["t"]; r = drift(la, lo, a["t"], int(np.ceil(hours)), cur, wind, thing, windage=windage, seed=1); k = int(np.ceil(hours)) - 1; f = hours - k; at = r.fate_at(k + 1) == AFLOAT
    y, x = (q[k] + (q[k + 1] - q[k]) * f for q in (r.lat, r.lon)); return y[at], x[at], float(at.mean())


def cells(la, lo, area, step=0.02):
    """The densest cells that together have this area."""
    i, j = np.floor(la / step).astype(int), np.floor(lo / step).astype(int); u, n = np.unique(np.stack([i, j]), axis=1, return_counts=True); one = (step * KM) ** 2 * np.cos(np.radians(la.mean())); k = np.argsort(-n, kind="stable")[:max(1, round(area / one))]; return set(map(tuple, u[:, k].T))


def main():
    out = []; still = Thing("still", walk=0.0)
    for s in spills():
        rows = []
        for a, b in s["pairs"]:
            try:
                cur, wind = films(a["name"])
            except (FileNotFoundError, OSError, IndexError, KeyError) as e:
                print(a["name"], type(e).__name__, str(e)[:80]); continue
            calm = Film(cur.hours, cur.grid, cur.u * 0, cur.v * 0); la, lo, left = go(a, b, cur, wind)
            if left < 0.1:
                rows.append({"start": a["name"], "end": b["name"], "all": "left the currents"}); continue
            end, was = b["at"], a["at"]; mid = (la.mean(), lo.mean()); move = lambda p: np.array([(p[1] - was[1]) * np.cos(np.radians(was[0])), p[0] - was[0]]); m, o = move(mid), move(end); row = {"start": a["name"], "end": b["name"], "hours": round(b["t"] - a["t"], 1), "km2": [round(a["km2"]), round(b["km2"])], "still at sea": round(left, 2)}    # noqa: E731, B023
            row |= {"staying put, km": off(was, end), "Adrift, km": off(mid, end), "angle": float(np.degrees(np.arccos(np.clip(m @ o / (np.hypot(*m) * np.hypot(*o) + 1e-12), -1, 1))))}
            for name, (c, w) in {"wind alone, km": (calm, 0.03), "current alone, km": (cur, 0.0)}.items():
                y, x, _ = go(a, b, c, wind, still, w); row[name] = off((y.mean(), x.mean()), end) if len(y) else None
            sa, sb, sm = cells(*spread(a["rings"], 4000), a["km2"]), cells(*spread(b["rings"], 4000), b["km2"]), cells(la, lo, a["km2"]); iou = lambda p, q: len(p & q) / len(p | q); row |= {"overlap, staying put": iou(sa, sb), "overlap, Adrift": iou(sm, sb)}    # noqa: E731
            rows.append({k: round(v, 3) if isinstance(v, float) else v for k, v in row.items()})
        used = [r for r in rows if "hours" in r]
        if used:
            med = lambda k: round(float(np.median([r[k] for r in used if r[k] is not None])), 3)    # noqa: E731, B023
            out.append({"spill": s["name"], "kind": s["kind"], "pairs": len(used), "difference, km": round(float(np.median([r["Adrift, km"] - r["staying put, km"] for r in used])), 2)} | {k: med(k) for k in used[0] if k.endswith("km") or k.startswith("overlap") or k == "angle"} | {"every pair": rows})
    rng = np.random.default_rng(0); res = {"plan": "docs/experiments/arrivals-plan.md, O", "outlines": "iMAGINE, Zenodo 11354663, CC BY-NC 4.0"}
    for name, some in {"all": out, "without seeps": [s for s in out if s["kind"] != "natural seep"]}.items():
        d = np.array([s["difference, km"] for s in some]); ci = np.percentile(d[rng.integers(0, len(d), (10000, len(d)))].mean(1), [2.5, 97.5]); ov = np.array([s["overlap, Adrift"] - s["overlap, staying put"] for s in some])
        res[name] = {"spills": len(d), "pairs": sum(s["pairs"] for s in some), "Adrift minus staying put, km": [round(float(x), 2) for x in (d.mean(), *ci)], "closer in": int((d < 0).sum()), "overlap, difference": round(float(ov.mean()), 3), "median angle": round(float(np.median([s["angle"] for s in some]))), "verdict": "too few" if len(d) < 8 else "closer" if ci[1] < 0 else "farther" if ci[0] > 0 else "not shown either way"}
        print(name, res[name])
    res["spills"] = out; (ROOT / "docs" / "experiments" / "arrivals-spills.json").write_text(json.dumps(res, indent=1))
    for s in out:
        print({k: v for k, v in s.items() if k != "every pair"})


if __name__ == "__main__":
    fetch() if sys.argv[1:] == ["fetch"] else main()
