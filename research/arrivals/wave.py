"""Test W of docs/experiments/arrivals-plan.md: how high was the wave of 11 March 2011 in the open ocean, and when?

    python research/arrivals/wave.py run 2      # cells of 0.2 degrees, the page's own seafloor: data/arrivals/wave/run2.npz
    python research/arrivals/wave.py run 1      # 0.1 degrees, to see what the cells cost (slow)
    python research/arrivals/wave.py score      # docs/experiments/arrivals-wave.json
"""

from __future__ import annotations

import json
import re
import sys
import time
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]; sys.path.insert(0, str(ROOT))
from pelagos import wave as w  # noqa: E402
from pelagos.layers import read_layer  # noqa: E402

DATA = ROOT / "data" / "arrivals" / "wave"; HOURS = 30


def buoys():
    """Station -> depth, latitude, longitude, as NCEI prints them on the page of the event."""
    t = re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", (DATA / "dart.html").read_text("utf-8", "replace")))
    at = {m[1]: (float(m[2]), float(m[3]), float(m[4])) for m in re.finditer(r"\b(\d{5}) (\d{4}) (-?\d+\.\d+) (-?\d+\.\d+)", t)}
    assert at["55023"][2] == 53.58; at["55023"] = (*at["55023"][:2], 153.58); return at      # printed without its first digit: it stands in the Coral Sea, not off Madagascar


def floor(tenths: int):
    """Latitudes, longitudes and elevation: the page's layer of 0.2 degrees, or the grid of 0.1 degrees that it was made from."""
    if tenths == 2:
        g, a = page_floor(); return g[0], g[1], a
    import netCDF4
    with netCDF4.Dataset(Path(sys.argv[3]) if len(sys.argv) > 3 else ROOT / "data" / "layers_src" / "earth_relief_06m_g.grd") as d:
        return d["lat"][:].filled(), d["lon"][:-1].filled(), d["z"][:, :-1].filled(0).astype("f4")


def page_floor():
    z, _, g, _ = read_layer(ROOT / "web" / "data" / "layers", "ground"); return (g.lat0 + g.dlat * np.arange(g.nlat), g.lon0 + g.dlon * np.arange(g.nlon)), np.nan_to_num(z, nan=0.0).astype("f4")


def source(lat, lon):
    fault, size = w.read_fault(DATA / "basic_inversion.param"); la, lo = np.meshgrid(lat, lon, indexing="ij"); return w.lifted(la, lo, fault, size)


def run(tenths: int):
    lat, lon, z = floor(tenths); k = (lat > -75) & (lat < 66); lat, z = lat[k], z[k]; step = lon[1] - lon[0]; sea = w.Sea(lat, step, z)
    fine = max(1, round(step / 0.05)); off = (np.arange(fine) - (fine - 1) / 2) * step / fine       # the lift is averaged over each cell
    up = np.mean([source(lat + a, lon + b) for a in off for b in off], 0); sea.z[:] = np.where(sea.wet, up, 0); at = buoys(); names = sorted(at)
    p = [((at[n][1] - lat[0]) / step, ((at[n][2] - lon[0]) % 360) / step) for n in names]; t0 = time.time(); every = max(1, round(30 / sea.dt)); peak = np.zeros_like(sea.z); ts, hs = [], []
    while sea.t < HOURS * 3600:
        t, h = sea.run(min(sea.t + 600, HOURS * 3600), p, every); ts.append(t); hs.append(h); np.maximum(peak, sea.z, out=peak)
    print(f"{sea.z.shape}, dt {sea.dt:.1f} s, {time.time() - t0:.0f} s; raised {up.max():.2f} m, lowered {up.min():.2f} m, water lifted {(up * sea.wet * sea.cos).sum() * (np.radians(step) * w.R) ** 2 / 1e9:.0f} km3")
    np.savez_compressed(DATA / f"run{tenths}.npz", names=names, t=np.concatenate(ts), h=np.concatenate(hs).astype("f4"), peak=peak.astype("f4"), lat=lat, lon=lon, dt=sea.dt)


