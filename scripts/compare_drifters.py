"""Compare HYCOM trajectories with NOAA drifters (docs/experiments/drifters-plan.md).

    python scripts/compare_drifters.py artifacts/<hycom artifact> [--out runs/drifters.json] [--web web/data/drifters.json]

--web also writes the compact file the viewer's release lab reads.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from pelagos.artifact import iso, read_manifest, read_vector_field  # noqa: E402
from pelagos.geo import RegularGrid  # noqa: E402
from pelagos.ocean import drifters  # noqa: E402
from pelagos.release import distance_km, release, ring  # noqa: E402

SEGMENT_H, STARTS_H, LEADS_H = 72, (0, 72, 144), (24, 48, 72)
EDGE_DEG, RING_KM, RING_N, N_BOOT, SEED = 2.0, 10.0, 8, 10_000, 20220101


def bootstrap(values, owner, stat=np.median, n=N_BOOT, seed=SEED):
    """95% interval of stat(values), resampling whole drifters."""
    rng = np.random.default_rng(seed)
    ids = np.unique(owner)
    groups = [values[owner == i] for i in ids]
    out = np.empty(n)
    for k in range(n):
        out[k] = stat(np.concatenate([groups[j] for j in rng.integers(0, len(ids), len(ids))]))
    return [float(x) for x in np.percentile(out, [2.5, 97.5])]


def spearman(a, b):
    ra, rb = (np.argsort(np.argsort(x)).astype(float) for x in (a, b))
    return float(np.corrcoef(ra, rb)[0, 1])


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("artifact", type=Path)
    ap.add_argument("--region", type=float, nargs=4, metavar=("S", "N", "W", "E"), help="also restrict starts to a box")
    ap.add_argument("--out", type=Path)
    ap.add_argument("--web", type=Path)
    a = ap.parse_args()

    m = read_manifest(a.artifact)
    f = next(x for x in m["fields"] if x["name"].startswith("current_"))
    u, v = read_vector_field(a.artifact, f)
    grid = RegularGrid.from_dict(m["grid"])
    t = np.array([np.datetime64(x.rstrip("Z"), "s") for x in m["valid_times"]])
    hours = (t - t[0]) / np.timedelta64(1, "h")
    six = np.arange(t[0], t[-1] + np.timedelta64(1, "s"), np.timedelta64(6 * 3600, "s"))
    folder = ROOT / "data" / "gdp"
    files = drifters.download(str(t[0])[:13], str(t[-1])[:13], folder)
    d = drifters.load_drogued(files["tracks"], files["drogues"], six)
    obs_h = (six - t[0]) / np.timedelta64(1, "h")

    la0, lo0 = d.lat[0], d.lon[0]
    inside = np.ones(len(d.ids), bool)
    if not grid.periodic_lon:
        e = (lo0 - grid.lon0) % 360
        inside = (la0 >= grid.lats[0] + EDGE_DEG) & (la0 <= grid.lats[-1] - EDGE_DEG) & (e >= EDGE_DEG) & (e <= grid.dlon * (grid.nlon - 1) - EDGE_DEG)
    if a.region:
        s, n, w, e = a.region
        inside &= (la0 >= s) & (la0 <= n) & (lo0 >= w) & (lo0 <= e)
    _, probe, _ = release(u, v, hours, grid, la0, lo0, 0, 1)
    use = inside & np.isfinite(probe[0])
    lat, lon, ids = d.lat[:, use], d.lon[:, use], d.ids[use]
    nd = len(ids)
    print(f"{m['artifact_id']} ({f['name']}): {nd} drifters; rejected {d.rejected}; outside the region {int((~inside).sum())}; "
          f"no model data at start {int((inside & ~use).sum())}")

    err = {k: np.full((len(STARTS_H), len(LEADS_H), nd), np.nan) for k in ("evolving", "frozen", "stay")}
    spread_max, spread_mean = np.full((len(STARTS_H), nd), np.nan), np.full((len(STARTS_H), nd), np.nan)
    for i, t0 in enumerate(STARTS_H):
        k0 = int(np.flatnonzero(obs_h == t0)[0])
        s_la, s_lo = lat[k0], lon[k0]
        tracks = {k: release(u, v, hours, grid, s_la, s_lo, t0, t0 + SEGMENT_H, frozen=k == "frozen")[1:] for k in ("evolving", "frozen")}
        for j, lead in enumerate(LEADS_H):
            o_la, o_lo = lat[k0 + lead // 6], lon[k0 + lead // 6]
            for k, (x, y) in tracks.items():
                err[k][i, j] = distance_km(x[lead], y[lead], o_la, o_lo)
            err["stay"][i, j] = np.where(np.isfinite(err["evolving"][i, j]), distance_km(s_la, s_lo, o_la, o_lo), np.nan)
        rl = [ring(p, q, RING_KM, RING_N) for p, q in zip(s_la, s_lo)]
        _, x, y = release(u, v, hours, grid, np.concatenate([r[0] for r in rl]), np.concatenate([r[1] for r in rl]), t0, t0 + SEGMENT_H, out_every_h=SEGMENT_H)
        c = tracks["evolving"]
        s = distance_km(x[-1].reshape(nd, RING_N), y[-1].reshape(nd, RING_N), c[0][-1][:, None], c[1][-1][:, None])
        spread_max[i], spread_mean[i] = s.max(axis=1), s.mean(axis=1)

    owner = np.broadcast_to(np.arange(nd), (len(STARTS_H), nd))
    res = {"plan": "docs/experiments/drifters-plan.md", "artifact_id": m["artifact_id"], "field": f["name"],
           "sha256_uncompressed": f["sha256_uncompressed"], "window": [m["valid_times"][0], m["valid_times"][-1]],
           "region": a.region, "step_hours": float(hours[1] - hours[0]), "drifters": nd, "rejected": d.rejected, "leads": {}}
    for j, lead in enumerate(LEADS_H):
        e = {k: x[:, j] for k, x in err.items()}
        ok = np.isfinite(e["evolving"]) & np.isfinite(e["frozen"])
        o = owner[ok]
        E, F, S = (e[k][ok] for k in ("evolving", "frozen", "stay"))
        r = {"cases": int(ok.sum()), "dropped": int((~ok).sum()), "drifters": int(len(np.unique(o))),
             "median_km": {"evolving": float(np.median(E)), "frozen": float(np.median(F)), "stay": float(np.median(S))},
             "frozen_minus_evolving_km": {"median": float(np.median(F - E)), "ci95": bootstrap(F - E, o)},
             "stay_minus_evolving_km": {"median": float(np.median(S - E)), "ci95": bootstrap(S - E, o)},
             "evolving_beats_frozen": float(np.mean(E < F)), "evolving_beats_stay": float(np.mean(E < S))}
        res["leads"][str(lead)] = r
        print(f"+{lead} h: {r['cases']} cases ({r['dropped']} dropped) | median error km: evolving {np.median(E):.1f}, frozen {np.median(F):.1f}, "
              f"stay {np.median(S):.1f} | frozen-evolving {r['frozen_minus_evolving_km']['median']:+.2f} {np.round(r['frozen_minus_evolving_km']['ci95'], 2)} | "
              f"stay-evolving {r['stay_minus_evolving_km']['median']:+.2f} {np.round(r['stay_minus_evolving_km']['ci95'], 2)} | wins {r['evolving_beats_frozen']:.2f} / {r['evolving_beats_stay']:.2f}")
    E72 = err["evolving"][:, -1]
    ok = np.isfinite(E72) & np.isfinite(spread_max)
    res["spread_72h"] = {"ring_km": RING_KM, "neighbours": RING_N, "cases": int(ok.sum()),
                         "median_mean_km": float(np.median(spread_mean[ok])), "median_max_km": float(np.median(spread_max[ok])),
                         "drifter_within_farthest_neighbour": float(np.mean(E72[ok] <= spread_max[ok])),
                         "spearman_spread_error": spearman(spread_mean[ok], E72[ok])}
    print("spread:", res["spread_72h"])
    if a.out:
        a.out.parent.mkdir(parents=True, exist_ok=True)
        a.out.write_text(json.dumps(res, indent=1) + "\n", encoding="utf-8")
    if a.web:
        end = float(hours[-1])
        tr = {k: release(u, v, hours, grid, lat[0], lon[0], 0, end, frozen=k == "frozen", out_every_h=6)[1:] for k in ("evolving", "frozen")}
        pair = lambda x, y, i: [None if not np.isfinite(p) else [round(float(p), 3), round(float(q), 3)] for p, q in zip(x[:, i], y[:, i])]  # noqa: E731
        a.web.parent.mkdir(parents=True, exist_ok=True)
        a.web.write_text(json.dumps({
            "format": "pelagos-drifters", "format_version": 1, "start": iso(t[0]), "step_hours": 6, "steps": len(six),
            "depth_m": f.get("depth_m", 0), "model": f["source"], "model_kind": f["kind"], "observed": drifters.SOURCE,
            "attribution": [drifters.ATTRIBUTION, *m["attribution"]], "summary": res,
            "drifters": [{"id": str(ids[i]), "observed": pair(lat, lon, i),
                          "evolving": pair(*tr["evolving"], i), "frozen": pair(*tr["frozen"], i)} for i in range(nd)],
        }, separators=(",", ":")), encoding="utf-8")
        print(f"{a.web}: {a.web.stat().st_size / 1e3:.0f} kB")


if __name__ == "__main__":
    main()
