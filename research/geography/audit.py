"""How good are the coasts Pelagos draws and the coast it lets oil land on? Measured, not judged by eye.

    python research/geography/audit.py islands straits topology cost shoreline     # docs/research/geography.json; needs data/shore/*.zip (scripts/build_shore.py)

drawn: web/assets/basemap.bin, Natural Earth 1:50m, 0.01 deg steps.   landing: web/data/shore, 0.05 deg cells from Natural Earth 1:10m.
shoreline: against the zones walked by SCAT teams in 2010 (research/events/fetch.py scat), and GSHHG 2.3.7 (h) if data/geography/ has it.
"""

from __future__ import annotations

import gzip
import json
import sys
import time
from pathlib import Path

import numpy as np
import shapefile
import shapely
from PIL import Image, ImageDraw
from scipy.ndimage import label

ROOT = Path(__file__).resolve().parents[2]; sys.path[:0] = [str(ROOT), str(ROOT / "scripts")]
from build_shore import layer, polygons  # noqa: E402
from pelagos.shore import read  # noqa: E402

OUT = ROOT / "docs" / "research" / "geography.json"
# a box and two places of sea, one at each end: does water join them inside the box?
STRAITS = {"Gibraltar": ((35.4, -6.6, 36.6, -4.6), (35.9, -6.3), (36.0, -4.9)), "Dardanelles": ((39.8, 25.8, 40.7, 27.3), (39.95, 25.95), (40.6, 27.2)), "Bosporus": ((40.8, 28.7, 41.5, 29.5), (40.9, 28.85), (41.35, 29.2)), "Messina": ((37.7, 15.2, 38.5, 16.0), (37.8, 15.5), (38.4, 15.6)), "Bonifacio": ((41.1, 8.7, 41.6, 9.8), (41.3, 8.8), (41.3, 9.6)),
           "Øresund": ((55.2, 12.2, 56.5, 13.2), (55.35, 12.7), (56.3, 12.3)), "Great Belt": ((54.6, 10.4, 56.0, 11.4), (54.7, 10.9), (55.8, 11.0)), "Dover": ((50.5, 0.8, 51.6, 2.4), (50.6, 1.0), (51.5, 2.2)), "Singapore": ((0.9, 103.2, 1.6, 104.6), (1.12, 103.62), (1.32, 104.45)), "Hormuz": ((25.4, 55.4, 27.1, 57.2), (25.9, 55.5), (25.6, 57.0)),
           "Bab-el-Mandeb": ((12.1, 42.8, 13.4, 44.0), (13.3, 42.9), (12.2, 43.9)), "Cook": ((-42.0, 173.8, -40.3, 175.4), (-40.5, 174.3), (-41.8, 174.9)), "Bass": ((-41, 143.5, -38.5, 149), (-39.5, 144.0), (-39.5, 148.8)), "Torres": ((-11.2, 141, -9.2, 143.8), (-10.4, 141.2), (-10.0, 143.7)), "Sunda": ((-6.8, 104.8, -5.4, 106.3), (-6.6, 104.9), (-5.5, 106.1)),
           "Lombok": ((-9.1, 115.3, -8.1, 116.2), (-9.0, 115.75), (-8.15, 115.8)), "Tsugaru": ((40.9, 139.8, 42.0, 141.6), (41.2, 139.95), (41.4, 141.5)), "Kanmon": ((33.7, 130.6, 34.2, 131.3), (34.1, 130.75), (33.85, 131.2)), "Magellan": ((-54.2, -71.2, -52.2, -68.2), (-53.4, -70.6), (-52.45, -68.4)), "Suez, no strait": ((29.8, 32.2, 31.5, 33.0), (31.4, 32.6), (29.85, 32.55))}
