"""Does 3-hourly current data track drifters better than 6-hourly? (docs/experiments/drifters-plan.md)

    python scripts/drifter_sampling.py artifacts/<3-hourly hycom artifact> --region 17 63 -83 -3 [--out runs/sampling.json]
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "scripts"))

from compare_drifters import LEADS_H, SEGMENT_H, STARTS_H, bootstrap  # noqa: E402
from pelagos.artifact import read_manifest, read_vector_field  # noqa: E402
from pelagos.geo import RegularGrid  # noqa: E402
from pelagos.ocean import drifters  # noqa: E402
from pelagos.release import distance_km, release  # noqa: E402


def gain(diff, owner):
    return {"median": float(np.median(diff)), "ci95": bootstrap(diff, owner)}


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("artifact", type=Path)
    ap.add_argument("--region", type=float, nargs=4, required=True, metavar=("S", "N", "W", "E"))
    ap.add_argument("--out", type=Path)
    a = ap.parse_args()

    m = read_manifest(a.artifact)
    f = next(x for x in m["fields"] if x["name"] == "current_15m")
    u, v = read_vector_field(a.artifact, f)
    grid = RegularGrid.from_dict(m["grid"])
    t = np.array([np.datetime64(x.rstrip("Z"), "s") for x in m["valid_times"]])
    hours = (t - t[0]) / np.timedelta64(1, "h")
    if not np.all(np.diff(hours) == 3) or len(hours) % 2 == 0:
        sys.exit("expected an odd number of 3-hourly steps")
    six = t[::2]
    folder = ROOT / "data" / "gdp"
    files = drifters.download(str(t[0])[:13], str(t[-1])[:13], folder)
    d = drifters.load_drogued(files["tracks"], files["drogues"], six)
    s, n, w, e = a.region
    use = (d.lat[0] >= s) & (d.lat[0] <= n) & (d.lon[0] >= w) & (d.lon[0] <= e)
    use &= np.isfinite(release(u, v, hours, grid, d.lat[0], d.lon[0], 0, 1)[1][0])
    lat, lon = d.lat[:, use], d.lon[:, use]
    nd = lat.shape[1]

    fields = {"3h": (u, v, hours), "6h": (u[::2], v[::2], hours[::2])}
    shape = (len(STARTS_H), len(LEADS_H), nd)
    err = {f"{k} {how}": np.full(shape, np.nan) for k in fields for how in ("evolving", "frozen")}
    err["stay"] = np.full(shape, np.nan)
    apart = np.full(shape, np.nan)          # between the two evolving tracks
    for i, t0 in enumerate(STARTS_H):
        k0 = t0 // 6
        tr = {f"{k} {how}": release(*x, grid, lat[k0], lon[k0], t0, t0 + SEGMENT_H, frozen=how == "frozen")[1:]
              for k, x in fields.items() for how in ("evolving", "frozen")}
        for j, lead in enumerate(LEADS_H):
            o = lat[k0 + lead // 6], lon[k0 + lead // 6]
            for k, (x, y) in tr.items():
                err[k][i, j] = distance_km(x[lead], y[lead], *o)
            err["stay"][i, j] = distance_km(lat[k0], lon[k0], *o)
            p, q = tr["3h evolving"], tr["6h evolving"]
            apart[i, j] = distance_km(p[0][lead], p[1][lead], q[0][lead], q[1][lead])
    owner = np.broadcast_to(np.arange(nd), (len(STARTS_H), nd))
    res = {"plan": "docs/experiments/drifters-plan.md", "artifact_id": m["artifact_id"],
           "sha256_uncompressed": f["sha256_uncompressed"], "region": a.region, "drifters": nd, "leads": {}}
    for j, lead in enumerate(LEADS_H):
        x = {k: y[:, j] for k, y in err.items()}
        ok = np.all([np.isfinite(y) for y in x.values()], axis=0)
        o, x = owner[ok], {k: y[ok] for k, y in x.items()}
        r = {"cases": int(ok.sum()), "dropped": int((~ok).sum()),
             "median_km": {k: float(np.median(y)) for k, y in x.items()},
             "median_km_between_3h_and_6h_tracks": float(np.median(apart[:, j][ok])),
             "6h_minus_3h_km": gain(x["6h evolving"] - x["3h evolving"], o),
             "3h_beats_6h": float(np.mean(x["3h evolving"] < x["6h evolving"]))}
        for k in fields:
            r[f"{k}_frozen_minus_evolving_km"] = gain(x[f"{k} frozen"] - x[f"{k} evolving"], o)
            r[f"{k}_stay_minus_evolving_km"] = gain(x["stay"] - x[f"{k} evolving"], o)
        res["leads"][str(lead)] = r
        print(f"+{lead} h", json.dumps(r, indent=1))
    if a.out:
        a.out.write_text(json.dumps(res, indent=1) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
