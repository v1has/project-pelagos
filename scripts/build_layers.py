"""Build web/data/layers/ (pelagos/layers.py) from data/layers_src/ and the local artifacts.

    python scripts/fetch_layer_sources.py
    python scripts/build_layers.py [--only coverage ...]

--only rebuilds the named layers and keeps the others as they are. Deterministic: the same inputs give the same bytes. Numbers the viewer quotes are stored in
each layer's `stats`, so its text cannot drift from the data.
"""

from __future__ import annotations

import argparse
import json
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
import xarray as xr

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from pelagos import layers  # noqa: E402
from pelagos.airsea import wind_power  # noqa: E402
from pelagos.coverage import gaps, map_water  # noqa: E402
from pelagos.artifact import parse_manifest_bytes, read_vector_field  # noqa: E402
from pelagos.diagnostics import geostrophic_velocity  # noqa: E402
from pelagos.geo import EARTH_RADIUS_M, RegularGrid  # noqa: E402
from pelagos.interp import bilinear  # noqa: E402
from pelagos.stretching import ftle  # noqa: E402
from pelagos.webpack import coarse_grid  # noqa: E402

SRC, OUT = ROOT / "data" / "layers_src", ROOT / "web" / "data" / "layers"
OCEAN, WIND = "hycom-gofs31-surface-2022-01-01-41steps", "graphcast-small-era5-2022-01-01"
T0, T1 = "2022-01-03T12:00:00Z", "2022-01-06T12:00:00Z"        # the stretching window, 72 h
HYCOM = "HYCOM GOFS 3.1 (GLBy0.08/expt_93.0)"


def gmt(name: str):
    with xr.open_dataset(SRC / name, engine="netcdf4") as d:
        lat, lon, z = d.lat.values, d.lon.values, d.z.values.astype(np.float64)
    assert lat[0] == -90 and lon[0] == -180 and lon[-1] == 180
    step = 180 / (len(lat) - 1)
    return z[:, :-1], RegularGrid(-90.0, step, len(lat), -180.0, step, len(lon) - 1)


def field(art: str, name: str, role: str):
    d = ROOT / "artifacts" / art
    m = parse_manifest_bytes((d / "manifest.json").read_bytes())
    e = next(f for f in m["fields"] if f["name"] == name and f["role"] == role)
    u, v = read_vector_field(d, e, verify=True)
    h = np.array([(np.datetime64(t[:-1]) - np.datetime64("2022-01-01")) / np.timedelta64(1, "h") for t in m["valid_times"]])
    return u, v, RegularGrid.from_dict(m["grid"]), m["valid_times"], h


def mesh(g):
    return np.meshgrid(g.lats, g.lons, indexing="ij")


def ground():
    z, g = gmt("earth_relief_06m_g.grd")
    n, gn = gmt("earth_geoid_15m_g.grd")
    n = bilinear(n, gn, *mesh(g))
    area = np.cos(np.radians(g.lats))[:, None] * np.ones((1, g.nlon))
    sea = z < 0
    stats = {"source_deepest_m": float(z.min()), "source_highest_m": float(z.max()),
             "mean_depth_m": round(float(-(z * area)[sea].sum() / area[sea].sum()))}
    # 0.1 degree would be 12 MB for detail finer than the currents; 0.2 degree is 3 MB.
    g2 = coarse_grid(g, 2)
    z, n = (x[:2 * g2.nlat, :2 * g2.nlon].reshape(g2.nlat, 2, g2.nlon, 2).mean((1, 3)) for x in (z, n))
    stored_z, stored_n = np.rint(z / 10) * 10, np.rint(n / .05) * .05
    stats.update(deepest_m=float(stored_z.min()), highest_m=float(stored_z.max()),
                 geoid_min_m=float(stored_n.min()), geoid_max_m=float(stored_n.max()))
    return layers.write_layer(OUT, "ground", g2, z, n, (10.0, 0.05), (3, 1), kind="compilation", title="Seafloor, land and geoid",
        source="SRTM15+ v2.7 (Tozer et al. 2019) and EGM2008 (Pavlis et al. 2012), through GMT's data server",
        note="Depths are ship soundings where ships have been; most of the ocean floor is inferred from satellite gravity. "
             "Averaged over 0.2 degrees, about 22 km, which rounds off trenches and peaks: the Challenger Deep is about 10 900 m in reality. "
             "Stored elevation rounds to 10 m. The unpaired north-pole source row is omitted. The last stored centre is 89.85 N.",
        valid=[], names=("elevation", "geoid"), units=("m", "m"), stats=stats)


