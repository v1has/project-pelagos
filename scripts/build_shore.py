"""Build web/data/shore/ (pelagos/shore.py) from Natural Earth 1:10m, public domain. About one minute.

    python -I scripts/build_shore.py          # needs data/shore/*.zip, see --fetch in the docs; pyshp, shapely, pillow

The same input gives the same bytes.
"""

from __future__ import annotations

import io
import json
import re
import sys
import zipfile
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
import shapefile
import shapely
from PIL import Image, ImageDraw
from shapely.geometry import box, shape

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from pelagos.shore import DIR, NLAT, NLON, STEP, coast_cells, pack  # noqa: E402

SRC, SUB, TILE = ROOT / "data" / "shore", 5, 10          # 5 x 5 samples per cell, tiles of 10 degrees
# countries whose first level is so fine that its names say little; their `region` is used
COARSER = {"France", "Italy", "Spain", "Slovenia", "Latvia", "Philippines"}
WHOLE = {"Malta", "Bermuda"}                             # too small for parts


def layer(name: str):
    z = zipfile.ZipFile(SRC / f"{name}.zip"); b = next(x for x in z.namelist() if x.endswith(".shp"))[:-4]
    return shapefile.Reader(shp=io.BytesIO(z.read(b + ".shp")), dbf=io.BytesIO(z.read(b + ".dbf")), shx=io.BytesIO(z.read(b + ".shx")), encoding="utf-8")


def polygons(name: str) -> list:
    out = []
    for s in layer(name).shapes():
        if s.shapeType:
            out += [p for p in shapely.get_parts(shapely.make_valid(shape(s.__geo_interface__))) if p.geom_type in ("Polygon", "MultiPolygon")]
    return [q for p in out for q in shapely.get_parts(p)]


def tile(at):
    """Samples on land in every cell of one tile."""
    la, lo = at; b = box(lo, la, lo + TILE, la + TILE); n = round(TILE / STEP) * SUB; k = n / TILE
    im = Image.new("1", (n, n)); d = ImageDraw.Draw(im)
    for i in TREE.query(b):
        for p in shapely.get_parts(shapely.intersection(LAND[i], b)):
            if p.geom_type == "Polygon" and not p.is_empty:
                # sample points sit at the middle of the fine cells
                q = lambda ring: [((x - lo) * k - 0.5, (y - la) * k - 0.5) for x, y in ring.coords]      # noqa: E731
                if not p.interiors:
                    d.polygon(q(p.exterior), fill=1)
                else:
                    one = Image.new("1", (n, n)); e = ImageDraw.Draw(one); e.polygon(q(p.exterior), fill=1)
                    for h in p.interiors:
                        e.polygon(q(h), fill=0)
                    im.paste(1, mask=one)
    return at, np.asarray(im, np.uint8).reshape(n // SUB, SUB, n // SUB, SUB).sum((1, 3))


def main() -> None:
    global LAND, TREE
    LAND = polygons("ne_10m_land") + polygons("ne_10m_minor_islands"); TREE = shapely.STRtree(LAND)
    count = np.zeros((NLAT, NLON), np.uint8); m = round(TILE / STEP)
    with ProcessPoolExecutor(4) as pool:
        for (la, lo), c in pool.map(tile, [(la, lo) for la in range(-90, 90, TILE) for lo in range(-180, 180, TILE)], chunksize=8):
            r, k = round((la + 90) / STEP), round((lo + 180) / STEP); count[r:r + m, k:k + m] = c
    land = count * 2 >= SUB * SUB; added = 0
    for p in LAND:                                         # islands that fill no cell
        if p.area < 0.02:
            x0, y0, x1, y1 = p.bounds
            r0, r1 = (int((y + 90) / STEP) for y in (y0, y1)); c0, c1 = (int((x + 180) / STEP) for x in (x0, x1))
            if not land[r0:r1 + 1, c0:c1 + 1].any():
                q = p.representative_point(); land[int((q.y + 90) / STEP), int((q.x + 180) / STEP) % NLON] = True; added += 1

    names, geoms, label = [""], [], []
    a = layer("ne_10m_admin_1_states_provinces")
    for s in a.iterShapeRecords():
        d = s.record; own = d["name"] or ""; big = re.sub(r"\s*\(Region.*\)", "", d["region"] or "")
        own = big if d["admin"] in COARSER and big else own
        text = d["admin"] if not own or own == d["admin"] or d["admin"] in WHOLE else f"{own}, {d['admin']}"
        if text not in names:
            names.append(text)
        geoms.append(shapely.make_valid(shape(s.shape.__geo_interface__))); label.append(names.index(text))
    coast = coast_cells(land); r, c = np.nonzero(coast); region = np.zeros(land.shape, np.uint16)
    pts = shapely.points(-180 + (c + 0.5) * STEP, -90 + (r + 0.5) * STEP)
    i, j = shapely.STRtree(geoms).query_nearest(pts, max_distance=0.5, all_matches=False)
    region[r[i], c[i]] = np.array(label)[j]
    used = np.unique(region); new = np.zeros(len(names), np.uint16); keep = [k for k in used if k]; new[keep] = np.arange(1, len(keep) + 1)
    region = new[region]; names = [""] + [names[k] for k in keep]

    near = coast.copy()                                    # towns within three cells of a coast
    for _ in range(3):
        near |= np.roll(near, 1, 1) | np.roll(near, -1, 1); near[1:] |= near[:-1].copy(); near[:-1] |= near[1:].copy()
    towns = []
    for d in layer("ne_10m_populated_places").iterRecords():
        la, lo = float(d["LATITUDE"]), float(d["LONGITUDE"])
        if near[int((la + 90) / STEP), int((lo + 180) / STEP) % NLON]:
            towns.append([d["NAME"], round(la, 2), round(lo, 2), int(d["POP_MAX"])])
    towns.sort(key=lambda t: (-t[3], t[0]))
    z, head = pack(land, region, names, towns, {"title": "Natural Earth 1:10m: land, minor islands, states and provinces, populated places", "terms": "public domain", "url": "https://www.naturalearthdata.com/"})
    DIR.mkdir(parents=True, exist_ok=True); (DIR / "shore.bin.gz").write_bytes(z)
    (DIR / "shore.json").write_text(json.dumps(head, ensure_ascii=False, separators=(",", ":")) + "\n")
    print(f"{land.sum()} land cells, {head['coast']} coast cells ({(region[coast] == 0).sum()} without a name), {added} small islands, {len(names) - 1} regions, {len(towns)} towns, {len(z)} bytes")


if __name__ == "__main__":
    main()
