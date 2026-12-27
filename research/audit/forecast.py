"""Part G of docs/experiments/audit-plan.md: NOAA's own forecast maps of 2010, read from the vector PDFs, against the same outlines.

    python research/audit/forecast.py 72 [24]        # docs/experiments/audit-forecast.json ; needs pdftocairo and pdftotext (poppler)

The oil on a map is drawn in three blues (light, medium, heavy). The frame carries its degrees, so a place on the page is a place on the sea.
"""

from __future__ import annotations

import json
import re
import subprocess
import sys
import tempfile
import zipfile
from concurrent.futures import ProcessPoolExecutor
from datetime import datetime
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]; sys.path[:0] = [str(ROOT), str(ROOT / "scripts"), str(ROOT / "research" / "audit")]
MAPS, OUT = ROOT / "data" / "audit" / "maps", ROOT / "docs" / "experiments" / "audit-forecast.json"
NUM = r"-?\d+(?:\.\d+)?"


def colour(s):
    m = re.match(r"rgb\(([\d.]+)%, *([\d.]+)%, *([\d.]+)%\)", s); return tuple(float(x) for x in m.groups()) if m else None


def blue(c):
    return c is not None and c[2] > 70 and c[0] < 12 and c[2] - c[0] > 60


def rings(d, T):
    """Straight pieces of a path, in points of the page (curves by their ends)."""
    out, now = [], []
    for op, rest in re.findall(r"([MLCZ])([^MLCZ]*)", d):
        v = [float(x) for x in re.findall(NUM, rest)]
        if op == "M":
            now = [v[:2]]; out.append(now)
        elif op in "LC" and len(v) >= 2:
            now.append(v[-2:])
    a, b, c, e, f, g = T; return [np.array(r) @ np.array([[a, b], [c, e]]) + [f, g] for r in out if len(r) > 2]


def page(job):
    name, raw = job
    with tempfile.TemporaryDirectory() as tmp:
        p = Path(tmp) / "m.pdf"; p.write_bytes(raw); svg = Path(tmp) / "m.svg"; subprocess.run(["pdftocairo", "-svg", p, svg], check=True, capture_output=True); words = subprocess.run(["pdftotext", "-bbox", p, "-"], check=True, capture_output=True, text=True).stdout; text = subprocess.run(["pdftotext", "-layout", p, "-"], capture_output=True, text=True).stdout; s = svg.read_text()
    W = [(m[4], (float(m[0]) + float(m[2])) / 2, (float(m[1]) + float(m[3])) / 2) for m in re.findall(r'<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([^<]*)</word>', words)]
    lon = sorted({(round(-int(m[1]) - int(m[2] or 0) / 60, 3), round(x)) for w, x, y in W if (m := re.match(r"(\d\d)°(\d+)?.*W", w))}); lat = sorted({(round(int(m[1]) + int(m[2] or 0) / 60, 3), round(y)) for w, x, y in W if (m := re.match(r"(\d\d)°(\d+)?.*N", w))})
    if len({a for a, _ in lon}) < 3 or len({a for a, _ in lat}) < 2:
        return name, None, f"no degrees: {len(lon)} {len(lat)}"
    fx, fy = np.polyfit([x for _, x in lon], [a for a, _ in lon], 1), np.polyfit([y for _, y in lat], [a for a, _ in lat], 1); res = max(np.abs(np.polyval(fx, [x for _, x in lon]) - [a for a, _ in lon]).max(), np.abs(np.polyval(fy, [y for _, y in lat]) - [a for a, _ in lat]).max())
    m = re.search(r"Estimate for: *(\d{4}) *CDT, *\w+, *(\d+/\d+/\d+)", text); q = re.search(r"Date Prepared: *(\d{4}) *CDT, *\w+, *(\d+/\d+/\d+)", text)
    if not m or not q:
        return name, None, "no date"
    when = lambda m: np.datetime64(datetime.strptime(m[2] + m[1], "%m/%d/%y%H%M"), "s") + np.timedelta64(5, "h")      # noqa: E731
    polys, sort = [], {}
    for t in re.findall(r"<path[^>]*>", s):
        k = re.search(r'fill="([^"]*)"', t); k = colour(k[1]) if k else None
        if blue(k):
            d = re.search(r' d="([^"]*)"', t)[1]; T = re.search(r'transform="matrix\(([^)]*)\)"', t); T = [float(x) for x in re.findall(NUM, T[1])] if T else [1, 0, 0, 1, 0, 0]
            for r in rings(d, T):
                polys.append(np.stack([np.polyval(fx, r[:, 0]), np.polyval(fy, r[:, 1])], 1)); key = str(tuple(round(x) for x in k)); sort[key] = sort.get(key, 0) + 1
    return name, {"made": when(q), "for": when(m), "rings": polys, "colours": sort, "misfit, deg": round(float(res), 3), "frame": [min(a for a, _ in lat), min(a for a, _ in lon)]}, None


