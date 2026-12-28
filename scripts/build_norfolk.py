"""Freeze NOAA Office for Coastal Management (OCM) Sea Level Rise Viewer cartography for Norfolk, VA.

Uses pre-rendered Web Mercator MapServer tiles (z=12) instead of MapServer/export because the export
endpoint returns a solid green image on slr_3ft at regional bboxes. Stitches exact aligned 4x4 tile
grids (1024x1024 px) for:
  - Basemap & labels: Esri World Dark Gray Base + Reference
  - Connected inundation + unconnected low-lying areas: slr_1ft, slr_3ft, slr_6ft (MHHW datum)
  - Mapping confidence (elevation uncertainty): conf_1ft, conf_3ft, conf_6ft

Also fetches official NOAA CO-OPS station 8638610 (Sewells Point, VA) relative sea-level trend and
decadal minor high-tide flooding projections (from Sweet et al. 2022, NOAA Tech. Report NOS 01).
Every downloaded raster is validated against degenerate/solid-color responses and SHA-256 pinned
in web/sea-level/sources.json.

Run: .venv/Scripts/python.exe -X utf8 scripts/build_norfolk.py
"""
from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
import gzip
import hashlib
import io
import json
import math
from pathlib import Path
from urllib.request import Request, urlopen

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "web" / "sea-level"

NOAA_BASE = "https://coast.noaa.gov/arcgis/rest/services/dc_slr"
ESRI_BASE = "https://services.arcgisonline.com/ArcGIS/rest/services/Canvas"
COOPS_TREND_URL = "https://api.tidesandcurrents.noaa.gov/dpapi/prod/webapi/product/sealvltrends.json?station=8638610"
COOPS_HTF_URL = "https://api.tidesandcurrents.noaa.gov/dpapi/prod/webapi/htf/htf_projection_decadal.json?station=8638610"

# Exact z=12 tile rectangle covering Norfolk, Sewells Point (NOAA 8638610), Portsmouth, and Elizabeth River.
Z = 12
X_RANGE = range(1178, 1182)   # 4 tiles east-west (1024 px)
Y_RANGE = range(1594, 1598)   # 4 tiles north-south (1024 px)
TILE_PX = 256
SIZE = (len(X_RANGE) * TILE_PX, len(Y_RANGE) * TILE_PX)


def tile_to_latlon(x: int, y: int, z: int) -> tuple[float, float]:
    n = 2 ** z
    lon = x / n * 360.0 - 180.0
    lat = math.degrees(math.atan(math.sinh(math.pi * (1.0 - 2.0 * y / n))))
    return lat, lon


def fetch(url: str) -> bytes:
    req = Request(url, headers={"User-Agent": "PelagosShowcaseBuild/1.0"})
    for attempt in range(3):
        try:
            with urlopen(req, timeout=45) as resp:
                data = resp.read()
            break
        except OSError:
            if attempt == 2:
                raise
    return gzip.decompress(data) if data.startswith(b"\x1f\x8b") else data


def stitch(url_template: str, out_name: str, kind: str) -> dict:
    canvas = Image.new("RGBA", SIZE, (0, 0, 0, 0))
    coords = [(x, y) for y in Y_RANGE for x in X_RANGE]

    def grab(xy):
        x, y = xy
        raw = fetch(url_template.format(z=Z, y=y, x=x))
        with Image.open(io.BytesIO(raw)) as tile:
            return xy, tile.convert("RGBA").copy()

    with ThreadPoolExecutor(6) as pool:
        for (x, y), tile in pool.map(grab, coords):
            ox = (x - X_RANGE.start) * TILE_PX
            oy = (y - Y_RANGE.start) * TILE_PX
            canvas.paste(tile, (ox, oy))

    arr = np.asarray(canvas)
    nz_frac = float((arr[..., 3] > 0).mean())
    unique_rgba = int(len(np.unique(arr.reshape(-1, 4), axis=0)))
    if kind == "slr":
        assert unique_rgba > 50, f"{out_name}: degenerate tile colors ({unique_rgba})"
        assert 0.01 < nz_frac < 0.90, f"{out_name}: unexpected coverage {nz_frac:.3f}"
    elif kind == "conf":
        assert unique_rgba >= 2, f"{out_name}: degenerate confidence colors ({unique_rgba})"
        assert 0.01 < nz_frac < 0.90, f"{out_name}: unexpected confidence coverage {nz_frac:.3f}"
    else:
        assert unique_rgba > 10, f"{out_name}: degenerate basemap ({unique_rgba})"

    buf = io.BytesIO()
    canvas.save(buf, format="PNG", optimize=True)
    png = buf.getvalue()
    (OUT / out_name).write_bytes(png)
    return {
        "file": out_name,
        "url_template": url_template,
        "kind": kind,
        "size": list(SIZE),
        "bytes": len(png),
        "sha256": hashlib.sha256(png).hexdigest(),
        "nonzero_alpha_fraction": round(nz_frac, 4),
        "unique_rgba": unique_rgba,
    }


