"""The streets of the sea-level room: NOAA's flood maps at every half foot from 0 to 10, for five places, one small picture each.

    python scripts/build_places.py fetch norfolk [...]     # NOAA's tiles, kept only in memory; writes data/arrivals/sea/<id>.npz
    python scripts/build_places.py build                   # web/sea-level/places/<id>.png, <id>-ground.png, places.json

<id>.png: red = the first of NOAA's half feet at which water connected with the sea stands there (0 it is sea already, 1 is half a foot, 20 is 10 ft, 255 not by 10 ft);
green = the first half foot at which NOAA draws the place as low ground without a way for the sea (255 never; 0 already today); blue = bits 1, 2, 4, 8: NOAA is less than 80 % sure at 1, 3, 6, 10 ft; bit 16: behind walls.
Nothing lies between two of NOAA's maps, so the staff of the page moves in NOAA's steps. Roads: US Census Bureau, TIGERweb. All of it public domain.
The places were chosen, with the reason, before their numbers were looked at (docs/experiments/arrivals-plan.md, S).
"""

from __future__ import annotations

import hashlib
import io
import json
import math
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import quote

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]; RAW = ROOT / "data" / "arrivals" / "sea"; OUT = ROOT / "web" / "sea-level" / "places"
NOAA = "https://coast.noaa.gov/arcgis/rest/services/dc_slr/{}/MapServer/tile/{}/{}/{}"; ROADS = "https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/Transportation/MapServer/export"; GAUGE = "https://api.tidesandcurrents.noaa.gov/dpapi/prod/webapi/"
LEVELS = [k / 2 for k in range(21)]; SURE = (1, 3, 6, 10); LOW_GREEN = (85, 255, 0); UNSURE = (255, 170, 0)
# id: name, state, zoom of the map, north-west tile, gauge. The order is the order of the walk.
PLACES = {
    "norfolk": ("Norfolk", "Virginia", 12, (1178, 1594), "8638610"),
    "new-orleans": ("New Orleans", "Louisiana", 13, (2045, 3378), "8761724"),
    "miami": ("Miami", "Florida", 13, (2270, 3486), "8723214"),
    "honolulu": ("Honolulu", "Hawaii", 13, (502, 3597), "1612340"),
    "new-york": ("New York", "New York", 13, (2411, 3078), "8518750"),
}
name = lambda ft: f"slr_{int(ft)}ft" if ft == int(ft) else f"slr_{int(ft)}_5ft"      # noqa: E731


def get(url, tries=4):
    for k in range(tries):
        r = subprocess.run(["curl", "-sSfL", "-m", "40", url], capture_output=True)
        if r.returncode == 0 and r.stdout:
            return r.stdout
        time.sleep(1 + 2 * k)
    raise SystemExit(f"no answer: {url[:140]} {r.stderr[:200]}")


def bounds(z, x, y):
    m = 20037508.342789244; s = 2 * m / 2**z; return -m + x * s, m - (y + 4) * s, -m + (x + 4) * s, m - y * s


def streets(pid):
    """Two pictures of the streets, without the signs and names the service would draw into them."""
    _, _, z, (x0, y0), _ = PLACES[pid]; w, s, e, n = bounds(z, x0, y0); out = {}; big = 4096 if z == 12 else 2048      # the service draws small streets only when close
    for k, layers in {"major": ((2, 3.0), (6, 2.0)), "local": ((8, 1.2),)}.items():
        look = [{"id": i, "source": {"type": "mapLayer", "mapLayerId": i}, "drawingInfo": {"showLabels": False, "renderer": {"type": "simple", "symbol": {"type": "esriSLS", "style": "esriSLSSolid", "color": [255, 255, 255, 255], "width": px * (1.5 if z == 13 else 1.0)}}}} for i, px in layers]
        img = Image.open(io.BytesIO(get(f"{ROADS}?bbox={w},{s},{e},{n}&bboxSR=3857&imageSR=3857&size={big},{big}&dpi=96&format=png32&transparent=true&f=image&dynamicLayers={quote(json.dumps(look))}"))).convert("RGBA"); out[k] = np.asarray(img.resize((1024, 1024), Image.BOX))[..., 3]
    return out


def restreet(pid):
    f = RAW / f"{pid}.npz"; d = dict(np.load(f)); d |= {f"road_{k}": v for k, v in streets(pid).items()}; np.savez_compressed(f, **d); print(pid, {k: round(float((d[f"road_{k}"] > 60).mean()), 3) for k in ("major", "local")})


