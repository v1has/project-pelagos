"""web/data/shores/fate.json: what two established oil models say becomes of oil in three days, and what became of real oil that was watched.

    python scripts/build_fate.py [--research ../oil-research]

Nothing is computed here. Both halves are copied out of the runs of branch research/oil-transport-investigation (commit 2e8fc40): PyGNOME
1.1.23 and OpenOil 1.14.13, run on Colab with the same oils, winds and currents (docs/research/oil-transport/09-colab-real-model-results.md).

ageing: 1 000 m3 of four generic oils in water of 25 degrees, winds of 0, 4, 8 and 12 m/s, after 24, 48 and 72 hours. Stronger winds are left
        out: above 12 m/s PyGNOME's own account loses up to 41 of 100 parts.
norse:  the slicks of NORSE2015 as UAVSAR saw them (doi:10.18710/OXBB8M), and the way both models gave one of them. Taken from the tracks as
        they came out of the runs, not from the bundled event: that one rounds the outlines to 0.01 degree (1.1 km; the slicks are 1 km long)
        and has lost the times of OpenOil's track.
"""
from __future__ import annotations

import argparse
import hashlib
import io
import json
import math
import re
import sys
import zipfile
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]; sys.path.insert(0, str(ROOT))
OILS = [("light", "GENERIC LIGHT CRUDE"), ("medium", "GENERIC MEDIUM CRUDE"), ("heavy", "GENERIC HEAVY CRUDE"), ("bunker", "GENERIC BUNKER C")]
WINDS, HOURS, SST, M3, PARTS = (0, 4, 8, 12), (24, 48, 72), 25.0, 1000.0, ("afloat", "evaporated", "dispersed", "water_fraction")
MODELS = {"gnome": ("gn", "pygnome", "gn_norse2015_tracks.json", "PO_gn_raw_w2", "gn_raw_w2"), "openoil": ("od", "openoil", "od_norse2015_tracks.json", "PO_od_raw_w2_mix", "od_raw_w2_mix")}
RELEASE = {"PO": (60 + 1.653 / 60, 2 + 23.022 / 60, 4 + 48 / 60, 0.2), "E40": (60 + 2.141 / 60, 2 + 23.226 / 60, 4 + 55 / 60, 0.5), "E60": (60 + 2.602 / 60, 2 + 23.348 / 60, 5.25, 0.5), "E80": (60 + 3.099 / 60, 2 + 23.447 / 60, 5.5, 0.5)}      # Release_information.csv
LAT0, LON0 = RELEASE["PO"][:2]; M = 6371008.8 * math.pi / 180


def metres(lat, lon):
    """East and north of the place where the plant oil went in."""
    return [round((lon - LON0) * M * math.cos(math.radians(LAT0))), round((lat - LAT0) * M)]


def ageing(d):
    out = {}
    for key, name in OILS:
        out[key] = {m: {str(w): [[d["matched_cells"][f"{name}|{SST}|{float(w)}|{M3}"][str(h)][how[0]][p] for p in PARTS] for h in HOURS] for w in WINDS} for m, how in MODELS.items()}
    return out


def outlines(folder):
    import shapefile
    from pyproj import CRS, Transformer

    from build_shores import thin
    out = {}
    for oil in RELEASE:
        z = zipfile.ZipFile(folder / f"{oil}-Masks.zip"); items = []
        for s in sorted(n for n in z.namelist() if n.endswith(".shp")):
            a, b = (int(x[:2]) + int(x[2:4]) / 60 + int(x[4:]) / 3600 for x in re.search(r"_\d{8}T(\d{6})Z_\d{8}T(\d{6})Z_", s).groups())
            to = Transformer.from_crs(CRS.from_wkt(z.read(s[:-3] + "prj").decode("utf-8", "replace")), 4326, always_xy=True)
            r = shapefile.Reader(**{k: io.BytesIO(z.read(s[:-3] + k)) for k in ("shp", "shx", "dbf")}); rec = r.records()[0].as_dict(); rings = []
            for sh in r.shapes():
                ends = [*sh.parts, len(sh.points)]
                for i, j in zip(ends, ends[1:]):
                    ring = [metres(la, lo) for lo, la in (to.transform(*p[:2]) for p in sh.points[i:j])]; ring = thin(np.array(ring), 12).tolist()
                    if len(ring) > 3:
                        rings.append(ring)
            items.append({"h": round((a + b) / 2, 3), "mid": metres(float(rec["Lat"]), float(rec["Lon"])), "km2": round(float(rec["Area"]), 3), "rings": rings})
        out[oil] = sorted(items, key=lambda x: x["h"])
    return out