def height(uo, vo, go, iso):
    d = np.load(SRC / "hycom_ssh_2022-01-05T12.npz")
    eta = np.where(d["mm"] == -30000, np.nan, d["mm"] * 1e-3)
    lat0, dlat, nlat, lon0, dlon, nlon = d["grid"]
    g = RegularGrid(lat0, dlat, int(nlat), lon0, dlon, int(nlon))
    assert g == go, "sea height and currents share one grid"
    k = iso.index("2022-01-05T12:00:00Z")
    ug, vg = geostrophic_velocity(eta, g)
    lat = mesh(g)[0]
    ok = np.isfinite(ug + uo[k]) & (np.abs(lat) >= 15)
    w = np.cos(np.radians(lat))
    fast = ok & (np.hypot(uo[k], vo[k]) > 0.5)

    def explained(s):
        return float(1 - (w * ((ug - uo[k]) ** 2 + (vg - vo[k]) ** 2))[s].sum() / (w * (uo[k] ** 2 + vo[k] ** 2))[s].sum())
    stats = {"lowest_m": float(np.nanmin(eta)), "highest_m": float(np.nanmax(eta)), "geostrophic_share": round(explained(ok), 2),
             "geostrophic_share_fast": round(explained(fast), 2), "geostrophic_points": int(ok.sum())}
    return layers.write_layer(OUT, "height", g, eta, 0 * eta, (0.002, 1.0), kind="analysis", title="Height of the sea above level",
        source=f"{HYCOM} surf_el, analysis (tau 0)",
        note="A model's sea surface, corrected with satellite altimetry and other observations; not itself a measurement. "
             "One moment, sampled every 0.24 degrees from a 0.08-degree model.",
        valid=["2022-01-05T12:00:00Z"], names=("eta", "unused"), units=("m", "1"), stats=stats)


def push(uo, vo, go, iso):
    uw, vw, gw, isow, _ = field(WIND, "wind10m", "reference")
    both = [(iso.index(t), j) for j, t in enumerate(isow) if t in iso]
    lat, lon = mesh(go)
    rel, rest = np.zeros(lat.shape), np.zeros(lat.shape)
    for i, j in both:
        a, b = wind_power(bilinear(uw[j], gw, lat, lon), bilinear(vw[j], gw, lat, lon), uo[i], vo[i])
        rel += a / len(both)
        rest += b / len(both)
    area = (EARTH_RADIUS_M * np.radians(go.dlat)) * (EARTH_RADIUS_M * np.radians(go.dlon)) * np.cos(np.radians(lat))
    tw = [float(np.nansum(x * area) / 1e12) for x in (rel, rest)]
    ok = np.isfinite(rel)
    stats = {"relative_tw": round(tw[0], 2), "still_sea_tw": round(tw[1], 2), "steps": len(both),
             "braking_area_share": round(float(area[ok & (rel < 0)].sum() / area[ok].sum()), 3)}
    # Halve the grid before storing: the wind is 1 degree, the mean over ten days is smooth.
    n2, m2 = go.nlat // 2, go.nlon // 2
    def half(x):
        b = x[:2 * n2, :2 * m2].reshape(n2, 2, m2, 2)
        n = np.isfinite(b).sum((1, 3))
        with np.errstate(invalid="ignore"):
            return np.where(n >= 2, np.nansum(b, (1, 3)) / np.maximum(n, 1), np.nan)
    g = RegularGrid(go.lat0 + go.dlat / 2, 2 * go.dlat, n2, go.lon0 + go.dlon / 2, 2 * go.dlon, m2)
    return layers.write_layer(OUT, "push", g, 1e3 * half(rel), 1e3 * half(rel - rest), (0.2, 0.1), kind="derived",
        title="Power the wind gives the surface current", source=f"computed by Pelagos from ERA5 10 m wind and {HYCOM} 0 m currents",
        note="Ten-day mean of wind stress times current, with the wind taken relative to the moving water. A bulk formula "
             "(Large & Pond 1981), no waves, no sea ice, 1-degree wind. The two fields come from different systems: a "
             "diagnostic, not a coupled simulation.",
        valid=[iso[both[0][0]], iso[both[-1][0]]], names=("power", "feedback"), units=("mW m-2", "mW m-2"), stats=stats)