PLACES = {"Aegean": (35, 23, 40, 28), "Maldives": (-1, 72, 8, 74.5), "Philippines": (9, 118, 14, 126), "Norway, fjords": (59, 4, 64, 10), "Louisiana": (28.8, -91.5, 30.4, -88), "Mauritius": (-21, 57, -19.5, 64), "Tuvalu, date line": (-10, 176, -5, 180), "Hawaii": (18.5, -161, 22.5, -154.5), "Chile, south": (-54, -76, -46, -71), "Bahamas": (22, -79, 27.5, -73)}


def drawn():
    b = (ROOT / "web" / "assets" / "basemap.bin").read_bytes(); n = np.frombuffer(b, "<u4", 4, 4); o = 20; lo = np.frombuffer(b, "<u4", n[0] + 1, o); o += 4 * (n[0] + 1); lp = np.frombuffer(b, "<i2", 2 * n[1], o).reshape(-1, 2); o += 4 * n[1]; ro = np.frombuffer(b, "<u4", n[2] + 1, o); o += 4 * (n[2] + 1); rp = np.frombuffer(b, "<i2", 2 * n[3], o).reshape(-1, 2)
    return [lp[lo[i]:lo[i + 1]] / 100 for i in range(n[0])], [rp[ro[i]:ro[i + 1]] / 100 for i in range(n[2])]


def raster(rings, w, box=(-90, -180, 90, 180)):
    """As globe.js does it: all rings, even-odd."""
    la0, lo0, la1, lo1 = box; h = round(w * (la1 - la0) / (lo1 - lo0)); a = np.zeros((h, w), bool)
    for r in rings:
        x, y = (r[:, 0] - lo0) / (lo1 - lo0) * w, (r[:, 1] - la0) / (la1 - la0) * h
        if x.max() < 0 or y.max() < 0 or x.min() > w or y.min() > h:
            continue
        x0, y0, x1, y1 = (int(v) for v in (max(0, np.floor(x.min())), max(0, np.floor(y.min())), min(w, np.ceil(x.max()) + 1), min(h, np.ceil(y.max()) + 1))); im = Image.new("1", (max(1, x1 - x0), max(1, y1 - y0))); ImageDraw.Draw(im).polygon(list(zip(x - x0 - 0.5, y - y0 - 0.5)), fill=1); a[y0:y0 + im.size[1], x0:x0 + im.size[0]] ^= np.asarray(im)[:h - y0, :w - x0]
    return a


def cut(mask, step, b):
    r0, r1 = (round((x + 90) / step) for x in (b[0], b[2])); c0, c1 = (round((x + 180) / step) for x in (b[1], b[3])); return mask[r0:r1, c0:c1]


def islands():
    """Islands of the 1:10m set that the drawn map has no land for, and what the landing grid makes of their size."""
    fine = polygons("ne_10m_land") + polygons("ne_10m_minor_islands"); rings = [shapely.make_valid(shapely.Polygon(r)) for r in drawn()[1] if len(r) > 3]; tree = shapely.STRtree(rings); area = np.array([p.area * 111.195 ** 2 * np.cos(np.radians(p.centroid.y)) for p in fine])
    gone = np.ones(len(fine), bool); i, _ = tree.query(np.array(fine), predicate="dwithin", distance=0.03); gone[i] = False; s = read(); out = {}
    for lo, hi in ((0, 1), (1, 10), (10, 100), (100, 1000), (1000, 1e9)):
        k = (area >= lo) & (area < hi); out[f"{lo} to {hi:.0f} km2"] = {"islands in 1:10m": int(k.sum()), "not drawn": int((k & gone).sum())}
    here = {}
    for n, b in PLACES.items():
        q = shapely.box(b[1], b[0], b[3], b[2]); k = np.array([q.contains(p.representative_point()) for p in fine]); true = sum(p.area for p in (shapely.intersection(q, x) for x in np.array(fine)[shapely.STRtree(fine).query(q)])); m = cut(s.land, 0.05, b); d2, d4 = (raster(drawn()[1], w, b) for w in (round((b[3] - b[1]) * 2048 / 360 * 8), round((b[3] - b[1]) * 4096 / 360 * 4)))
        w50 = raster(drawn()[1], round((b[3] - b[1]) / 0.01), b); f = 5; g = np.repeat(np.repeat(m, f, 0), f, 1)[:w50.shape[0], :w50.shape[1]]; w50 = w50[:g.shape[0], :g.shape[1]]
        here[n] = {"islands in 1:10m": int(k.sum()), "not drawn": int((k & gone).sum()), "land: landing grid over 1:10m": round(float(m.sum() * 0.0025 / true), 2), "drawn land where oil floats on, km2": round(float((w50 & ~g).sum() * (0.01 * 111.195) ** 2 * np.cos(np.radians((b[0] + b[2]) / 2)))), "drawn sea where oil lands, km2": round(float((~w50 & g).sum() * (0.01 * 111.195) ** 2 * np.cos(np.radians((b[0] + b[2]) / 2))))}
    return {"by size": out, "places": here}