def main(h):
    import pickle
    f = MAPS / f"{h}.pkl"
    if not f.exists():
        z = zipfile.ZipFile(MAPS / f"{h}.zip"); L = sorted((i for i in z.infolist() if i.filename.lower().endswith(".pdf")), key=lambda i: i.filename); L = [i for i in L if "2010-05-1" <= re.search(r"2010-\d\d-\d\d", i.filename)[0][:9] and re.search(r"2010-\d\d-\d\d", i.filename)[0] <= "2010-07-16"]
        with ProcessPoolExecutor(3) as pool:
            got = list(pool.map(page, ((i.filename.split("/")[-1], z.read(i)) for i in L)))
        pickle.dump(got, open(f, "wb"))
    got = pickle.load(open(f, "rb")); ok = [g for g in got if g[1]]; score(h, ok, [(a, e) for a, _, e in got if e])


def score(h, ok, bad):
    import shapely
    from shapely.ops import unary_union
    import score as q
    q.load(); S, DAYS, D, L = q.S, q.DAYS, np.timedelta64(1, "D"), int(h); by = {}
    for name, x, _ in ok:
        made = (x["made"] - np.timedelta64(5, "h")).astype("M8[D]"); by[made] = (name, x)                      # one map a day, by the American date: the last
    rows, off = [], 0
    for made, (name, x) in sorted(by.items()):
        d = x["for"].astype("M8[D]"); off += (d - made) / D != L // 24
        if made not in DAYS or d not in DAYS or made not in S["day"] or (d - made) / D != L // 24:
            continue
        g = []
        for r in x["rings"]:
            box = shapely.box(*r.min(0), *r.max(0)); p = shapely.make_valid(shapely.Polygon(r))
            if len(r) <= 6 and p.area > 0.98 * box.area:
                continue                                                                                       # the key: small boxes
            g.append(p)
        i = int(np.flatnonzero(S["day"] == made)[0]); A = q.area(); f = q.inside(unary_union(g)); was, now = q.inside(DAYS[made]), q.inside(DAYS[d]); size = float((A * was).sum())
        if not f.any():
            continue
        k = lambda m: (q.iou(m, now, A), float(np.hypot(*q.km(q.centre(m), q.centre(now)))), float((A * m).sum()) / float((A * now).sum()))      # noqa: E731
        w = lambda c: (lambda a, b, m: q.densest(q.count(a, b, w=m), size, A))(*q.stored(c, i, L))      # noqa: E731
        rows.append({"map": name, "NOAA": k(f), "outline": k(was), "Adrift": k(w("Adrift")), "OpenOil O-C": k(w("OpenOil O-C")), "NOAA like the outline it began from": q.iou(f, was, A), "hours": float((x["for"] - x["made"]) / np.timedelta64(1, "h"))})
    c = lambda m, j: np.array([r[m][j] for r in rows]); out = {"maps read": len(ok), "not read": [a for a, _ in bad], "maps for another day than expected": int(off), "days compared": len(rows), "hours from making to validity, median": float(np.median([r["hours"] for r in rows])), "colours": "light, medium and heavy together"}      # noqa: E731
    out |= {m: {"overlap": round(float(np.median(c(m, 0))), 3), "km between middles": round(float(np.median(c(m, 1))), 1), "area over area seen": round(float(np.median(c(m, 2))), 2)} for m in ("NOAA", "outline", "Adrift", "OpenOil O-C")}
    out |= {"overlap": {f"{a} minus {b}": q.boot(c(a, 0) - c(b, 0)) for a, b in (("NOAA", "outline"), ("Adrift", "outline"), ("Adrift", "NOAA"))}, "km between middles": {f"{a} minus {b}": q.boot(c(a, 1) - c(b, 1)) for a, b in (("NOAA", "outline"), ("Adrift", "outline"), ("Adrift", "NOAA"))}, "days NOAA is better than the outline": int((c("NOAA", 0) > c("outline", 0)).sum()), "NOAA against the outline it began from, overlap": round(float(np.median([r["NOAA like the outline it began from"] for r in rows])), 3)}
    d = json.loads(OUT.read_text()) if OUT.exists() else {}; d[f"{h} h"] = out; OUT.write_text(json.dumps(d, indent=1)); print(json.dumps(out, indent=1))


if __name__ == "__main__":
    for h in sys.argv[1:]:
        main(h)