def fetch(pid):
    _, _, z, (x0, y0), gauge = PLACES[pid]; jobs = [(s, x0 + i, y0 + j) for s in [name(ft) for ft in LEVELS] + [f"conf_{ft}ft" for ft in SURE] for i in range(4) for j in range(4)]; sums = hashlib.sha256()

    def tile(j):
        return get(NOAA.format(j[0], z, j[2], j[1]))
    with ThreadPoolExecutor(10) as pool:
        got = dict(zip(jobs, pool.map(tile, jobs)))
    kind = {}; colours = {}
    for s in dict.fromkeys(j[0] for j in jobs):
        a = np.zeros((1024, 1024, 4), np.uint8)
        for i in range(4):
            for j in range(4):
                b = got[(s, x0 + i, y0 + j)]; sums.update(b); a[256 * j:256 * j + 256, 256 * i:256 * i + 256] = np.asarray(Image.open(io.BytesIO(b)).convert("RGBA"))
        on, rgb = a[..., 3] > 0, a[..., :3]
        if s.startswith("conf"):
            kind[s] = on & (rgb == UNSURE).all(-1)
        else:
            low = on & (rgb == LOW_GREEN).all(-1); kind[s] = np.where(low, 2, np.where(on, 1, 0)).astype(np.uint8); blue = rgb[on & ~low].astype(int); colours[s] = [int(v) for v in (blue.min(0) if len(blue) else [0, 0, 0])] + [int(v) for v in (blue.max(0) if len(blue) else [0, 0, 0])]
    roads = streets(pid)
    trend = next(t for t in json.loads(get(f"{GAUGE}product/sealvltrends.json?station={gauge}"))["SeaLvlTrends"] if t["stationId"] == gauge); rise = json.loads(get(f"{GAUGE}product/slr_projections.json?station={gauge}&report_year=2022&units=metric"))["SlrProjections"]; days = json.loads(get(f"{GAUGE}htf/htf_projection_decadal.json?station={gauge}")); RAW.mkdir(parents=True, exist_ok=True)
    np.savez_compressed(RAW / f"{pid}.npz", **kind, **{f"road_{k}": v for k, v in roads.items()}); (RAW / f"{pid}.json").write_text(json.dumps({"tiles": len(jobs), "sha256 of all tiles": sums.hexdigest(), "colours": colours, "trend": trend, "days": days, "rise": rise, "fetched": time.strftime("%Y-%m-%d")}))
    print(pid, len(jobs), "tiles;", {s: round(float((kind[s] == 1).mean()), 3) for s in ("slr_0ft", "slr_3ft", "slr_10ft")}, "low", {s: round(float((kind[s] == 2).mean()), 3) for s in ("slr_0ft", "slr_3ft", "slr_10ft")}, "roads", {k: round(float((v > 60).mean()), 3) for k, v in roads.items()})


# Why the sea comes, one sentence each, and names at their places: (name, latitude, longitude, is it water?, only when close).
WHY = {
    "norfolk": ("The ground sinks here while the sea rises. More than half of the change is the ground.", "US Geological Survey, Circular 1392 (2013)"),
    "new-orleans": ("Walls and pumps keep the sea out of this city. NOAA draws no flood behind the walls.", "NOAA's outline of the walled areas, on this page"),
    "miami": ("The ground is limestone full of holes. A wall at the beach would not keep out what comes from below.", "US Geological Survey, Biscayne aquifer"),
    "honolulu": ("The sea comes up through the drains and the ground before it comes over the beach.", "Habel et al. (2020), Scientific Reports 10, 3796"),
    "new-york": ("The sea has been measured here since 1856. The ground is still sinking a little, as it has since the ice age.", "NOAA, station 8518750; Sweet et al. (2022)"),
}
NAMES = {
    "norfolk": [("Norfolk", 36.8527, -76.2850, 0, 0), ("Portsmouth", 36.8307, -76.3062, 0, 0), ("Hampton Roads", 36.9525, -76.3780, 1, 0), ("Elizabeth River", 36.8985, -76.3330, 1, 0), ("Willoughby Bay", 36.9569, -76.2925, 1, 1), ("Sewells Point", 36.9429, -76.3285, 0, 1)],
    "new-orleans": [("French Quarter", 29.9590, -90.0650, 0, 0), ("Lower Ninth Ward", 29.9680, -90.0140, 0, 0), ("Lakeview", 30.0060, -90.1080, 0, 0), ("Gentilly", 30.0080, -90.0560, 0, 1), ("Algiers", 29.9330, -90.0300, 0, 1), ("Lake Pontchartrain", 30.0480, -90.0800, 1, 0), ("Mississippi", 29.9420, -90.0560, 1, 0)],
    "miami": [("Miami", 25.7750, -80.2080, 0, 0), ("Miami Beach", 25.7930, -80.1350, 0, 0), ("Little Haiti", 25.8260, -80.1950, 0, 1), ("Coconut Grove", 25.7330, -80.2370, 0, 1), ("Biscayne Bay", 25.8180, -80.1640, 1, 0), ("Virginia Key", 25.7430, -80.1560, 0, 1)],
    "honolulu": [("Honolulu", 21.3080, -157.8560, 0, 0), ("Waikīkī", 21.2790, -157.8260, 0, 0), ("the airport", 21.3230, -157.9250, 0, 0), ("Diamond Head", 21.2610, -157.8060, 0, 1), ("Māmala Bay", 21.2750, -157.8800, 1, 0)],
    "new-york": [("Manhattan", 40.7200, -73.9930, 0, 0), ("Red Hook", 40.6760, -74.0100, 0, 0), ("Brooklyn", 40.6830, -73.9500, 0, 0), ("Long Island City", 40.7480, -73.9420, 0, 1), ("Hoboken", 40.7450, -74.0290, 0, 1), ("East River", 40.7040, -73.9960, 1, 1), ("Upper Bay", 40.6660, -74.0400, 1, 0)],
}


