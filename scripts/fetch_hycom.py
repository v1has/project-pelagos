"""Export HYCOM GOFS 3.1 currents at the surface or 15 m as a Pelagos artifact.

    # same valid times as a GraphCast artifact (init + every forecast step)
    python scripts/fetch_hycom.py --like artifacts/graphcast-small-era5-2022-01-01/manifest.json
    # or an explicit window
    python scripts/fetch_hycom.py --start 2022-01-01T06 --end 2022-01-11T06 --every 6

Each time step is ~8.5 MB on the wire at the default 0.24 deg stride (the server sends
Int16 as 32-bit and does not compress), ~350 MB for 41 steps. Steps are cached in
data/hycom/ so an interrupted run resumes. Public data, no account, no credentials.
"""

from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from pelagos.artifact import ArtifactWriter, FieldSpec, Manifest, iso  # noqa: E402
from pelagos.ocean import hycom  # noqa: E402
from pelagos.provenance import DataKind, RunMode  # noqa: E402



def wanted_times(args) -> list[np.datetime64]:
    if args.like:
        m = json.loads(Path(args.like).read_text(encoding="utf-8"))
        ts = [m["init_time"]] + m["valid_times"]
        return [np.datetime64(t.rstrip("Z"), "s") for t in ts]
    start, end = np.datetime64(args.start, "s"), np.datetime64(args.end, "s")
    step = np.timedelta64(args.every * 3600, "s")
    return list(np.arange(start, end + step, step))


def locate(times: list[np.datetime64]):
    """Find time indices and tau by reading a small window of the time axis.

    The axis is 3-hourly with a handful of gaps, so the index is estimated from the
    cadence and then confirmed by exact match against the server's own values.
    """
    lo, hi = hycom.index_window(min(times), max(times))
    axis, tau = hycom.fetch_time_axis(lo, hi)
    idx = hycom.indices_for(times, axis, offset=lo)
    return idx, [float(tau[i - lo]) for i in idx]


def main() -> None:
    ap = argparse.ArgumentParser()
    src = ap.add_mutually_exclusive_group(required=True)
    src.add_argument("--like", help="GraphCast artifact manifest whose times to match")
    src.add_argument("--start", help="first valid time, UTC, e.g. 2022-01-01T06")
    ap.add_argument("--end")
    ap.add_argument("--every", type=int, default=6, help="hours between steps (multiple of 3)")
    ap.add_argument("--depth", type=int, default=0, choices=(0, 15),
                    help="metres; 15 is the drogue depth of NOAA drifters")
    ap.add_argument("--region", type=float, nargs=4, metavar=("S", "N", "W", "E"), help="degrees; default global")
    ap.add_argument("--rows-per-tile", type=int, default=48, help="latitude band per connection")
    ap.add_argument("--lat-stride", type=int, default=6)
    ap.add_argument("--lon-stride", type=int, default=3)
    ap.add_argument("--max-steps", type=int, default=64, help="safety limit")
    ap.add_argument("--artifact-id", default=None)
    args = ap.parse_args()
    if args.start and not args.end:
        ap.error("--end is required with --start")
    if args.every % 3:
        ap.error("--every must be a multiple of 3 hours")

    strides = dict(lat_stride=args.lat_stride, lon_stride=args.lon_stride)
    subset = hycom.Subset.region(*args.region, **strides) if args.region else hycom.Subset(**strides)
    times = wanted_times(args)
    if len(times) > args.max_steps:
        raise SystemExit(f"{len(times)} steps exceeds --max-steps {args.max_steps}")
    idx, taus = locate(times)
    g = subset.grid
    per_step_mb = g.nlat * g.nlon * 2 * 4 / 1e6
    print(f"{len(times)} steps, grid {g.nlat}x{g.nlon} ({g.dlat:.2f} deg), "
          f"~{per_step_mb:.2f} MB per step on the wire", flush=True)

    cache = ROOT / "data" / "hycom"
    cache.mkdir(parents=True, exist_ok=True)
    depth_index = hycom.DEPTHS.index(args.depth)
    tag = f"_z{args.depth}" if args.depth else ""      # surface files keep their old names
    if args.region:
        tag += f"_r{subset.lat_start}-{subset.lat_stop}-{subset.lon_start}-{subset.lon_stop}"
    level = f"{args.depth}m" if args.depth else "surface"
    us, vs = [], []
    t_start = time.perf_counter()
    for k, (t, i) in enumerate(zip(times, idx)):
        f = cache / f"uv_t{i}_s{args.lat_stride}x{args.lon_stride}{tag}.npz"
        if f.exists():
            with np.load(f) as z:
                u, v = z["u"], z["v"]
        else:
            t0 = time.perf_counter()
            u, v = hycom.fetch_uv(i, subset, verbose=True, depth_index=depth_index,
                                rows_per_tile=args.rows_per_tile)
            np.savez_compressed(f, u=u, v=v)
            print(f"  {k + 1:2d}/{len(times)} {t} tau={taus[k]:4.0f} h "
                  f"{time.perf_counter() - t0:6.1f} s", flush=True)
        us.append(u)
        vs.append(v)
    u, v = np.stack(us), np.stack(vs)

    speed = np.hypot(u, v)
    land = float(np.isnan(u[0]).mean())
    print(f"land/missing fraction {land:.3f}; speed p50/p99/max "
          f"{np.nanpercentile(speed, 50):.3f}/{np.nanpercentile(speed, 99):.3f}/"
          f"{np.nanmax(speed):.3f} m/s", flush=True)

    first = str(times[0])[:10]
    artifact_id = args.artifact_id or f"hycom-gofs31-{level}-{first}-{len(times)}steps"
    w = ArtifactWriter(ROOT / "artifacts", artifact_id)
    w.add_vector_field(FieldSpec(
        f"current_{level}", "external", DataKind.ANALYSIS, "m s-1", 0.001,
        source=hycom.SOURCE,
        description=(f"Sea-water velocity at {args.depth} m; instantaneous fields; daily 12 UTC "
                     "analysis plus 3-21 h model steps between analyses (see tau_hours); "
                     f"point-sampled every {args.lat_stride}x{args.lon_stride} native cells"),
        extra={"depth_m": args.depth, "tau_hours": taus, "hycom_time_index": idx,
               "spatial_reduction": f"stride {args.lat_stride} (lat) x {args.lon_stride} (lon), "
                                    "point sampling"}), u, v)
    path = w.finish(Manifest(
        artifact_id=artifact_id,
        title=f"HYCOM GOFS 3.1 {level.replace('m', ' m')} currents · {first}",
        mode=RunMode.HISTORICAL,
        model={"name": "HYCOM GOFS 3.1 (GLBy0.08/expt_93.0)", "native_resolution_deg": [0.04, 0.08],
               "operator": "US Navy FNMOC / NRL", "url": hycom.URL},
        init_time=iso(times[0]), valid_times=[iso(t) for t in times], grid=g,
        run={"fetch_s": time.perf_counter() - t_start},
        attribution=["HYCOM consortium, GOFS 3.1 global analysis (GLBy0.08/expt_93.0), "
                     "https://www.hycom.org. Approved for public release; distribution unlimited."],
        notes=["External ocean product: not a Pelagos prediction.",
               "init_time is the first valid time; HYCOM fields are not a single forecast."]))
    print(f"artifact: {path.parent}")


if __name__ == "__main__":
    main()