def smooth(t, h, every=30.0, wide=120.0):
    """The mean over two minutes, at even times."""
    at = np.arange(np.ceil(t[0] / every) * every, t[-1], every); S = np.concatenate([[0], np.cumsum((h[1:] + h[:-1]) / 2 * np.diff(t))]); a, b = np.clip(at - wide / 2, t[0], None), np.clip(at + wide / 2, None, t[-1])
    return at, (np.interp(b, t, S) - np.interp(a, t, S)) / (b - a)


def first_crest(t, h, top):
    """The first local maximum of at least half the highest crest."""
    k = np.flatnonzero((h[1:-1] >= h[:-2]) & (h[1:-1] > h[2:]) & (h[1:-1] >= top / 2)) + 1; return float(t[k[0]]) if len(k) else float(t[int(np.argmax(h))])


def compare(name, seen, T, H):
    """One buoy: height and hour of the crest, seen and computed; or why it cannot be used."""
    mt, mh = smooth(T, H); start = float(mt[np.argmax(mh >= 0.1 * mh.max())]); a, b = max(start - 1800, 1200), start + 3 * 3600
    t, h = seen[0], seen[3]; ok = np.isfinite(h) & (np.abs(h) < 20); t, h = t[ok], h[ok]; u, i = np.unique(t, return_index=True); t, h = u, h[i]; early = t[(t >= a) & (t <= a + 7200)]
    if len(early) < 120 or np.diff(np.concatenate([[a], early, [a + 7200]])).max() > 600:
        return {"name": name, "left out": f"{len(early)} readings in the first two hours"}
    base = np.median(h[(t > a - 3 * 3600) & (t < a)]) if ((t > a - 3 * 3600) & (t < a)).any() else np.median(h[t < 0][-12:]); j = (t >= a - 300) & (t <= b + 300); st, sh = smooth(t[j], h[j] - base)
    s, m = (st >= a) & (st <= b), (mt >= a) & (mt <= b); so, mo = float(sh[s].max()), float(mh[m].max())
    return {"name": name, "seen": so, "model": mo, "seen at": first_crest(st[s], sh[s], so), "model at": first_crest(mt[m], mh[m], mo), "start": a, "likeness": likeness(st[s], sh[s], mt, mh)}


def likeness(t, h, mt, mh):
    """Highest correlation of the two curves when one may be moved by up to 20 minutes. A look, not a test."""
    best = (-1.0, 0.0)
    for lag in np.arange(-1200, 1201, 30.0):
        c = np.corrcoef(h, np.interp(t, mt + lag, mh))[0, 1]; best = max(best, (float(c), float(lag)))
    return best


