"""Independent evaluation of a GraphCast wind artifact (Milestone 2).

    python scripts/evaluate_graphcast.py artifacts/graphcast-small-era5-2022-01-01

Recomputes the verification from the exported prediction and reference fields (not
from the runner's in-memory arrays), checks it agrees with the metrics the runner
stored in the manifest, and adds regional scores and spatial error maps. Writes
<artifact>/evaluation.json and <artifact>/error_map_<window>.png. Persistence scores
come from the manifest (they need the initial state, which the artifact does not store).
"""

from __future__ import annotations

import argparse
import json
import struct
import sys
import zlib
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from pelagos import metrics  # noqa: E402
from pelagos.artifact import read_manifest, read_vector_field  # noqa: E402
from pelagos.geo import RegularGrid  # noqa: E402

VMAX = 12.0  # m/s, common colour scale for all error maps

REGIONS = {
    "global": (-90, 90),
    "tropics_20S_20N": (-20, 20),
    "nh_extratropics_20N_90N": (20, 90),
    "sh_extratropics_90S_20S": (-90, -20),
}


def regional_vector_rmse(pu, pv, ru, rv, lats):
    out = {}
    for name, (a, b) in REGIONS.items():
        m = (lats >= a) & (lats <= b)
        out[name] = metrics.vector_rmse(pu[:, m], pv[:, m], ru[:, m], rv[:, m], lats[m]).tolist()
    return out


def write_png(path: Path, rgb: np.ndarray) -> None:
    """Minimal RGB8 PNG writer (no imaging dependency)."""
    h, w, _ = rgb.shape
    raw = b"".join(b"\x00" + rgb[y].astype(np.uint8).tobytes() for y in range(h))

    def chunk(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0))
    png += chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b"")
    path.write_bytes(png)


# Same stops as web/src/colormap.js RAMPS.error
ERROR_RAMP = [(0, "#100b1c"), (0.2, "#35184f"), (0.42, "#6f2366"), (0.62, "#b53c5a"), (0.8, "#ec7a45"), (1, "#fbd98b")]


def colorize(x: np.ndarray, vmax: float) -> np.ndarray:
    pos = np.array([p for p, _ in ERROR_RAMP])
    cols = np.array([[int(c[i:i + 2], 16) for i in (1, 3, 5)] for _, c in ERROR_RAMP], dtype=np.float64)
    lin = (cols / 255) ** 2.2
    t = np.clip(np.nan_to_num(x / vmax, nan=0.0), 0, 1)
    out = np.stack([np.interp(t, pos, lin[:, k]) for k in range(3)], axis=-1)
    return np.round(out ** (1 / 2.2) * 255)


def error_map_png(path: Path, err: np.ndarray, grid: RegularGrid, vmax: float, scale: int = 3) -> None:
    """Equirectangular map, north up, 180°W at the left edge."""
    img = err[::-1]  # rows: north first
    lons = grid.lons
    order = np.argsort(((lons + 180) % 360) - 180)
    img = img[:, order]
    rgb = colorize(img, vmax)
    rgb = np.repeat(np.repeat(rgb, scale, axis=0), scale, axis=1)
    write_png(path, rgb)


