"""Parts B to F of docs/experiments/audit-plan.md: is the score fair, and can it see an error at all?

    python research/audit/score.py zero ways power spoiled hours converge parts      # docs/experiments/audit-score.json

Footprints and overlaps are written anew here and checked against the old code (check_drift_oil.footprint, compare.print_of).
"""

from __future__ import annotations

import json
import sys
import time
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
from scipy.ndimage import distance_transform_edt

ROOT = Path(__file__).resolve().parents[2]; sys.path[:0] = [str(ROOT), str(ROOT / "scripts"), str(ROOT / "research" / "oil")]
import check_drift_oil as c  # noqa: E402
from pelagos.drift import AFLOAT, Film, Thing, drift  # noqa: E402
from pelagos.shore import read  # noqa: E402

OIL, OUT = ROOT / "data" / "oil", ROOT / "docs" / "experiments" / "audit-score.json"; DAY = np.timedelta64(1, "D")
RUNS = {"Adrift": "adrift-O-A", "PyGNOME": "gnome-O-A", "OpenOil": "openoil-O-A", "PyGNOME O-C": "gnome-O-C", "OpenOil O-C": "openoil-O-C"}


# ------------------------------------------------------------------ the score, written again
def count(la, lo, step=0.05, w=None):
    n, m = round(7.1 / step), round(14 / step); r, k = np.floor((la - 24) / step).astype(int), np.floor((lo + 96) / step).astype(int); ok = (r >= 0) & (r < n) & (k >= 0) & (k < m)
    return np.bincount(r[ok] * m + k[ok], None if w is None else w[ok], n * m).reshape(n, m).astype(float)


def area(step=0.05):
    n, m = round(7.1 / step), round(14 / step); return np.repeat((step * 111.195) ** 2 * np.cos(np.radians(24 + step * (np.arange(n) + 0.5)))[:, None], m, 1)


def inside(poly, step=0.05):
    import shapely
    n, m = round(7.1 / step), round(14 / step); X, Y = np.meshgrid(-96 + step * (np.arange(m) + 0.5), 24 + step * (np.arange(n) + 0.5)); return shapely.contains_xy(poly, X, Y)


def densest(h, size, A):
    """The old way: the cells with the most oil, as many as cover `size`."""
    d = (h / A).ravel(); o = np.lexsort((np.random.default_rng(1).permutation(d.size), -d)); a = np.cumsum(A.ravel()[o]); m = np.zeros(d.size, bool); m[o[(a <= size) & (d[o] > 0)]] = True; return m.reshape(h.shape)


def iou(a, b, A):
    return float((A * (a & b)).sum() / max(1e-9, (A * (a | b)).sum()))


def centre(m):
    r, k = np.nonzero(m); return np.array([24 + 0.05 * (r.mean() + 0.5), -96 + 0.05 * (k.mean() + 0.5)])


def km(a, b):
    return (b - a) * np.array([111.195, 111.195 * np.cos(np.radians(28.7))])


# ------------------------------------------------------------------ runs
def go(i, hours=72, cur="as it was", n=4000, start=None, at=None, per=1, seed=5, walk=10.0, shift=0, windage=0.03, well=True):
    la, lo = (S["lat"][i][:4000], S["lon"][i][:4000]) if at is None else at
    if n != len(la):
        la, lo = c.places(DAYS[S["day"][i]], n, 5) if at is None else (la[:n], lo[:n])
    w = 3 * n // 10 if well else 0; wait = np.append(np.zeros(len(la)), hours * (np.arange(w) + 0.5) / max(1, w)); la, lo = np.append(la, np.full(w, c.WELL[0])), np.append(lo, np.full(w, c.WELL[1]))
    t = float((S["day"][i] - c.T0.astype("M8[D]")) / np.timedelta64(1, "h")) + 18 if start is None else start; q, a = FILMS[cur]
    r = drift(la, lo, t + shift, hours, q, a, Thing("oil", walk=walk), windage=windage, land=LAND, delay_h=wait, steps_per_hour=per, seed=seed); r.wait = wait; return r


def at_(r, L):
    k = (r.fate_at(L) == AFLOAT) & (r.wait <= L); return r.lat[L][k], r.lon[L][k]