def straits():
    s = read(); rings = drawn()[1]; fine = [np.array(r.coords) for p in polygons("ne_10m_land") + polygons("ne_10m_minor_islands") for r in (p.exterior, *p.interiors)]; out = {}
    def joined(land, b, a, z):
        l, _ = label(~land, np.ones((3, 3))); h, w = land.shape; at = lambda p: (min(h - 1, int((p[0] - b[0]) / (b[2] - b[0]) * h)), min(w - 1, int((p[1] - b[1]) / (b[3] - b[1]) * w))); i, j = l[at(a)], l[at(z)]; return "open" if i and i == j else "closed" if i and j else "end on land"      # noqa: E731
    for n, (b, a, z) in STRAITS.items():
        w = b[3] - b[1]; out[n] = {"landing 0.05 deg": joined(cut(s.land, 0.05, b), b, a, z), "drawn, desktop texture": joined(raster(rings, max(3, round(w * 4096 / 360)), b), b, a, z), "drawn, phone texture": joined(raster(rings, max(3, round(w * 2048 / 360)), b), b, a, z), "1:50m lines": joined(raster(rings, round(w / 0.01), b), b, a, z), "1:10m, 0.025 deg": joined(raster(fine, round(w / 0.025), b), b, a, z), "1:10m, 0.01 deg": joined(raster(fine, round(w / 0.01), b), b, a, z)}
    return out


def topology():
    """Are the rings sound; what happens at the date line, at the poles and in lakes?"""
    lines, rings = drawn(); p = [shapely.Polygon(r) for r in rings if len(r) > 3]; fine = polygons("ne_10m_land"); s = read(); seam = [l for l in lines if (np.abs(l[:, 0]) > 179.99).sum() > 1]
    at = lambda la, lo: bool(s(la, lo))      # noqa: E731
    full = raster(rings, 4096)
    look = lambda la, lo: bool(full[min(2047, int((la + 90) / 180 * 2048)), int((lo + 180) / 360 * 4096)])      # noqa: E731
    probe = {"Caspian": (42, 51), "Lake Superior": (47.7, -87.5), "Lake Victoria": (-1, 33), "Fiji, Taveuni at 180": (-16.85, -179.97), "Wrangel Island, east": (71.2, -179.3), "Wrangel Island, west": (71.2, 179.6), "Chukotka at 180": (67.5, 180 - 1e-6), "South Pole": (-89.9, 0), "North Pole": (89.9, 0), "Ross Ice Shelf": (-81, 180 - 1e-6)}
    return {"rings": len(rings), "rings not simple": sum(not x.is_valid for x in p), "1:10m parts not valid after repair": sum(not x.is_valid for x in fine), "1:10m parts with holes": sum(bool(x.interiors) for x in fine), "drawn lines that run along the date line": len(seam), "land at": {k: {"landing": at(*v), "drawn": look(*v)} for k, v in probe.items()}}