def pixel(pid, la, lo):
    _, _, z, (x0, y0), _ = PLACES[pid]; x = (lo + 180) / 360 * 2**z; y = (1 - math.asinh(math.tan(math.radians(la))) / math.pi) / 2 * 2**z; return round((x - x0) * 256), round((y - y0) * 256)


def encode(d):
    """The three numbers of every place, from NOAA's maps; and how often a place that is wet at one half foot is not at the next."""
    wet = np.stack([d[name(ft)] == 1 for ft in LEVELS]); low = np.stack([d[name(ft)] == 2 for ft in LEVELS]); back = [int((wet[k] & ~wet[k + 1]).sum()) for k in range(20)]
    first = np.where(wet.any(0), wet.argmax(0), 255).astype(np.uint8); under = np.where(low.any(0), low.argmax(0), 255).astype(np.uint8); under[under >= first] = 255; blue = sum((d[f"conf_{ft}ft"].astype(np.uint8) << i) for i, ft in enumerate(SURE)) | (d["walled"].astype(np.uint8) << 4 if "walled" in d else 0); return np.stack([first, under, blue], -1).astype(np.uint8), back


def save(a, f, **k):
    buf = io.BytesIO(); Image.fromarray(a, **k).save(buf, format="PNG", optimize=True); f.write_bytes(buf.getvalue()); return {"file": f.name, "bytes": len(buf.getvalue()), "sha256": hashlib.sha256(buf.getvalue()).hexdigest()}


