"""Pelagos forecast artifacts: the contract between compute and visualization.

An artifact is a directory:

    <artifact_id>/
      manifest.json         metadata, provenance, grid, times, field index, metrics
      <field>.<role>.i16.gz gzip-compressed little-endian int16 arrays

Each binary array is a vector field shaped (T, 2, nlat, nlon), C order, with
component 0 = eastward (u) and 1 = northward (v). Values are quantised as

    physical = stored * scale + offset        (stored == -32768 means missing)

so a browser can fetch, gunzip (DecompressionStream) and upload it as a
texture without any Python. The full specification, with units and examples,
is docs/data-format.md; bump FORMAT_VERSION on any incompatible change.
"""

from __future__ import annotations

import gzip
import hashlib
import json
import re
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np

from .geo import RegularGrid
from .provenance import DataKind, RunMode

FORMAT = "pelagos-artifact"
FORMAT_VERSION = 1
MISSING = -32768
_ID_RE = re.compile(r"^[a-z0-9][a-z0-9._-]{2,95}$")
_NAME_RE = re.compile(r"^[a-z0-9_]{1,40}$")
MAX_FIELD_BYTES = 512 * 1024 * 1024  # uncompressed ceiling, guards uploads


class ArtifactError(ValueError):
    pass


def quantize(values: np.ndarray, scale: float, offset: float = 0.0) -> np.ndarray:
    q = np.round((np.asarray(values, dtype=np.float64) - offset) / scale)
    finite = np.isfinite(q)
    if np.any(np.abs(q[finite]) > 32767):
        raise ArtifactError(f"values exceed int16 range at scale {scale}")
    out = np.full(q.shape, MISSING, dtype="<i2")
    out[finite] = q[finite].astype("<i2")
    return out


def dequantize(stored: np.ndarray, scale: float, offset: float = 0.0) -> np.ndarray:
    stored = np.asarray(stored)
    out = stored.astype(np.float32) * np.float32(scale) + np.float32(offset)
    out[stored == MISSING] = np.nan
    return out


@dataclass
class FieldSpec:
    name: str          # e.g. "wind10m", "current_surface"
    role: str          # "prediction", "reference" or "external"
    kind: DataKind
    units: str
    scale: float
    source: str        # human-readable provenance, e.g. "ERA5 via dm_graphcast example data"
    offset: float = 0.0
    description: str = ""
    extra: dict = field(default_factory=dict)  # e.g. {"tau_hours": [...]} per step


@dataclass
class Manifest:
    artifact_id: str
    title: str
    mode: RunMode
    model: dict                 # name, version, weights, resolution...
    init_time: str              # ISO 8601 UTC, "Z" suffix
    valid_times: list[str]      # ISO 8601 UTC per step
    grid: RegularGrid
    fields: list[dict] = field(default_factory=list)
    metrics: dict = field(default_factory=dict)
    run: dict = field(default_factory=dict)      # latency, memory, hardware
    attribution: list[str] = field(default_factory=list)
    notes: list[str] = field(default_factory=list)

    def to_json(self) -> dict:
        return {
            "format": FORMAT,
            "format_version": FORMAT_VERSION,
            "artifact_id": self.artifact_id,
            "title": self.title,
            "mode": self.mode.value,
            "model": self.model,
            "init_time": self.init_time,
            "valid_times": self.valid_times,
            "grid": self.grid.to_dict(),
            "fields": self.fields,
            "metrics": self.metrics,
            "run": self.run,
            "attribution": self.attribution,
            "notes": self.notes,
        }


def _iso(t) -> str:
    return str(np.datetime64(t, "s")) + "Z"


