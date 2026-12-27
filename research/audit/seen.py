"""What was seen, and when? The daily outlines of NOAA/NESDIS taken apart into the single images they were made of. No model in here.

    python research/audit/seen.py        # docs/experiments/audit-seen.json and data/audit/images.pkl
"""

from __future__ import annotations

import io
import json
import pickle
import re
import sys
import zipfile
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
import shapefile
import shapely
from pyproj import CRS, Transformer
from shapely.geometry import shape
from shapely.ops import unary_union

ROOT = Path(__file__).resolve().parents[2]; sys.path[:0] = [str(ROOT), str(ROOT / "scripts")]
import check_drift_oil as c  # noqa: E402

IMG = ROOT / "data" / "audit" / "images"


def outline(f):
    """[(time UTC, name, polygon)] of the shapefiles in one zip. The time is the one in the name: 20100520_1156."""
    out = []
    try:
        z = zipfile.ZipFile(f)
        for base in sorted({n[:-4] for n in z.namelist() if n.lower().endswith(".shp")}):
            part = lambda e: io.BytesIO(z.read(next(x for x in z.namelist() if x.lower() == (base + e).lower())))      # noqa: B023, E731
            m = re.search(r"(2010\d{4})_?(\d{4})(?!\d)", base.split("/")[-1]) or re.search(r"(2010\d{4})_(\d{4})(?!\d)", f.name)
            if not m or "anom" in base.lower():
                continue
            r = shapefile.Reader(shp=part(".shp"), dbf=part(".dbf"), shx=part(".shx")); T = Transformer.from_crs(CRS.from_wkt(part(".prj").read().decode()), 4326, always_xy=True)
            g = unary_union([shapely.transform(shape(s.__geo_interface__), T.transform, interleaved=False).buffer(0) for s in r.shapes() if s.shapeType in (5, 15, 25)]); d, h = m[1], m[2]
            if not g.is_empty and int(h[:2]) < 24:
                out.append((np.datetime64(f"{d[:4]}-{d[4:6]}-{d[6:]}T{h[:2]}:{h[2:]}", "s"), f"{f.parent.name}/{f.name}:{base.split('/')[-1]}", g))
    except Exception as e:      # noqa: BLE001
        return [(None, f"{f.parent.name}/{f.name}: {type(e).__name__}", None)]
    return out


def main():
    with ProcessPoolExecutor(4) as p:
        got = [x for l in p.map(outline, sorted(IMG.glob("*/*.zip"))) for x in l]
    bad = [n for t, n, _ in got if t is None]; by = {}
    for t, n, g in got:
        if t is not None and (t not in by or g.area > by[t][1].area):
            by[t] = (n, g)                                                       # the same image twice: the larger file
    pics = [(t, *by[t]) for t in sorted(by)]; pickle.dump(pics, open(ROOT / "data" / "audit" / "images.pkl", "wb")); days = c.outlines(); M = {t: c.cells(g) for t, _, g in pics}; km2 = lambda m: float((c.AREA * m).sum()); out = {"images read": len(pics), "files not read": bad, "days": {}}      # noqa: E731
    for d, g in sorted(days.items()):
        whole = c.cells(g); near = [(t, M[t]) for t, _, _ in pics if d - np.timedelta64(12, "h") <= t < d + np.timedelta64(36, "h") and M[t].any()]
        # an image belongs to the day's outline if nearly all it shows is in it
        used = [(t, m, km2(m & whole) / km2(m)) for t, m in near if km2(m & whole) >= 0.9 * km2(m)]; cover = np.zeros_like(whole)
        for _, m, _ in used:
            cover |= m
        share = {str(t)[5:16]: round(km2(m & whole) / km2(whole), 2) for t, m, _ in used} if whole.any() else {}
        w = np.array([km2(m & whole) for _, m, _ in used]); hrs = np.array([float((t - d.astype("M8[s]")) / np.timedelta64(1, "h")) for t, _, _ in used])
        out["days"][str(d)] = {"km2": round(km2(whole)), "images in it, and their share of it": share, "explained": round(km2(cover & whole) / km2(whole), 2) if whole.any() else None, "mean hour UTC, by area": round(float((w * hrs).sum() / w.sum()), 1) if len(w) else None, "first to last, h": round(float(np.ptp(hrs)), 1) if len(w) else None}
    k = [x for d, x in out["days"].items() if "2010-05-17" <= d <= "2010-07-15" and x["explained"]]; e = [x for x in k if x["explained"] >= 0.8]; h = np.array([x["mean hour UTC, by area"] for x in e]); s = np.array([x["first to last, h"] for x in e])
    out["in short"] = {"days with an outline": len(k), "days whose images we could name (80 % of the area)": len(e), "mean hour, percentiles 0 10 25 50 75 90 100": [round(float(v), 1) for v in np.percentile(h, [0, 10, 25, 50, 75, 90, 100])], "within 3 h of 18 UTC": int((np.abs(h - 18) <= 3).sum()), "one image only": int((s == 0).sum()), "images spread over more than 6 h": int((s > 6).sum())}
    # two pictures of the same hours: how alike are they, and how alike is a picture to the next one, by hours between
    pair = []
    for i, (t, m) in enumerate(M.items()):
        for u, q in list(M.items())[i + 1:]:
            dt = float((u - t) / np.timedelta64(1, "h"))
            if dt > 96:
                break
            if m.any() and q.any() and np.datetime64("2010-05-17") <= t <= np.datetime64("2010-07-15"):
                pair.append((dt, c.iou(m, q), km2(q) / km2(m)))
    p = np.array(pair); out["two single images, overlap by hours between"] = {f"{a} to {b} h": {"pairs": int(k.sum()), "overlap, median and quartiles": [round(float(v), 3) for v in np.percentile(p[k, 1], [50, 25, 75])], "area ratio, 10 and 90 %": [round(float(v), 2) for v in np.percentile(p[k, 2], [10, 90])]} for a, b in ((0, 1), (1, 3), (3, 8), (8, 16), (20, 28), (44, 52), (68, 76)) for k in [(p[:, 0] >= a) & (p[:, 0] < b)] if k.any()}
    (ROOT / "docs" / "experiments" / "audit-seen.json").write_text(json.dumps(out, indent=1)); print(json.dumps({k: v for k, v in out.items() if k != "days"}, indent=1)); print(*list(out["days"].items())[:60:4], sep="\n")


if __name__ == "__main__":
    main()