def pack(polys, q, tol):
    """Rings simplified by tol, in steps of q degrees, differences, gzip."""
    out, n = [], 0
    for p in polys:
        g = shapely.simplify(p, tol) if tol else p
        for r in ([g.exterior, *g.interiors] if g.geom_type == "Polygon" else []):
            a = np.round(np.array(r.coords) / q).astype(np.int64); a = a[np.r_[True, np.any(np.diff(a, axis=0), 1)]]
            if len(a) > 3:
                out.append(np.diff(a, axis=0, prepend=[[0, 0]]).astype("<i4")); n += len(a)
    d = np.concatenate(out); small = d.astype("<i2"); return n, len(gzip.compress(small.tobytes(), 9))


def cost():
    fine = polygons("ne_10m_land") + polygons("ne_10m_minor_islands"); s = read(); out = {"now": {"basemap.bin, kB": round((ROOT / "web/assets/basemap.bin").stat().st_size / 1000), "gzip, kB": round(len(gzip.compress((ROOT / "web/assets/basemap.bin").read_bytes(), 9)) / 1000), "shore.bin.gz, kB": round((ROOT / "web/data/shore/shore.bin.gz").stat().st_size / 1000)}}
    for tol in (0.0, 0.002, 0.005, 0.01):
        n, z = pack(fine, 0.001, tol); out[f"1:10m, all of it, simplified by {tol} deg"] = {"points": n, "gzip, kB": round(z / 1000)}
    for f in sorted((ROOT / "data" / "geography").glob("GSHHS_[ih]_L1.shp")):
        g = [shapely.make_valid(shapely.Polygon(x.points)) for x in shapefile.Reader(str(f)).iterShapes() if len(x.points) > 3]; g = [y for x in g for y in shapely.get_parts(x) if y.geom_type == "Polygon"]
        for tol in (0.0, 0.005):
            n, z = pack(g, 0.001, tol); out[f"GSHHG {f.name[6]}, no Antarctica, simplified by {tol} deg"] = {"points": n, "gzip, kB": round(z / 1000)}
    q = shapely.box(-96, 24, -82, 31.1); g = [x for p in np.array(fine)[shapely.STRtree(fine).query(q)] for x in shapely.get_parts(shapely.intersection(p, q)) if x.geom_type == "Polygon"]; n, z = pack(g, 0.001, 0); out["1:10m, the northern Gulf alone"] = {"points": n, "gzip, kB": round(z / 1000)}
    for w in (2048, 4096, 8192, 16384):
        out[f"one texture {w} wide"] = {"km a pixel": round(40075 / w, 1), "MB on the graphics card, one byte": round(w * w / 2 / 1e6, 1)}
    out["a window of 1024 by 1024 over 12 deg"] = {"km a pixel": round(12 * 111.2 / 1024, 1), "MB on the graphics card, one byte": 1.0}; t0 = time.time(); raster([np.array(r.coords) for p in g for r in (p.exterior, *p.interiors)], 1024, (24, -96, 31.1, -82)); out["to draw the window here, s"] = round(time.time() - t0, 3); del s; return out


