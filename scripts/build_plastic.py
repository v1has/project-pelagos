"""web/data/shores/plastic.json: where plastic goes, as far as models and nets can say.

    python scripts/build_plastic.py [--research ../plastic-research]

Nothing is computed here but a drawing: how many specks stand for a model's map. The rest is copied out of the results of branch
research/marine-plastic-pollution (commit bcbff83), docs/research/marine-plastic/artifacts, and rounded.

things:  five things let go at one place off Cornwall on 1 January 2022: the middle of each patch every six hours, for ten days.
monsoon: small pieces near the surface (current, waves and 1 % of the wind) let go at six places around India, first ten days of January and July.
mouths:  the 1 500 river mouths that a model has most plastic coming out of (Meijer et al. 2021). Kept as a share, not as tonnes: docs/experiments/journey-plan.md, P3.
models:  three published maps of floating pieces (van Sebille, Maximenko, Lebreton; in van Sebille et al. 2015) as SPECKS specks each, as thick as the square
         root of the pieces per km2: drawn by the pieces themselves, half of all specks would lie in the Mediterranean and the rest of the sea would look clean. The specks of the three are paired so that they have the shortest ways between them: a drawing, no motion of anything.
         value: log10 of pieces per km2 in every square of 2 degrees, for whoever presses one.
nets:    the squares of 2 degrees with a net in NOAA NCEI's collection: how many, and the median (pieces per m3).
deep:    what the wind mixes down (Kukulka 2012) and what living things sink (Kooi 2017).
futures: the amount afloat and on coasts, 2020 to 2050, 5th, 50th and 95th of 100 runs, thousand tonnes.
"""
from __future__ import annotations

import argparse
import base64
import hashlib
import json
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
SPECKS, MODELS = 2400, ("vansebille", "maximenko", "lebreton")
THINGS = (("deep", "subsurface_15m"), ("water", "passive_dye_0m"), ("oil", "oil_calibrated_1pct"), ("bottle", "buoyant_macro_3pct"), ("foam", "high_windage_foam_5pct"))
PLACES = (("indus_delta", "Indus"), ("mumbai_ulhas", "Mumbai"), ("kochi_sw_india", "Kochi"), ("sri_lanka_south", "Sri Lanka"), ("godavari_krishna", "Godavari"), ("ganga_brahmaputra", "Ganges"))
FUTURES = (("bau", "bau"), ("sea", "ocean_cleanup_only"), ("mouths", "rivers_top1000_50pct"), ("source", "system_change_lau2020"))


def way(t):
    return [[round(a, 3), round(b, 3)] for a, b in zip(t["lat"], t["lon"])]