def score():
    at, dart, fault = buoys(), np.load(DATA / "dart.npz"), (38.297, 142.373); out = {"plan": "docs/experiments/arrivals-plan.md, W"}
    far = lambda la, lo: np.arccos(np.clip(np.sin(np.radians(la)) * np.sin(np.radians(fault[0])) + np.cos(np.radians(la)) * np.cos(np.radians(fault[0])) * np.cos(np.radians(lo - fault[1])), -1, 1))  # noqa: E731
    for tenths in (2, 1):
        f = DATA / f"run{tenths}.npz"
        if not f.exists():
            continue
        r = np.load(f); rows = [compare(n, dart[n], r["t"], r["h"][:, i]) for i, n in enumerate(r["names"])]; used = [x for x in rows if "seen" in x]; n = len(used)
        o, m, d = np.array([x["seen"] for x in used]), np.array([x["model"] for x in used]), np.array([far(*at[x["name"]][1:]) for x in used]); e = np.abs(np.log(m / o)); ring = np.log(o * np.sqrt(np.sin(d)))
        eb = np.array([abs((ring.sum() - ring[i]) / (n - 1) - ring[i]) for i in range(n)]); rng = np.random.default_rng(0); boot = [np.median(e[k]) - np.median(eb[k]) for k in rng.integers(0, n, (4000, n))]
        to, tm = np.array([x["seen at"] for x in used]), np.array([x["model at"] for x in used]); et = 100 * np.abs(tm - to) / to; med = float(np.exp(np.median(e))); two = float((e <= np.log(2)).mean()); ci = np.percentile(boot, [2.5, 97.5])
        for x, dd in zip(used, d):
            x.update(km=round(float(dd) * 6371), seen=round(x["seen"], 4), model=round(x["model"], 4), **{"seen at": round(x["seen at"] / 60, 1), "model at": round(x["model at"] / 60, 1), "start": round(x["start"] / 60, 1), "likeness": [round(v, 2) for v in x["likeness"]]})
        out[f"{tenths / 10} degrees"] = {"buoys used": n, "left out": [x for x in rows if "seen" not in x], "W1 median factor": round(med, 3), "W1 within a factor of 2": round(two, 3), "W1": bool(med <= 1.35 and two >= 0.8),
            "model over seen, median": round(float(np.median(m / o)), 3), "ring, median factor": round(float(np.exp(np.median(eb))), 3), "W2 difference of |ln factor|, 95 %": [round(float(v), 3) for v in (np.median(e) - np.median(eb), *ci)], "W2": bool(ci[1] < 0),
            "W3 median error of time, %": round(float(np.median(et)), 2), "model late (+) or early (-), median minutes": round(float(np.median(tm - to) / 60), 1), "W3": bool(np.median(et) <= 3), "median likeness of the curves": round(float(np.median([x["likeness"][0] for x in used])), 2), "buoys": used}
    (ROOT / "docs" / "experiments" / "arrivals-wave.json").write_text(json.dumps(out, indent=1))
    for k, v in out.items():
        if isinstance(v, dict):
            print(k, {a: b for a, b in v.items() if a not in ("buoys",)}); [print(f"  {x['name']} {x['km']:6d} km  seen {100 * x['seen']:6.1f} cm at {x['seen at']:7.1f}  model {100 * x['model']:6.1f} at {x['model at']:7.1f}  {x['likeness']}") for x in v["buoys"]]


def page():
    """W4: the page's own solver (web/src/wave.js, saved by scripts/check_wave.py as page*.json) against the reference on the same seafloor, and finer cells against both."""
    r = np.load(DATA / "run2.npz"); names = [str(n) for n in r["names"]]; out = {"plan": "docs/experiments/arrivals-plan.md, W4 and numerics"}
    for f, what in (("page.json", "page against Python, 0.2 degrees"), ("page1.json", "page at 0.1 degrees against Python at 0.2 degrees")):
        if not (DATA / f).exists():
            continue
        d = json.loads((DATA / f).read_text()); h = np.array(d["h"], float); T = np.arange(h.shape[1]) * d["each"]; rows = []; order = d.get("ids") or sorted(names)
        for i, n in enumerate(names):
            mt, mh = smooth(r["t"], r["h"][:, i]); pt, ph = smooth(T, h[order.index(n)]); end = min(mt[-1], pt[-1]); start = float(mt[np.argmax(mh >= 0.1 * mh.max())]); a, b = max(start - 1800, 1200), min(start + 3 * 3600, end); q, w = (mt >= a) & (mt <= b), (pt >= a) & (pt <= b)
            x, y = float(mh[q].max()), float(ph[w].max()); rows.append({"name": n, "height, %": round(100 * (y / x - 1), 2), "crest, minutes": round((first_crest(pt[w], ph[w], y) - first_crest(mt[q], mh[q], x)) / 60, 2), "highest, minutes": round((float(pt[w][ph[w].argmax()]) - float(mt[q][mh[q].argmax()])) / 60, 2)})
        he, te = np.array([abs(x["height, %"]) for x in rows]), np.array([abs(x["crest, minutes"]) for x in rows]); out[what] = {"buoys": len(rows), "worst height, %": float(he.max()), "median height, %": round(float(np.median(he)), 2), "worst time, minutes": float(te.max()), "within 5 % and 2 minutes": int(((he <= 5) & (te <= 2)).sum()), "every buoy": rows}
        print(what, {k: v for k, v in out[what].items() if k != "every buoy"}); print("  ", [x for x in rows if abs(x["height, %"]) > 5 or abs(x["crest, minutes"]) > 2])
    (ROOT / "docs" / "experiments" / "arrivals-wave-page.json").write_text(json.dumps(out, indent=1))


if __name__ == "__main__":
    {"run": lambda: run(int(sys.argv[2])), "score": score, "page": page}[sys.argv[1]]()
