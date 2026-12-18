"""Build an offline experiment from the local, checksummed HYCOM M4 archive."""
from __future__ import annotations

import argparse
import gzip
import hashlib
import json
from pathlib import Path

import numpy as np

from render_two_drifts import render_html


RADIUS = 6_371_000.0
START = "2022-01-03T12:00:00Z"
DURATION_H = 72
NAMES = ["Gulf Stream core", "Northern flank", "Recirculation"]
BOXES = [(35.5, 38.0, -70.5, -66.0), (38.5, 41, -65.5, -61), (33, 35.5, -67, -63)]


def get_archive(repository: Path):
    folder = repository / "artifacts/hycom-gofs31-surface-2022-01-01-41steps"
    manifest = json.loads((folder / "manifest.json").read_text(encoding="utf8"))
    entry = next(f for f in manifest["fields"] if f["name"] == "current_surface")
    start = manifest["valid_times"].index(START)
    times = manifest["valid_times"][start : start + DURATION_H // 6 + 1]
    since_start = (np.array([t[:-1] for t in times], dtype="datetime64[h]")
                   - np.datetime64(START[:-1], "h")).astype(int)
    assert np.array_equal(since_start, np.arange(0, DURATION_H + 1, 6))
    g = manifest["grid"]
    y, x = g["dlat"], g["dlon"]
    i0 = int(np.floor((20.0 - g["lat0"]) / y))
    j0 = int(np.floor((360.0 - 88.0 - g["lon0"]) / x))
    # All preselected releases and their paths remain in this generous Atlantic window.
    count, components, nlat, nlon = entry["shape"]
    band = (slice(i0, i0 + 140), slice(j0, j0 + 230))
    if components != 2 or nlat != g["nlat"] or nlon != g["nlon"] or count != len(manifest["valid_times"]):
        raise ValueError("HYCOM archive shape differs from its time axis or grid")
    if i0 < 0 or j0 < 0 or i0 + 140 > nlat or j0 + 230 > nlon:
        raise ValueError("The Atlantic window falls outside the archive grid")
    spatial = np.empty((len(times), 2, 140, 230), dtype="<i2")
    plane_bytes = 2 * nlat * nlon
    digest = hashlib.sha256()
    with gzip.open(folder / entry["file"], "rb") as payload:
        for i in range(count):
            for c in range(components):
                raw_plane = payload.read(plane_bytes)
                if len(raw_plane) != plane_bytes:
                    raise ValueError("HYCOM payload ended before the manifest shape")
                digest.update(raw_plane)
                if start <= i < start + len(times):
                    spatial[i - start, c] = np.frombuffer(raw_plane, dtype="<i2").reshape(nlat, nlon)[band]
        if payload.read(1):
            raise ValueError("HYCOM payload extends past the manifest shape")
    checksum = digest.hexdigest()
    if checksum != entry["sha256_uncompressed"]:
        raise ValueError("HYCOM payload checksum differs from the manifest")
    values = np.where(spatial == entry["missing"], np.nan, spatial * entry["scale"] + entry["offset"])
    return values, (g["lat0"] + i0 * y, g["lon0"] + j0 * x - 360, y, x), checksum


def integrate(seeds, values, grid, evolving, step_s):
    lat0, lon0, dy, dx = grid
    positions = np.full((DURATION_H + 1, len(seeds), 2), np.nan)
    positions[0] = seeds
    state = seeds.copy()

    def rhs(points, time_s):
        ok = np.isfinite(points).all(axis=1)
        pts = np.where(ok[:, None], points, [lat0, lon0])
        ij = (pts - [lat0, lon0]) / [dy, dx]
        ri, ci = np.floor(ij).astype(int).T
        ok &= (ri >= 0) & (ci >= 0) & (ri < values.shape[2] - 1) & (ci < values.shape[3] - 1)
        ri = np.clip(ri, 0, values.shape[2] - 2)
        ci = np.clip(ci, 0, values.shape[3] - 2)
        wy, wx = (ij - np.column_stack([ri, ci])).T[:, :, None]

        def spatial(k):
            uv = values[k].transpose(1, 2, 0)
            south = uv[ri, ci] * (1 - wx) + uv[ri, ci + 1] * wx
            north = uv[ri + 1, ci] * (1 - wx) + uv[ri + 1, ci + 1] * wx
            return south * (1 - wy) + north * wy

        k = min(len(values)-1, int(time_s // 21_600)) if evolving else 0
        w = (time_s / 21_600 - k) if evolving else 0
        uv = spatial(k)
        if w > 0:
            uv = uv * (1 - w) + spatial(k + 1) * w
        u, v = uv.T
        derivative = np.degrees(np.column_stack([v, u / np.cos(np.radians(pts[:, 0]))]) / RADIUS)
        derivative[~ok] = np.nan
        return derivative

    for t in range(0, DURATION_H * 3600, step_s):
        a = rhs(state, t)
        b = rhs(state + a * (step_s / 2), t + step_s / 2)
        c = rhs(state + b * (step_s / 2), t + step_s / 2)
        d = rhs(state + c * step_s, t + step_s)
        state += (a + 2 * b + 2 * c + d) * (step_s / 6)
        if (t + step_s) % 3600 == 0:
            positions[(t + step_s) // 3600] = state
    return positions


def km(a, b):
    alat, alon = np.moveaxis(np.radians(a), -1, 0)
    blat, blon = np.moveaxis(np.radians(b), -1, 0)
    h = np.sin((blat - alat) / 2)**2 + np.cos(alat) * np.cos(blat) * np.sin((blon - alon) / 2)**2
    return 2 * RADIUS / 1000 * np.arcsin(np.sqrt(np.clip(h, 0, 1)))


def build(repository, template, output, tracks_out=None):
    values, grid, checksum = get_archive(repository)
    candidates, group_sizes = [], []
    for south, north, west, east in BOXES:
        yy, xx = np.meshgrid(np.arange(south, north, 0.16), np.arange(west, east, 0.16), indexing="ij")
        points = np.column_stack([yy.ravel(), xx.ravel()])
        candidates.extend(points)
        group_sizes.append(len(points))
    synth = np.round(candidates, 2)
    evolve = integrate(synth, values, grid, True, 900)
    frozen = integrate(synth, values, grid, False, 900)
    offsets = np.cumsum([0, *group_sizes])
    separation = km(evolve[-1], frozen[-1])
    indices = []
    for a, b, quantile in zip(offsets[:-1], offsets[1:], [0.99, 0.72, 0.30]):
        valid = np.where(np.isfinite(separation[a:b]))[0] + a
        ordered = valid[np.argsort(separation[valid])]
        indices.append(int(ordered[round(quantile * (len(ordered) - 1))]))
    chosen = synth[indices]
    refined = [integrate(chosen, values, grid, evolving, 450) for evolving in (True, False)]
    max_step_error = float(max(np.nanmax(km(refined[0], evolve[:, indices])), np.nanmax(km(refined[1], frozen[:, indices]))))
    experiments = []
    for n, (name, i) in enumerate(zip(NAMES, indices)):
        series = [p[:, n] for p in refined]
        experiments.append({"name": name, "seed": synth[i].tolist(),
                            "evolving": series[0].round(6).tolist(), "frozen": series[1].round(6).tolist(),
                            "distance": km(*series).round(3).tolist()})
    data = {"start": START, "step": 450, "duration": DURATION_H, "checksum": checksum,
            "seeds": experiments, "maxStepError": round(max_step_error, 4)}
    if tracks_out is not None:
        tracks_out.write_text(json.dumps(data, separators=(",", ":"), allow_nan=False) + "\n", encoding="utf8")
    render_html(data, repository / "web/assets/basemap.bin", template, output)
    for case in experiments:
        print(case["name"], str(case["seed"]), str(case["distance"][-1]) + " km at +72 h")
    print(f"Largest 900 vs 450 s position difference: {max_step_error:.4f} km")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--source", type=Path, required=True)
    parser.add_argument("--template", type=Path, default=Path(__file__).with_name("two-drifts-template.html"))
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--tracks-out", type=Path)
    args = parser.parse_args()
    build(args.source, args.template, args.out, args.tracks_out)