def specks(maps, lat, lon, high, rng):
    """SPECKS places for each map, on water, as thick as the root of the pieces in a square; those of the second and third next to those of the first."""
    from scipy.optimize import linear_sum_assignment
    area, out, xyz = np.cos(np.radians(lat))[:, None], [], lambda p: np.stack([np.cos(np.radians(p[:, 0])) * np.cos(np.radians(p[:, 1])), np.cos(np.radians(p[:, 0])) * np.sin(np.radians(p[:, 1])), np.sin(np.radians(p[:, 0]))], 1)
    for m in maps:
        w = (np.sqrt(np.nan_to_num(m)) * area).ravel(); w = np.cumsum(w / w.sum()); at = np.searchsorted(w, (np.arange(SPECKS) + rng.random()) / SPECKS); p = np.zeros((SPECKS, 2))
        for i, k in enumerate(at):
            la, lo = lat[k // len(lon)], lon[k % len(lon)]
            for _ in range(60):      # inside its square, but not on land
                q = (la + rng.uniform(-1, 1), lo + rng.uniform(-1, 1))
                if high(*q) < 0:
                    break
            p[i] = q
        out.append(p)
    for i in (1, 2):
        d = -xyz(out[i - 1]) @ xyz(out[i]).T; _, c = linear_sum_assignment(np.arccos(np.clip(-d, -1, 1)) ** 2); out[i] = out[i][c]
    order = rng.permutation(SPECKS)      # so that any first part of them is a fair part
    return [np.round(p[order], 1) for p in out]


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--research", type=Path, default=ROOT.parent / "plastic-research"); R = ap.parse_args().research; sums = {}

    def file(p):
        p = R / p; sums[p.relative_to(R).as_posix()] = hashlib.sha256(p.read_bytes()).hexdigest(); return p
    A = "docs/research/marine-plastic/artifacts/"; read = lambda n: json.loads(file(A + n).read_text(encoding="utf-8"))      # noqa: E731
    t, v, f, r = (read(n) for n in ("trajectories_showcase.json", "vertical_biofouling.json", "intervention_scenarios.json", "river_emissions_curated.json"))
    c = t["process_contrast_jan2022"]["regions"]["cornwall_natl"]; io = t["indian_ocean_monsoon_2022"]["sites"]
    things = {k: {"way": way(c["archetypes"][n]["centroid_track_6h"]), "km": c["archetypes"][n]["disp_240h_km"], "three": c["archetypes"][n]["ashore_72h_pct"], "ashore": c["archetypes"][n]["ashore_240h_pct"]} for k, n in THINGS}
    one = lambda x: {"way": way(x["centroid_track_6h"]), "km": x["disp_km"], "to": x["bearing_deg"], "ashore": x["ashore_pct"]}      # noqa: E731
    monsoon = [{"name": name, "at": [io[k]["release"]["lat"], io[k]["release"]["lon"]], "turn": io[k]["monsoon_reversal_angle_deg"]["cur_stokes_1pctW"], "jan": one(io[k]["seasons"]["ne_monsoon_jan2022"]["cur_stokes_1pctW"]), "jul": one(io[k]["seasons"]["sw_monsoon_jul2022"]["cur_stokes_1pctW"])} for k, name in PLACES]
    big = r["outfalls_lat_lon_tyr"][0][2]; mouths = [[round(a, 2), round(b, 2), round(float(np.sqrt(w / big)), 3)] for a, b, w in r["outfalls_lat_lon_tyr"]]
    m = np.load(file("data/plastic_research/van_sebille_2015/models_2deg.npz")); n = np.load(file("data/plastic_research/ncei/ncei_grid_2deg.npz")); lat, lon = m["lat_c"], m["lon_c"]
    from pelagos.layers import read_layer
    d, _, g, _ = read_layer(ROOT / "web/data/layers", "ground", 1); high = lambda la, lo: np.nan_to_num(d[min(g.nlat - 1, max(0, round((la - g.lat0) / g.dlat))), round((lo - g.lon0) / g.dlon) % g.nlon], nan=1.0)      # noqa: E731
    P = specks([m[k] for k in MODELS], lat, lon, high, np.random.default_rng(20150))
    value = base64.b64encode(np.stack([np.where(np.nan_to_num(m[k]) > 1, np.round(20 * np.log10(np.maximum(np.nan_to_num(m[k]), 1))), 0).clip(0, 255) for k in MODELS]).astype(np.uint8).tobytes()).decode()      # 0: it says nothing or less than one
    count, med = n["count"], n["median_pieces_m3"]; at = np.argwhere(count > 0); nets = [[int(lat[i]), int(lon[j]), int(count[i, j]), round(float(med[i, j]), 4)] for i, j in at]
    ocean, a = n["ocean_mask"], np.cos(np.radians(lat))[:, None]; blank = float((a * (ocean & (count == 0))).sum() / (a * ocean).sum())
    k = v["kukulka_2012"]; tracks = {x["size_id"]: x for x in v["kooi_2017"]["compact_trajectories_ldpe"] if x["regime"] == "oligotrophic_gyre"}
    deep = {"winds": k["wind_speeds_ms"], "mix": k["eddy_diff_A0_m2s"], "net": k["z_net_m"], "column": k["z_col_m"], "rise": {s: k["surface_capture"][n]["w_b_ms"] for s, n in (("half", "small_fragment"), ("two", "medium_pellet"), ("ten", "coarse_foam"))},
            "caught": {s: k["surface_capture"][n]["surface_fraction_0_15cm_vs_5m"] for s, n in (("half", "small_fragment"), ("two", "medium_pellet"), ("ten", "coarse_foam"))},
            "days": tracks["1mm"]["t_days"], "sink": {s: [round(z, 1) for z in tracks[i]["depth_m"]] for s, i in (("one", "1mm"), ("ten", "10mm"))}, "onset": round(tracks["1mm"]["sink_onset_day"], 1)}
    futures = {s: {q: [round(x) for x in f["scenarios"][i]["total_buoyant_kt"][q]] for q in ("p05", "p50", "p95")} for s, i in FUTURES}
    out = {"format": "pelagos-plastic", "version": 1, "branch": "research/marine-plastic-pollution bcbff83", "sha256": sums, "things": {"at": [c["release"]["lat"], c["release"]["lon"]], "from": "2022-01-01T06:00Z", "every": 6, "ways": things},
           "monsoon": monsoon, "mouths": {"of": r["n_total_outfalls"], "share": r["top_1500_share_pct"], "at": mouths}, "models": {"names": list(MODELS), "specks": [[x.tolist() for x in p] for p in P], "grid": [int(lat[0]), 2, len(lat), int(lon[0]), 2, len(lon)], "value": value},
           "nets": {"blank": round(blank, 4), "at": nets}, "deep": deep, "futures": {"from": f["years"][0], "runs": futures}}
    p = ROOT / "web/data/shores/plastic.json"; p.write_text(json.dumps(out, separators=(",", ":"), ensure_ascii=False) + "\n", encoding="utf-8")
    print(p.stat().st_size, "bytes;", len(nets), "squares with a net;", f"{100 * blank:.1f} % blank"); print({s: x["ashore"] for s, x in things.items()}, [(x["name"], x["turn"], x["jan"]["ashore"], x["jul"]["ashore"]) for x in monsoon]); print({s: x["p50"][-1] for s, x in futures.items()})


if __name__ == "__main__":
    import sys
    sys.path.insert(0, str(ROOT)); main()