def fetch_sewells_point() -> dict:
    trends_raw = json.loads(fetch(COOPS_TREND_URL))
    station = next(x for x in trends_raw["SeaLvlTrends"] if x["stationId"] == "8638610")
    htf_raw = json.loads(fetch(COOPS_HTF_URL))
    minor_rows = htf_raw["DecadalProjection"][0]["minor"]
    decades = [
        {
            "decade": int(r["decade"]),
            "low": r.get("low"),
            "int_low": r.get("intLow"),
            "intermediate": r.get("intermediate"),
            "int_high": r.get("intHigh"),
            "high": r.get("high"),
        }
        for r in minor_rows
        if int(r["decade"]) in (2020, 2030, 2050, 2080, 2100)
    ]
    trend_in_dec = station.get("trend")
    trend_err_in_dec = station.get("trendError")
    return {
        "station_id": "8638610",
        "station_name": htf_raw.get("stnName", "Sewells Point, VA"),
        "lat": float(htf_raw["lat"]),
        "lon": float(htf_raw["lon"]),
        "trend_url": COOPS_TREND_URL,
        "htf_url": COOPS_HTF_URL,
        "historical_trend_in_decade": trend_in_dec,
        "historical_trend_err_in_decade": trend_err_in_dec,
        "historical_trend_mm_yr": round(trend_in_dec * 2.54, 2) if trend_in_dec is not None else None,
        "historical_trend_err_mm_yr": round(trend_err_in_dec * 2.54, 2) if trend_err_in_dec is not None else None,
        "start_date": station.get("startDate"),
        "end_date": station.get("endDate"),
        "minor_htf_days_per_year_by_decade": decades,
        "reference_report": "Sweet et al. (2022), Global and Regional Sea Level Rise Scenarios for the United States, NOAA Technical Report NOS 01",
    }


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    # Remove any legacy broken /export images
    for old in OUT.glob("*.png"):
        old.unlink()

    records = []
    records.append(stitch(f"{ESRI_BASE}/World_Dark_Gray_Base/MapServer/tile/{{z}}/{{y}}/{{x}}", "basemap_dark.png", "basemap"))
    records.append(stitch(f"{ESRI_BASE}/World_Dark_Gray_Reference/MapServer/tile/{{z}}/{{y}}/{{x}}", "basemap_labels.png", "labels"))

    for ft in (1, 3, 6):
        records.append(stitch(f"{NOAA_BASE}/slr_{ft}ft/MapServer/tile/{{z}}/{{y}}/{{x}}", f"slr_{ft}ft.png", "slr"))
        records.append(stitch(f"{NOAA_BASE}/conf_{ft}ft/MapServer/tile/{{z}}/{{y}}/{{x}}", f"conf_{ft}ft.png", "conf"))

    # Enforce physical monotonicity across rising water levels.
    slr_cov = [r["nonzero_alpha_fraction"] for r in records if r["kind"] == "slr"]
    assert slr_cov[0] < slr_cov[1] < slr_cov[2], f"SLR coverage not monotonic: {slr_cov}"
    conf_cov = [r["nonzero_alpha_fraction"] for r in records if r["kind"] == "conf"]
    assert conf_cov[0] <= conf_cov[1] <= conf_cov[2], f"Confidence coverage not monotonic: {conf_cov}"

    north, west = tile_to_latlon(X_RANGE.start, Y_RANGE.start, Z)
    south, east = tile_to_latlon(X_RANGE.stop, Y_RANGE.stop, Z)
    sewells = fetch_sewells_point()

    manifest = {
        "region": "Norfolk & Hampton Roads, Virginia (Sewells Point)",
        "source": "NOAA Office for Coastal Management — Sea Level Rise Viewer (dc_slr tiled MapServers)",
        "datum": "Local Mean Higher High Water (MHHW, NOAA VDatum)",
        "noaa_terms": "US federal government cartography (public domain)",
        "basemap_attribution": "Tiles © Esri — Esri, DeLorme, NAVTEQ (World Dark Gray Base & Reference)",
        "projection": "EPSG:3857 (Web Mercator)",
        "tile_grid": {"z": Z, "x": [X_RANGE.start, X_RANGE.stop - 1], "y": [Y_RANGE.start, Y_RANGE.stop - 1], "size_px": list(SIZE)},
        "bounds_latlon": {"north": round(north, 5), "south": round(south, 5), "west": round(west, 5), "east": round(east, 5)},
        "sewells_point": sewells,
        "omitted_factors": [
            "Coastal defences (levees, seawalls, bulkheads, tide gates, pumps)",
            "Storm surge, waves, king tides, and rainfall compounding",
            "Tsunami flooding",
            "Shoreline erosion, sediment transport, and marsh accretion",
            "Future land-use or infrastructure changes",
        ],
        "maps": records,
    }
    (OUT / "sources.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8", newline="\n")
    print(json.dumps({
        "bounds": manifest["bounds_latlon"],
        "slr_coverage": slr_cov,
        "conf_coverage": conf_cov,
        "total_bytes": sum(r["bytes"] for r in records),
    }, indent=2))


if __name__ == "__main__":
    main()