class ArtifactWriter:
    def __init__(self, root: Path, artifact_id: str):
        if not _ID_RE.match(artifact_id):
            raise ArtifactError(f"invalid artifact id {artifact_id!r}")
        self.dir = Path(root) / artifact_id
        self.dir.mkdir(parents=True, exist_ok=True)
        self.artifact_id = artifact_id
        self._fields: list[dict] = []

    def add_vector_field(self, spec: FieldSpec, u: np.ndarray, v: np.ndarray) -> dict:
        if not _NAME_RE.match(spec.name) or not _NAME_RE.match(spec.role):
            raise ArtifactError("field name/role must match [a-z0-9_]")
        u, v = np.asarray(u), np.asarray(v)
        if u.shape != v.shape or u.ndim != 3:
            raise ArtifactError(f"u and v must both be (T, nlat, nlon); got {u.shape}, {v.shape}")
        data = np.stack([quantize(u, spec.scale, spec.offset),
                         quantize(v, spec.scale, spec.offset)], axis=1)  # (T, 2, lat, lon)
        raw = np.ascontiguousarray(data).tobytes()
        fname = f"{spec.name}.{spec.role}.i16.gz"
        # mtime=0 keeps the compressed bytes deterministic.
        with open(self.dir / fname, "wb") as fh, gzip.GzipFile(fileobj=fh, mode="wb", mtime=0,
                                                                compresslevel=6) as gz:
            gz.write(raw)
        entry = {
            "name": spec.name, "role": spec.role, "kind": spec.kind.value,
            "units": spec.units, "components": ["u_east", "v_north"],
            "file": fname, "dtype": "int16-le", "compression": "gzip",
            "shape": list(data.shape), "scale": spec.scale, "offset": spec.offset,
            "missing": MISSING, "sha256_uncompressed": hashlib.sha256(raw).hexdigest(),
            "source": spec.source, "description": spec.description,
            "max_speed": float(np.nanmax(np.hypot(u, v))) if np.isfinite(u).any() else None,
        }
        clash = set(spec.extra) & set(entry)
        if clash:
            raise ArtifactError(f"extra metadata may not override {sorted(clash)}")
        entry.update(spec.extra)
        self._fields.append(entry)
        return entry

    def finish(self, manifest: Manifest) -> Path:
        manifest.fields = self._fields
        path = self.dir / "manifest.json"
        path.write_text(json.dumps(manifest.to_json(), indent=2), encoding="utf-8")
        return path


def read_manifest(artifact_dir: Path) -> dict:
    m = json.loads((Path(artifact_dir) / "manifest.json").read_text(encoding="utf-8"))
    validate_manifest(m)
    return m


def validate_manifest(m: dict) -> None:
    """Structural validation; also used on uploads before anything is published."""
    if m.get("format") != FORMAT or m.get("format_version") != FORMAT_VERSION:
        raise ArtifactError("unsupported artifact format/version")
    if not _ID_RE.match(str(m.get("artifact_id", ""))):
        raise ArtifactError("invalid artifact id")
    if m.get("mode") not in {x.value for x in RunMode}:
        raise ArtifactError("invalid mode")
    grid = RegularGrid.from_dict(m["grid"])
    nt = len(m["valid_times"])
    if nt < 1 or grid.nlat < 2 or grid.nlon < 2 or grid.dlat == 0 or grid.dlon == 0:
        raise ArtifactError("invalid grid or valid_times")
    for f in m["fields"]:
        if f.get("kind") not in {x.value for x in DataKind}:
            raise ArtifactError("invalid data kind")
        fname = str(f.get("file", ""))
        # Plain filenames only: no paths, no traversal.
        if "/" in fname or "\\" in fname or fname.startswith(".") or not fname.endswith(".i16.gz"):
            raise ArtifactError(f"invalid field file name {fname!r}")
        if f["shape"] != [nt, 2, grid.nlat, grid.nlon]:
            raise ArtifactError(f"field {fname} shape {f['shape']} does not match grid/times")
        if nt * 2 * grid.nlat * grid.nlon * 2 > MAX_FIELD_BYTES:
            raise ArtifactError("field too large")


def read_vector_field(artifact_dir: Path, entry: dict, verify: bool = True):
    """Returns (u, v) float32 arrays shaped (T, nlat, nlon)."""
    expected = int(np.prod(entry["shape"])) * 2
    with gzip.open(Path(artifact_dir) / entry["file"], "rb") as gz:
        raw = gz.read(expected + 1)
    if len(raw) != expected:
        raise ArtifactError(f"{entry['file']}: expected {expected} bytes, got {len(raw)}")
    if verify and hashlib.sha256(raw).hexdigest() != entry["sha256_uncompressed"]:
        raise ArtifactError(f"{entry['file']}: checksum mismatch")
    data = np.frombuffer(raw, dtype="<i2").reshape(entry["shape"])
    vals = dequantize(data, entry["scale"], entry["offset"])
    return vals[:, 0], vals[:, 1]


def iso(t) -> str:
    return _iso(t)