def shoreline():
    """Distance from the places where SCAT teams stood on the shore to each drawn coast."""
    pts = []
    for f in ("SCAT_Shoreline_All_Surveys_Louisiana_2014_09_30", "SCAT_AllZones_Mobile_2014_0927Sorted"):
        for x in shapefile.Reader(str(ROOT / "data/events/scat" / f), encoding="latin1").iterShapes():
            if x.points:
                pts.append(x.points[len(x.points) // 2])
    pts = np.unique(np.round(pts, 3), axis=0); k = np.cos(np.radians(29.8)); flat = lambda g: shapely.transform(g, lambda a: a * [k * 111.195, 111.195]); P = shapely.points(pts * [k * 111.195, 111.195]); box = shapely.box(-94.5, 28.5, -83.5, 31)      # noqa: E731
    fine = [p.boundary for p in polygons("ne_10m_land") + polygons("ne_10m_minor_islands")]; near = lambda g: [flat(shapely.intersection(x, box)) for x in np.array(g)[shapely.STRtree(g).query(box)]]      # noqa: E731
    sets = {"drawn now, 1:50m": near([shapely.LineString(l) for l in drawn()[0]]), "1:10m": near(fine)}
    for f in sorted((ROOT / "data" / "geography").glob("GSHHS_*_L1.shp")):
        g = [shapely.LineString(s.points) for s in shapefile.Reader(str(f)).iterShapes(bbox=box.bounds)]; sets[f"GSHHG 2.3.7, {f.name[6]}"] = near(g)
    out = {"places": len(pts)}; s = read(); r, c = s.cell(pts[:, 1], pts[:, 0]); from pelagos.shore import coast_cells
    cc = coast_cells(s.land); a = np.zeros(len(pts), bool)
    for i in (-1, 0, 1):
        for j in (-1, 0, 1):
            a |= cc[r + i, c + j]
    for n, g in sets.items():
        i, d = shapely.STRtree(g).query_nearest(P, return_distance=True, all_matches=False); d = d if len(d) == len(P) else d[np.argsort(i[0])]; out[n] = {"median km": round(float(np.median(d)), 2), "95 % within, km": round(float(np.percentile(d, 95)), 1), "within 1 km": round(float((d < 1).mean()), 2)}
    out["landing grid: a coast cell in the same or a neighbouring cell"] = round(float(a.mean()), 3); return out


def landing():
    """Does the grid matter for the answer? The oil of 2010, a fifth of the start days, with coasts of 0.05 and 0.01 deg from the same 1:10m shapes."""
    import check_drift_oil as c
    from pelagos.drift import ASHORE, drift
    s = read(); b = (24, -96, 31.1, -82); fine = [np.array(r.coords) for p in polygons("ne_10m_land") + polygons("ne_10m_minor_islands") for r in (p.exterior, *p.interiors)]; f = raster(fine, 1400, b)
    def near(la, lo):
        r, k = np.floor((np.asarray(la) - b[0]) / 0.01), np.floor((np.asarray(lo) - b[1]) / 0.01); ok = (r >= 0) & (k >= 0) & (r < f.shape[0]) & (k < f.shape[1]); return ok & f[np.where(ok, r, 0).astype(int), np.where(ok, k, 0).astype(int)]
    S = np.load(ROOT / "data" / "oil" / "starts.npz"); cur, wind = c.films(); out = {}
    for name, land, how in (("0.05 deg", s, 1), ("0.01 deg", near, 1)):
        got, spot = [], []
        for i in range(0, len(S["day"]), 5):
            k = slice(0, None, 2); start = float((S["day"][i] - c.T0.astype("datetime64[D]")) / np.timedelta64(1, "h")) + 18
            r = drift(S["lat"][i][k], S["lon"][i][k], start, 72, cur, wind, c.OIL, windage=0.03, land=land, delay_h=S["wait"][k], seed=5); a = r.fate == ASHORE; got.append(float(a.mean())); spot.append((r.lat[-1], r.lon[-1], a))
        out[name] = spot; out[name + ", share ashore"] = round(float(np.mean(got)), 4)
    a, b2 = out.pop("0.05 deg"), out.pop("0.01 deg"); d = np.concatenate([111.195 * np.hypot(x[0] - y[0], (x[1] - y[1]) * np.cos(np.radians(x[0])))[x[2] & y[2]] for x, y in zip(a, b2)]); out |= {"start days": len(a), "same fate": round(float(np.mean([np.mean(x[2] == y[2]) for x, y in zip(a, b2)])), 3), "landed in both: km apart, median and 95 %": [round(float(v), 1) for v in np.percentile(d, [50, 95])]}; return out


if __name__ == "__main__":
    d = json.loads(OUT.read_text()) if OUT.exists() else {}; OUT.parent.mkdir(parents=True, exist_ok=True)
    for x in sys.argv[1:]:
        got = globals()[x](); d = json.loads(OUT.read_text()) if OUT.exists() else {}; d[x] = got; OUT.write_text(json.dumps(d, indent=1, ensure_ascii=False)); print(x, json.dumps(got, indent=1, ensure_ascii=False))