def track(d, name):
    """The middle of the whole cloud and sixteen of its specks. A row that comes twice for the same time is taken once."""
    t = d[name]; keep = [i for i, h in enumerate(t["t_h"]) if i == 0 or h > t["t_h"][i - 1]]
    return {"h": [round(t["t_h"][i], 3) for i in keep], "mid": [metres(t["cent_lat"][i], t["cent_lon"][i]) for i in keep], "specks": [[metres(la, lo) for la, lo in zip(t["lat"][i], t["lon"][i])] for i in keep]}


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--research", type=Path, default=ROOT.parent / "oil-research"); R = ap.parse_args().research; res, sums = R / "docs/research/oil-transport/results", {}

    def read(p):
        b = p.read_bytes(); sums[p.relative_to(R).as_posix()] = hashlib.sha256(b).hexdigest(); return json.loads(b)
    cells, runs = read(res / "colab-weathering-multimodel.json"), read(res / "colab-real-models-hindcasts.json"); data = R / "data/oil_research/norse2015"
    for oil in RELEASE:
        p = data / f"{oil}-Masks.zip"; sums[p.relative_to(R).as_posix()] = hashlib.sha256(p.read_bytes()).hexdigest()
    slicks = outlines(data); tracks = {m: track(read(R / ".tmp" / how[2]), how[3]) for m, how in MODELS.items()}
    far = lambda a, b: math.hypot(a[0] - b[0], a[1] - b[1]) / 1000                                    # noqa: E731
    # How far off, for all four slicks: from the scores of the research branch. moved: the oil; went: the model; off: the end of the model from the end of the oil; km.
    score = {o: {"moved": runs["pygnome"]["norse2015"][o]["gn_raw_w2"]["obs_disp_km"], **{m: {"went": runs[how[1]]["norse2015"][o][how[4]]["mod_disp_km"], "off": runs[how[1]]["norse2015"][o][how[4]]["final_centroid_err_km"]} for m, how in MODELS.items()}} for o in RELEASE}
    end = slicks["PO"][-1]["mid"]
    for m in MODELS:
        assert abs(far(tracks[m]["mid"][-1], end) - score["PO"][m]["off"]) < 0.15, f"{m}: the track does not end where its score says"
    out = {"format": "pelagos-fate", "version": 1, "branch": "research/oil-transport-investigation 2e8fc40", "sha256": sums, "models": {"gnome": "PyGNOME 1.1.23", "openoil": "OpenOil 1.14.13"},
           "ageing": {"what": "parts of the oil after 24, 48 and 72 hours: afloat, evaporated, mixed down; and the part of water in what floats", "sst": SST, "m3": M3, "winds": WINDS, "hours": HOURS, "oils": ageing(cells)},
           "norse": {"day": "2015-06-10", "origin": [round(LAT0, 5), round(LON0, 5)], "unit": "metres east and north of the origin; hours UTC", "release": {o: {"at": metres(*r[:2]), "h": round(r[2], 3), "m3": r[3]} for o, r in RELEASE.items()}, "slicks": slicks, "tracks": tracks, "score": score}}
    p = ROOT / "web/data/shores/fate.json"; p.write_text(json.dumps(out, separators=(",", ":")) + "\n", encoding="utf-8"); print(p.stat().st_size, "bytes", {o: len(s) for o, s in slicks.items()}, json.dumps(score))


if __name__ == "__main__":
    main()
