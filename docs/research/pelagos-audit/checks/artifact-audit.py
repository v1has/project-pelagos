"""Independently reduce the existing wind artifact and inspect the HYCOM time axis."""
from __future__ import annotations

import argparse
import gzip
import hashlib
import json
import sys
from pathlib import Path

import numpy as np


ROOT = Path(__file__).resolve().parents[4]
sys.path.insert(0, str(ROOT))

from pelagos.artifact import ArtifactError, validate_manifest


def read_manifest(folder):
    return json.loads((folder / "manifest.json").read_text(encoding="utf-8"))


def wind_vectors(folder, entry):
    raw = gzip.decompress((folder / entry["file"]).read_bytes())
    if hashlib.sha256(raw).hexdigest() != entry["sha256_uncompressed"]:
        raise ValueError(f"Artifact checksum mismatch for {entry['file']}")
    values = np.frombuffer(raw, dtype="<i2").reshape(entry["shape"]).astype(np.float64)
    return np.where(values == entry["missing"], np.nan, values * entry["scale"] + entry["offset"])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--artifacts", type=Path, default=ROOT / "artifacts")
    args = parser.parse_args()
    wind = args.artifacts / "graphcast-small-era5-2022-01-01"
    ocean = args.artifacts / "hycom-gofs31-surface-2022-01-01-41steps"
    manifest = read_manifest(wind)
    by_role = {f["role"]: f for f in manifest["fields"] if f["name"] == "wind10m"}
    pred, ref = (wind_vectors(wind, by_role[role]) for role in ("prediction", "reference"))
    grid = manifest["grid"]
    lat = grid["lat0"] + np.arange(grid["nlat"]) * grid["dlat"]
    area = np.cos(np.radians(lat))[None, :, None]
    err = np.sum((pred - ref) ** 2, axis=1)
    total = np.nansum(err * area, axis=(1, 2))
    weights = np.sum(area * np.isfinite(err), axis=(1, 2))
    rmse = np.sqrt(total / weights)
    reported = manifest["metrics"]["wind10m"]["vector_rmse"]
    delta = float(np.max(np.abs(rmse - reported)))
    print("RMSE +6h +24h +240h", rmse[[0, 3, 39]].round(5).tolist())
    print("max difference from manifest", round(delta, 6))
    if delta > 0.001:
        raise ValueError("Quantized wind verification differs from the manifest")

    hyd = read_manifest(ocean)
    current = next(f for f in hyd["fields"] if f["name"] == "current_surface")
    print("HYCOM first samples", list(zip(hyd["valid_times"][:4], current["tau_hours"][:4])))

    cases = {
        "zero latitude spacing": {**manifest, "grid": {**grid, "dlat": 0}},
        "repeated timestamps": {**manifest, "valid_times": [manifest["valid_times"][0]] * len(manifest["valid_times"])},
    }
    for label, invalid in cases.items():
        try:
            validate_manifest(invalid)
        except ArtifactError:
            print("Python validator rejected", label)
        else:
            print("Python validator accepted", label)


if __name__ == "__main__":
    main()