def evaluate(art: Path) -> dict:
    m = read_manifest(art)
    grid = RegularGrid.from_dict(m["grid"])
    by_role = {f["role"]: f for f in m["fields"] if f["name"] == "wind10m"}
    pu, pv = read_vector_field(art, by_role["prediction"])
    ru, rv = read_vector_field(art, by_role["reference"])
    lats = grid.lats
    init = np.datetime64(m["init_time"].rstrip("Z"))
    lead_h = [(np.datetime64(t.rstrip("Z")) - init) / np.timedelta64(1, "h") for t in m["valid_times"]]
    rep = metrics.wind_report(pu, pv, ru, rv, lats, lead_h)
    stored = m["metrics"]["wind10m"]
    agree = {k: float(np.max(np.abs(np.array(rep[k]) - np.array(stored[k]))))
             for k in ("u_rmse", "v_rmse", "vector_rmse", "speed_mae") if k in stored}
    pers = stored.get("persistence", {})
    skill = None
    if pers.get("vector_rmse"):
        skill = (1 - np.array(rep["vector_rmse"]) / np.array(pers["vector_rmse"])).tolist()
    # Spatial error: per-point vector RMSE over lead windows.
    e2 = (pu.astype(np.float64) - ru) ** 2 + (pv.astype(np.float64) - rv) ** 2
    lead = np.array(lead_h)
    windows = {"day1-3": (lead > 0) & (lead <= 72), "day8-10": (lead > 168) & (lead <= 240), "all": lead > 0}
    maps = {}
    for name, sel in windows.items():
        if not sel.any():
            continue
        err = np.sqrt(e2[sel].mean(axis=0))
        png = art / f"error_map_{name}.png"
        error_map_png(png, err, grid, vmax=VMAX)
        w = metrics.lat_weights(lats)[:, None] * np.ones(grid.nlon)
        maps[name] = {
            "png": png.name, "vmax_m_s": VMAX, "n_steps": int(sel.sum()),
            "area_mean_m_s": float(np.sum(err * w) / np.sum(w)),
            "p50": float(np.percentile(err, 50)), "p90": float(np.percentile(err, 90)), "p99": float(np.percentile(err, 99)),
            "worst_point": dict(zip(("lat", "lon"), map(float, (lats[np.unravel_index(np.argmax(err), err.shape)[0]],
                                                                grid.lons[np.unravel_index(np.argmax(err), err.shape)[1]])))),
        }
    return {
        "artifact_id": m["artifact_id"], "init_time": m["init_time"], "lead_hours": lead_h,
        "recomputed": rep, "max_abs_diff_vs_runner": agree,
        "persistence": pers, "vector_rmse_skill_vs_persistence": skill,
        "regional_vector_rmse": regional_vector_rmse(pu, pv, ru, rv, lats),
        "spatial": maps,
        "notes": [
            "Recomputed from the int16 artifact (0.01 m/s quantisation), so small differences vs the runner are expected.",
            "Reference is ERA5 from the dm_graphcast example dataset (same source GraphCast was evaluated on).",
            "Persistence = initial state (init time) held constant; values from the runner.",
        ],
    }


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("artifact", type=Path)
    a = ap.parse_args()
    ev = evaluate(a.artifact)
    (a.artifact / "evaluation.json").write_text(json.dumps(ev, indent=1), encoding="utf-8")
    r = ev["recomputed"]
    print(f"{'lead h':>6} {'u RMSE':>7} {'v RMSE':>7} {'vec':>6} {'spd MAE':>7} {'pers vec':>8} {'skill':>6}")
    pv = ev["persistence"].get("vector_rmse") or [float("nan")] * len(ev["lead_hours"])
    sk = ev["vector_rmse_skill_vs_persistence"] or [float("nan")] * len(ev["lead_hours"])
    for i, h in enumerate(ev["lead_hours"]):
        if h % 24 == 0 or i == 0:
            print(f"{h:6.0f} {r['u_rmse'][i]:7.3f} {r['v_rmse'][i]:7.3f} {r['vector_rmse'][i]:6.3f} "
                  f"{r['speed_mae'][i]:7.3f} {pv[i]:8.3f} {sk[i]:6.3f}")
    print("max |recomputed - runner|:", {k: f"{v:.2e}" for k, v in ev["max_abs_diff_vs_runner"].items()})
    for k, v in ev["spatial"].items():
        print(f"spatial {k}: area-mean {v['area_mean_m_s']:.2f} m/s, p99 {v['p99']:.2f}, worst at {v['worst_point']}")


if __name__ == "__main__":
    main()