def build():
    OUT.mkdir(parents=True, exist_ok=True); out = []
    for pid, (city, state, z, (x0, y0), gauge) in PLACES.items():
        d, j = np.load(RAW / f"{pid}.npz"), json.loads((RAW / f"{pid}.json").read_text()); px, back = encode(d); r, g = px[..., 0], px[..., 1]; land = r > 0; share = [round(float((land & (r <= k)).sum() / land.sum()), 4) for k in range(21)]; below = [round(float((land & (r > k) & (g <= k)).sum() / land.sum()), 4) for k in range(21)]
        ground = np.clip(58 + 60 * (d["road_local"] / 255.0) + 120 * (d["road_major"] / 255.0), 0, 235).astype(np.uint8); w, s, e, n = bounds(z, x0, y0); m = 20037508.342789244; lat = lambda y: math.degrees(math.atan(math.sinh(y / m * math.pi)))      # noqa: E731
        t = j["trend"]; when = lambda q: int(q[-4:]) + (int(q[:2]) - 0.5) / 12; mm = t["trend"] * 2.54 if t["trendUnits"].startswith("inches") else t["trend"]; days = {str(q["decade"]): [q["low"], q["high"]] for q in j["days"]["DecadalProjection"][0]["minor"]} if j["days"].get("DecadalProjection") else {}      # noqa: E731
        proj = {}
        for q in j["rise"]:
            if q["projectionYear"] in (2050, 2100, 2150):
                proj.setdefault(str(q["projectionYear"]), {})[q["scenario"]] = round(q["projectionRsl"])
        out.append({"id": pid, "name": city, "state": state, "at": [round(lat((s + n) / 2), 4), round((w + e) / 2 / m * 180, 4)], "bounds": {"north": round(lat(n), 5), "south": round(lat(s), 5), "west": round(w / m * 180, 5), "east": round(e / m * 180, 5)}, "zoom": z, "pixel_m": round((e - w) / 1024 * math.cos(math.radians(lat((s + n) / 2))), 1),
            "why": WHY[pid][0], "why_source": WHY[pid][1], "names": [[q[0], *pixel(pid, q[1], q[2]), q[3], q[4]] for q in NAMES[pid]], "covered": share, "low": below, "wet_then_dry_places": back,
            "gauge": {"id": gauge, "name": t["stationName"], "mm_a_year": round(mm, 2) if t["trendUnits"].startswith("inches") else round(mm, 2), "from": round(when(t["startDate"]), 2), "to": round(when(t["endDate"]), 2)}, "days": days, "expected_cm": proj,
            "flood": save(px, OUT / f"{pid}.png"), "ground": save(ground, OUT / f"{pid}-ground.png"), "tiles": j["tiles"], "sha256_of_all_tiles": j["sha256 of all tiles"], "fetched": j["fetched"]})
        print(pid, "covered at 0, 3, 6, 10 ft", share[0], share[6], share[12], share[20], "| low", below[0], below[6], below[20], "| wet, then dry", sum(back), "|", out[-1]["gauge"], proj.get("2100"), days.get("2050"), out[-1]["flood"]["bytes"] // 1000, out[-1]["ground"]["bytes"] // 1000, "kB")
    (OUT.parent / "places.json").write_text(json.dumps({"format": "pelagos-places", "version": 1, "steps_ft": 0.5, "top_ft": 10, "sure_ft": list(SURE), "datum": "Mean Higher High Water (MHHW), NOAA VDatum", "expected": "Sweet et al. (2022), NOAA NOS 01: height above the mean of 2005 (1991 to 2009), median of each scenario",
        "sources": ["NOAA Office for Coastal Management, Sea Level Rise Viewer (dc_slr)", "US Census Bureau, TIGERweb", "NOAA CO-OPS, sea level trends and high tide flooding"], "left_out": ["walls, levees, gates and pumps", "storm surge, waves and rain", "tsunamis", "shores that wash away", "what people build until then"], "places": out}, indent=1, ensure_ascii=False) + "\n", "utf-8", newline="\n")


def compare():
    """Norfolk at 1, 3 and 6 ft against the maps frozen for the first version of the room in October to December 2026."""
    px = np.asarray(Image.open(OUT / "norfolk.png").convert("RGB"))
    for ft in (1, 3, 6):
        a = np.asarray(Image.open(ROOT / "web" / "sea-level" / f"slr_{ft}ft.png").convert("RGBA")); was = (a[..., 3] > 0) & ~(a[..., :3] == LOW_GREEN).all(-1); print(ft, "ft: places that differ", int((was != (px[..., 0] <= 2 * ft)).sum()), "of", was.size)


def walls(pid):
    """The areas behind levees, as NOAA outlines them in Louisiana (OCM_LA_Levees_Polys): a field of its own in <id>.npz."""
    _, _, z, (x0, y0), _ = PLACES[pid]; w, s, e, n = bounds(z, x0, y0); q = json.loads(get(f"https://coast.noaa.gov/arcgis/rest/services/dc_slr/Data_Extent/MapServer/34/query?where=1%3D1&geometry={w},{s},{e},{n}&geometryType=esriGeometryEnvelope&inSR=3857&outSR=3857&spatialRel=esriSpatialRelIntersects&outFields=System&maxAllowableOffset=8&f=json"))
    y, x = np.mgrid[0:1024, 0:1024] + 0.5; hit = np.zeros((1024, 1024), bool); k = (e - w) / 1024
    for f in q["features"]:
        for ring in f["geometry"]["rings"]:
            p = np.array(ring); a, b = (p[:, 0] - w) / k, (n - p[:, 1]) / k; row = y[:, 0]; flip = np.zeros((1024, 1025), int)
            for x1, y1, x2, y2 in zip(a[:-1], b[:-1], a[1:], b[1:]):      # even-odd, row by row
                on = np.flatnonzero((row >= min(y1, y2)) & (row < max(y1, y2)))
                if len(on):
                    c = np.clip(np.ceil(x1 + (row[on] - y1) * (x2 - x1) / (y2 - y1) - 0.5), 0, 1024).astype(int); np.add.at(flip, (on, c), 1)
            hit ^= (np.cumsum(flip, 1)[:, :1024] % 2).astype(bool)
    f = RAW / f"{pid}.npz"; d = dict(np.load(f)); d["walled"] = hit; np.savez_compressed(f, **d); print(pid, [f["attributes"]["System"] for f in q["features"]], "behind walls", round(float(hit.mean()), 3), "of it wet at 10 ft", round(float((d["slr_10ft"][hit] == 1).mean()), 3))


if __name__ == "__main__":
    if sys.argv[1:2] == ["streets"]:
        for p in PLACES:
            restreet(p)
    elif sys.argv[1:2] == ["walls"]:
        walls("new-orleans")
    elif sys.argv[1:2] == ["fetch"]:
        for p in sys.argv[2:]:
            fetch(p)
    else:
        {"build": build, "compare": compare}[sys.argv[1]]()