def stored(name, i, L):
    z = np.load(OIL / "runs" / RUNS[name] / f"{S['day'][i]}.npz"); k = z[f"on{L}"] & np.isfinite(z[f"lat{L}"]); w = np.nan_to_num(z[f"mass{L}"]) if f"mass{L}" in z else np.ones(len(k)); k = k & (z[f"z{L}"] >= -0.01) if f"z{L}" in z else k; return z[f"lat{L}"][k], z[f"lon{L}"][k], w[k]


def later(i, L=72):
    return DAYS.get(S["day"][i] + (L // 24) * DAY)


# ------------------------------------------------------------------ the parts, one start each
def zero(i):
    o = later(i)
    if o is None:
        return None
    A = area(); was, now = inside(DAYS[S["day"][i]]), inside(o); size = float((A * was).sum()); la, lo, wait = S["lat"][i], S["lon"][i], S["wait"]; new = wait <= 72; r = go(i, cur="nothing moves"); f = lambda a, b, w=None: densest(count(a, b, w=w), size, A)      # noqa: E731
    m = {"outline": was, "a. particles": f(la[:4000], lo[:4000]), "b. with new oil at the well": f(la[new], lo[new]), "c. random walk": f(*at_(r, 72))}
    out = {k: iou(v, now, A) for k, v in m.items()} | {f"{k}: like the outline": iou(v, was, A) for k, v in m.items() if k != "outline"}
    for k in RUNS:
        x, y, w = stored(k, i, 72); out[k] = iou(f(x, y, w), now, A)
    x, y, _ = stored("Adrift", i, 72); out["old code agrees"] = float(np.mean(c.footprint(x, y, size) == f(x, y))); return out


def ways(i):
    o = later(i)
    if o is None:
        return None
    A = area(); was, now = inside(DAYS[S["day"][i]]), inside(o); size = float((A * was).sum()); first = 4000 / size; out = {}
    for k in ("Adrift", "PyGNOME O-C", "OpenOil O-C", "zero"):
        x, y, w = stored(k, i, 72) if k != "zero" else (*at_(go(i, cur="nothing moves"), 72), None); h = count(x, y)
        for n, m in (("densest, fixed area", densest(h, size, A)), ("any particle", h > 0), ("half the first density", h / A >= first / 2)):
            out[f"{k}: {n}"] = iou(m, now, A); out[f"{k}: {n}, area"] = float((A * m).sum()) / float((A * now).sum())
    n, m = was.shape; r, q = np.nonzero(was); r0, r1, q0, q1 = max(0, r.min() - 50), min(n, r.max() + 50), max(0, q.min() - 50), min(m, q.max() + 50); R, Q = (x.ravel() for x in np.meshgrid(np.arange(r0, r1), np.arange(q0, q1), indexing="ij"))
    t = float((S["day"][i] - c.T0.astype("M8[D]")) / np.timedelta64(1, "h")) + 90; g = drift(24 + 0.05 * (R + 0.5), -96 + 0.05 * (Q + 0.5), t, 72, *FILMS["as it was"], Thing("oil", walk=0.0), windage=0.03, land=LAND, back=True); k = g.fate == AFLOAT; b = np.zeros(was.shape, bool)
    a, e = np.floor((g.lat[-1] - 24) / 0.05).astype(int), np.floor((g.lon[-1] + 96) / 0.05).astype(int); k &= (a >= 0) & (a < n) & (e >= 0) & (e < m); b[R[k], Q[k]] = was[a[k], e[k]]
    return out | {"Adrift: traced back": iou(b, now, A), "Adrift: traced back, area": float((A * b).sum()) / float((A * now).sum()), "outline": iou(was, now, A), "outline, area": size / float((A * now).sum())}


def pieces(m, share, rng):
    """A part of a slick as one image might show it: what lies in random discs of 60 km until `share` of it is seen."""
    if share >= 1:
        return m
    r, k = np.nonzero(m); got = np.zeros(m.shape, bool)
    for _ in range(400):
        if got.sum() >= share * m.sum():
            break
        j = rng.integers(len(r)); near = (((r - r[j]) * 5.56) ** 2 + ((k - k[j]) * 4.88) ** 2) <= 60 ** 2; got[r[near], k[near]] = True
    return got


def power(i):
    A = area(); rng = np.random.default_rng(100 + i); was = inside(DAYS[S["day"][i]]); size = float((A * was).sum()); truth = go(i, hours=84, seed=99); out = {}; t = float((S["day"][i] - c.T0.astype("M8[D]")) / np.timedelta64(1, "h")) + 18
    for off, share in ((0, 1), (6, 1), (12, 1), (0, 0.75), (0, 0.5), (0, 0.25), (6, 0.75), (12, 0.5)):
        e = int(rng.choice([-off, off])); s = pieces(was, share, rng); r, k = np.nonzero(s); j = rng.integers(0, len(r), 4000); at = 24 + 0.05 * (r[j] + rng.random(4000)), -96 + 0.05 * (k[j] + rng.random(4000)); a0 = float((A * s).sum())
        whole = densest(count(*at_(truth, 72 + e)), size, A); seen = pieces(whole, share, rng); g = go(i, at=at, start=t); m = densest(count(*at_(g, 72)), a0, A); out[f"hours off {off}, {share:.0%} seen: right model"] = iou(m, seen, A); out[f"hours off {off}, {share:.0%} seen: staying put"] = iou(s, seen, A)
    return out


SPOILT = ("current turned round", "wind turned round", "u and v swapped", "ten days off", "current a hundredth")


def spoiled(i):
    o = later(i)
    if o is None:
        return None
    A = area(); size = float((A * inside(DAYS[S["day"][i]])).sum()); now = inside(o); f = lambda r: densest(count(*at_(r, 72)), size, A); made = f(go(i, seed=99)); out = {}; t = float((S["day"][i] - c.T0.astype("M8[D]")) / np.timedelta64(1, "h")) + 18      # noqa: E731
    for k in ("as it was", *SPOILT):
        m = f(go(i, shift=240 if t < 700 else -240)) if k == "ten days off" else f(go(i, cur=k)); out[k] = iou(m, now, A); out[k + ", made-up truth"] = iou(m, made, A); out[k + ", km"] = float(np.hypot(*km(centre(m), centre(now))))
    return out


def parts(i):
    out = {}
    for L in (24, 72):
        o = later(i, L)
        if o is None:
            continue
        A = area(); was, now = inside(DAYS[S["day"][i]]), inside(o); size = float((A * was).sum()); d = km(centre(was), centre(now)); out[f"{L} seen"] = d.tolist(); out[f"{L} area ratio seen"] = float((A * now).sum()) / size
        def laid(m):
            """Overlap once both middles lie on each other: the shape alone."""
            s = np.round((centre(now) - centre(m)) / 0.05).astype(int); return iou(np.roll(m, s, (0, 1)), now, A)
        out[f"{L} shape outline"] = laid(was)
        for k in RUNS:
            x, y, w = stored(k, i, L); m = densest(count(x, y, w=w), size, A); out[f"{L} {k}"] = km(centre(was), centre(m)).tolist(); out[f"{L} shape {k}"] = laid(m)
    return out


def converge(i):
    o = later(i)
    if o is None or i % 4:
        return None
    poly, out = DAYS[S["day"][i]], {}; base = go(i)
    for name, r, step in [("3600 s, 4000, 0.05", base, 0.05)] + [(f"{3600 // p} s", go(i, per=p), 0.05) for p in (2, 4, 12)] + [(f"{n} particles", go(i, n=n), 0.05) for n in (1000, 16000)] + [(f"cells {s}, 16000 particles", None, s) for s in (0.025, 0.1)]:
        r = r or BIG.setdefault(i, go(i, n=16000)); A = area(step); size = float((A * inside(poly, step)).sum()); out[name] = iou(densest(count(*at_(r, 72), step), size, A), inside(o, step), A)
    return out


def hours(job):
    """Between the true hours of two outlines whose images we know."""
    d, a, e, b = job; i = int(np.flatnonzero(S["day"] == d)[0]); A = area(); was, now = inside(DAYS[d]), inside(DAYS[e]); size = float((A * was).sum()); t = float((d - c.T0.astype("M8[D]")) / np.timedelta64(1, "h")) + a; L = int(round(float((e - d) / np.timedelta64(1, "h")) + b - a)); out = {"hours": L, "days": f"{d} {a} to {e} {b}"}
    for k, how in (("Adrift", "as it was"), ("zero motion", "nothing moves")):
        r = go(i, hours=L, start=t, cur=how, walk=10.0 if k == "Adrift" else 0.0); m = densest(count(*at_(r, L)), size, A); out[k] = iou(m, now, A); out[k + ", km from oil seen to oil of the model"] = float(distance_transform_edt(~m, (5.56, 4.88))[now].mean()); out[k + ", km between middles"] = float(np.hypot(*km(centre(m), centre(now))))
    out["outline"] = iou(was, now, A); return out


# ------------------------------------------------------------------ putting it together
def boot(x, n=20000, level=95.0):
    """Median and interval, blocks of five days in a row: as compare.boot."""
    x = np.asarray(x, float); m = len(x); rng = np.random.default_rng(0); j = (rng.integers(0, m, (n, -(-m // 5), 1)) + np.arange(5)).reshape(n, -1)[:, :m] % m; b = np.median(x[j], 1); return [round(float(v), 3) for v in (np.median(x), *np.percentile(b, [50 - level / 2, 50 + level / 2]))]


def load():
    global S, DAYS, FILMS, LAND, BIG
    S, DAYS, LAND, BIG = dict(np.load(OIL / "starts.npz")), c.outlines(), read(), {}; q, a = c.films(); F = lambda f, u, v: Film(f.hours, f.grid, u, v)      # noqa: E731
    z = F(q, np.where(np.isfinite(q.u), 0, np.nan).astype(np.float32), np.where(np.isfinite(q.v), 0, np.nan).astype(np.float32)); FILMS = {"as it was": (q, a), "current turned round": (F(q, -q.u, -q.v), a), "wind turned round": (q, F(a, -a.u, -a.v)), "u and v swapped": (F(q, q.v, q.u), F(a, a.v, a.u)), "current a hundredth": (F(q, q.u * 0.01, q.v * 0.01), a), "ten days off": (q, a), "nothing moves": (z, F(a, a.u * 0, a.v * 0))}


def main():
    load(); todo = range(len(S["day"]))
    with ProcessPoolExecutor(2) as pool:
        for part in sys.argv[1:]:
            t0 = time.time(); jobs = todo
            if part == "hours":
                seen = {k: v for k, v in json.loads((ROOT / "docs/experiments/audit-seen.json").read_text())["days"].items() if v["explained"] and v["explained"] >= 0.8 and v["first to last, h"] <= 6 and "2010-05-17" <= k <= "2010-07-15"}; at = {np.datetime64(k): v["mean hour UTC, by area"] for k, v in seen.items()}; jobs = []
                for want, lo, hi in ((72, 60, 84), (24, 18, 36)):
                    for d in at:
                        near = [(abs(float((e - d) / np.timedelta64(1, "h")) + at[e] - at[d] - want), e) for e in at if lo <= float((e - d) / np.timedelta64(1, "h")) + at[e] - at[d] <= hi]
                        if near and d in S["day"]:
                            jobs.append((d, at[d], min(near)[1], at[min(near)[1]]))
            got = [x for x in pool.map(globals()[part], jobs, chunksize=2) if x]; col = lambda k: np.array([x[k] for x in got]); out = {"cases": len(got)}      # noqa: E731
            if part == "zero":
                keys = [k for k in got[0]]; out |= {"overlap, median": {k: round(float(np.median(col(k))), 3) for k in keys}, "particles minus outline": {k: boot(col(k) - col("outline")) for k in keys if k[:2] in ("a.", "b.", "c.") and ":" not in k}, "models minus b": {k: boot(col(k) - col("b. with new oil at the well")) for k in RUNS}, "models minus c": {k: boot(col(k) - col("c. random walk")) for k in RUNS}, "models minus outline": {k: boot(col(k) - col("outline")) for k in RUNS}}
            elif part == "ways":
                out |= {"overlap, median; area over area seen": {k: [round(float(np.median(col(k))), 3), round(float(np.median(col(k + ", area"))), 2)] for k in got[0] if not k.endswith("area")}, "minus outline": {k: boot(col(k) - col("outline")) for k in got[0] if not k.endswith("area") and k != "outline"}, "minus zero motion, same way": {k: boot(col(k) - col("zero: " + k.split(": ")[1])) for k in got[0] if ": " in k and not k.endswith("area") and k[:4] != "zero" and "traced" not in k}}
            elif part == "power":
                out |= {k[:-13]: {"right model": round(float(np.median(col(k))), 3), "staying put": round(float(np.median(col(k[:-11] + "staying put"))), 3), "gain": boot(col(k) - col(k[:-11] + "staying put"))} for k in got[0] if k.endswith("right model")}
            elif part == "spoiled":
                out |= {n: {k: {"overlap": round(float(np.median(col(k + e))), 3), **({"right minus this": boot((col("as it was" + e) - col(k + e)) * (-1 if "km" in e else 1))} if k != "as it was" else {})} for k in ("as it was", *SPOILT)} for n, e in (("real outlines", ""), ("made-up truth", ", made-up truth"), ("real outlines, km between middles, positive: right is nearer", ", km"))}
            elif part == "converge":
                b = "3600 s, 4000, 0.05"; out |= {k: {"overlap": round(float(np.median(col(k))), 4), "median change": round(float(np.median(col(k) - col(b))), 4), "largest change": round(float(np.abs(col(k) - col(b)).max()), 3)} for k in got[0]}
            elif part == "parts":
                for L in (24, 72):
                    g = [x for x in got if f"{L} seen" in x]; o = np.array([x[f"{L} seen"] for x in g]); e = {"cases": len(g), "the oil's middle moved, km, median": round(float(np.median(np.hypot(*o.T))), 1), "area later over before, 10 50 90 %": [round(float(v), 2) for v in np.percentile([x[f"{L} area ratio seen"] for x in g], (10, 50, 90))], "shape alone, outline": round(float(np.median([x[f"{L} shape outline"] for x in g])), 3)}
                    for k in RUNS:
                        p = np.array([x[f"{L} {k}"] for x in g]); sh = np.array([x[f"{L} shape {k}"] - x[f"{L} shape outline"] for x in g]); e[k] = {"middle moved, km": round(float(np.median(np.hypot(*p.T))), 1), **{n: {"correlation": round(float(np.corrcoef(p[:, j], o[:, j])[0, 1]), 2), "slope, seen on modelled": round(float(np.polyfit(p[:, j], o[:, j], 1)[0]), 2)} for n, j in (("north", 0), ("east", 1))}, "error of the middle minus staying put, km": boot(np.hypot(*(p - o).T) - np.hypot(*o.T)), "shape alone minus outline": boot(sh)}
                    out[f"{L} h"] = e
            elif part == "hours":
                for n, lo, hi in (("60 to 84 h", 60, 84), ("18 to 36 h", 18, 36)):
                    g = [x for x in got if lo - 1 <= x["hours"] <= hi + 1]; q = lambda k: np.array([x[k] for x in g]); out[n] = {"pairs": len(g), "overlap: Adrift, zero motion, outline": [round(float(np.median(q(k))), 3) for k in ("Adrift", "zero motion", "outline")], "Adrift minus zero motion": boot(q("Adrift") - q("zero motion"))} | {k: {"Adrift": round(float(np.median(q("Adrift, " + k))), 1), "zero motion": round(float(np.median(q("zero motion, " + k))), 1), "Adrift minus zero motion, below 0 is better": boot(q("Adrift, " + k) - q("zero motion, " + k))} for k in ("km from oil seen to oil of the model", "km between middles")} | {"each": [[x["days"], x["hours"], round(x["Adrift"], 2), round(x["zero motion"], 2)] for x in g]}      # noqa: B023, E731
            out["seconds"] = round(time.time() - t0); d = json.loads(OUT.read_text()) if OUT.exists() else {}; d[part] = out; OUT.write_text(json.dumps(d, indent=1)); print("==", part, json.dumps(out), flush=True)


if __name__ == "__main__":
    main()