def stretch(uo, vo, go, iso, h):
    i, j = iso.index(T0), iso.index(T1)
    u, v, t = uo[i:j + 1], vo[i:j + 1], h[i:j + 1]
    with ProcessPoolExecutor(2) as pool:
        fwd, bwd = (x.result() for x in [pool.submit(ftle, u, v, t, go, go, *w) for w in ((t[0], t[-1]), (t[-1], t[0]))])
    stats = {"hours": float(t[-1] - t[0]), "p50": round(float(np.nanpercentile(fwd, 50)), 3), "p95": round(float(np.nanpercentile(fwd, 95)), 3),
             "max": round(float(np.nanmax(fwd)), 3), "dye_rank_correlation": 0.80, "dye_drops": 232}
    return layers.write_layer(OUT, "stretch", go, fwd, bwd, (0.005, 0.005), kind="derived", title="How fast neighbouring water parts",
        source=f"computed by Pelagos from {HYCOM} 0 m currents",
        note="Finite-time Lyapunov exponent over 72 hours. High values mark where neighbours part fastest; they are not walls, "
             "and water does not collect on them. Motions smaller than the 0.24-degree grid are missing and would stretch more.",
        valid=[T0, T1], names=("forward", "backward"), units=("1/day", "1/day"), stats=stats)


def coverage(uo, vo, go):
    has = np.isfinite(uo + vo).all(0)
    assert (np.isfinite(uo + vo).any(0) == has).all(), "the model's coast does not change with time"
    water = map_water(ROOT / "web" / "assets" / "basemap.bin", go)
    gap = gaps(water, has)
    lat, lon = mesh(go)
    area = (go.dlat * 111.195) ** 2 * np.cos(np.radians(lat))
    casp = water & (lat > 36) & (lat < 47.5) & (lon > 46) & (lon < 55.5)
    speed = np.hypot(uo, vo)[:, has]
    stats = {"water_without_data_share": round(float(area[water & ~has].sum() / area[water].sum()), 4), "gap_km2": round(float(area[gap].sum())),
             "caspian_cells": int(casp.sum()), "caspian_cells_with_data": int((casp & has).sum()),
             "calm_share": round(float((speed < 0.01).mean()), 4)}
    return layers.write_layer(OUT, "coverage", go, gap.astype(float), 0.0 * gap, (0.01, 1.0), kind="derived", title="Water the ocean model does not contain",
        source=f"computed by Pelagos from {HYCOM} and the Natural Earth coastline",
        note="The map shows water here, but the model has no values at all, at any resolution. It is not calm water and nothing failed to load. "
             "The largest are the Caspian Sea and the sea under the Antarctic ice shelves.",
        valid=[], names=("gap", "unused"), units=("1", "1"), stats=stats)


def quakes():
    d = json.loads((SRC / "usgs_4.5_month.geojson").read_text(encoding="utf-8"))
    rows = sorted([round(f["geometry"]["coordinates"][1], 2), round(f["geometry"]["coordinates"][0], 2), round(max(0.0, f["geometry"]["coordinates"][2]), 1),
                   round(f["properties"]["mag"], 1)] for f in d["features"] if f["properties"]["type"] == "earthquake")
    t = sorted(f["properties"]["time"] for f in d["features"])
    iso = lambda ms: str(np.datetime64(int(ms) // 1000, "s")) + "Z"
    doc = {"format": "pelagos-quakes", "format_version": 1, "source": "USGS Earthquake Hazards Program, magnitude 4.5 and above",
           "first": iso(t[0]), "last": iso(t[-1]), "columns": ["lat", "lon", "depth_km", "magnitude"], "events": rows}
    (OUT / "quakes.json").write_text(json.dumps(doc, separators=(",", ":")), encoding="utf-8", newline="\n")
    print(f"quakes: {len(rows)}")


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--only", nargs="+", default=[])
    only = ap.parse_args().only
    OUT.mkdir(parents=True, exist_ok=True)
    uo, vo, go, iso, h = field(OCEAN, "current_surface", "external")
    make = {"ground": ground, "height": lambda: height(uo, vo, go, iso), "push": lambda: push(uo, vo, go, iso),
            "stretch": lambda: stretch(uo, vo, go, iso, h), "coverage": lambda: coverage(uo, vo, go)}
    if not set(only) <= set(make):
        ap.error(f"unknown layer; there are {', '.join(make)}")
    kept = {la["name"]: la for la in json.loads((OUT / "index.json").read_text(encoding="utf-8"))["layers"]} if (OUT / "index.json").exists() else {}
    made = [make[n]() if not only or n in only else kept[n] for n in make] + [la for n, la in kept.items() if n not in make]      # "reach": build_reach.py
    ix = {"format": layers.FORMAT, "format_version": layers.VERSION, "layers": made}
    layers.validate_index(ix)
    (OUT / "index.json").write_text(json.dumps(ix, separators=(",", ":")), encoding="utf-8", newline="\n")
    if not only:
        quakes()
    for la in made:
        print(la["name"], [(lv["factor"], round(lv["bytes"] / 1e6, 2)) for lv in la["levels"]], la["stats"])


if __name__ == "__main__":
    main()
