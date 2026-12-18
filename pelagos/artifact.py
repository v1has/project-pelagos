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


MAX_MANIFEST_BYTES = 256 * 1024
MAX_TIMES = 2000
MAX_FIELDS = 16
MAX_GRID_CELLS = 16_000_000
_ISO_RE = re.compile(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$")
_SHA_RE = re.compile(r"^[0-9a-f]{64}$")
_KEY_RE = re.compile(r"^[A-Za-z0-9_.-]{1,64}$")
# Per-step metadata lists a field may carry (each must have one entry per valid time).
PER_STEP_KEYS = {"tau_hours", "hycom_time_index"}
_FIELD_KEYS = {"name", "role", "kind", "units", "components", "file", "dtype", "compression", "shape",
               "scale", "offset", "missing", "sha256_uncompressed", "source", "description", "max_speed"}


def _fail(msg: str):
    raise ArtifactError(msg)


def _num(x, what: str, *, lo=None, hi=None, integer=False) -> float:
    if isinstance(x, bool) or not isinstance(x, (int, float)) or (integer and not isinstance(x, int)):
        _fail(f"{what}: expected a number")
    if not np.isfinite(x):
        _fail(f"{what}: not finite")
    if (lo is not None and x < lo) or (hi is not None and x > hi):
        _fail(f"{what}: {x} outside [{lo}, {hi}]")
    return x


def _str(x, what: str, max_len: int) -> str:
    if not isinstance(x, str):
        _fail(f"{what}: expected a string")
    if len(x) > max_len:
        _fail(f"{what}: longer than {max_len} characters")
    return x


def _parse_iso(x, what: str) -> np.datetime64:
    if not isinstance(x, str) or not _ISO_RE.match(x):
        _fail(f"{what}: expected YYYY-MM-DDTHH:MM:SSZ")
    try:
        return np.datetime64(x[:-1], "s")
    except ValueError:
        _fail(f"{what}: invalid date")


def _metadata(x, what: str, depth: int = 0) -> None:
    """Free-form metadata (model, run, metrics): plain JSON, bounded, never markup-bearing
    by contract (the viewer renders it as text only)."""
    if depth > 5:
        _fail(f"{what}: nested too deeply")
    if x is None or isinstance(x, bool):
        return
    if isinstance(x, (int, float)):
        _num(x, what)
    elif isinstance(x, str):
        _str(x, what, 500)
    elif isinstance(x, list):
        if len(x) > MAX_TIMES * 2:
            _fail(f"{what}: list too long")
        for i, v in enumerate(x):
            _metadata(v, f"{what}[{i}]", depth + 1)
    elif isinstance(x, dict):
        if len(x) > 200:
            _fail(f"{what}: too many keys")
        for k, v in x.items():
            if not isinstance(k, str) or not _KEY_RE.match(k):
                _fail(f"{what}: invalid key {str(k)[:40]!r}")
            _metadata(v, f"{what}.{k}", depth + 1)
    else:
        _fail(f"{what}: unsupported type")


def parse_manifest_bytes(raw: bytes) -> dict:
    """Parse untrusted manifest bytes: size cap, strict JSON (no NaN/Infinity), validated."""
    if len(raw) > MAX_MANIFEST_BYTES:
        _fail(f"manifest larger than {MAX_MANIFEST_BYTES} bytes")

    def _no_constants(name):
        _fail(f"manifest contains non-JSON constant {name}")

    try:
        m = json.loads(raw.decode("utf-8"), parse_constant=_no_constants)
    except (UnicodeDecodeError, json.JSONDecodeError, RecursionError) as e:
        raise ArtifactError(f"manifest is not valid JSON: {e}") from None
    validate_manifest(m)
    return m


def read_manifest(artifact_dir: Path) -> dict:
    return parse_manifest_bytes((Path(artifact_dir) / "manifest.json").read_bytes())


def validate_grid(g) -> RegularGrid:
    if not isinstance(g, dict):
        _fail("grid: expected an object")
    for k in ("lat0", "dlat", "nlat", "lon0", "dlon", "nlon"):
        if k not in g:
            _fail(f"grid.{k} missing")
    nlat = _num(g["nlat"], "grid.nlat", lo=2, hi=20000, integer=True)
    nlon = _num(g["nlon"], "grid.nlon", lo=2, hi=40000, integer=True)
    if nlat * nlon > MAX_GRID_CELLS:
        _fail("grid has too many cells")
    lat0 = _num(g["lat0"], "grid.lat0", lo=-90, hi=90)
    dlat = _num(g["dlat"], "grid.dlat", lo=1e-6, hi=180)
    _num(g["lon0"], "grid.lon0", lo=-360, hi=360)
    dlon = _num(g["dlon"], "grid.dlon", lo=1e-6, hi=360)
    if lat0 + dlat * (nlat - 1) > 90 + 1e-6:
        _fail("grid extends beyond 90 N")
    if dlon * nlon > 360 + 1e-6:
        _fail("grid wraps more than 360 degrees of longitude")
    return RegularGrid.from_dict(g)


def validate_manifest(m) -> None:
    """Strict structural validation of an untrusted manifest.

    Used before anything is loaded, served or published. Every string is bounded and
    typed; the viewer renders all of them as text, never as markup.
    """
    if not isinstance(m, dict):
        _fail("manifest: expected an object")
    if m.get("format") != FORMAT or m.get("format_version") != FORMAT_VERSION:
        _fail("unsupported artifact format/version")
    if not isinstance(m.get("artifact_id"), str) or not _ID_RE.match(m["artifact_id"]):
        _fail("invalid artifact id")
    _str(m.get("title", ""), "title", 200)
    if m.get("mode") not in {x.value for x in RunMode}:
        _fail("invalid mode")
    _metadata(m.get("model", {}), "model")
    if not isinstance(m.get("model", {}), dict):
        _fail("model: expected an object")
    _parse_iso(m.get("init_time"), "init_time")
    times = m.get("valid_times")
    if not isinstance(times, list) or not 1 <= len(times) <= MAX_TIMES:
        _fail(f"valid_times: expected 1..{MAX_TIMES} times")
    parsed = [_parse_iso(t, f"valid_times[{i}]") for i, t in enumerate(times)]
    if any(b <= a for a, b in zip(parsed, parsed[1:])):
        _fail("valid_times must be strictly increasing")
    if "grid" not in m:
        _fail("grid missing")
    grid = validate_grid(m["grid"])
    nt = len(times)
    fields = m.get("fields")
    if not isinstance(fields, list) or not 1 <= len(fields) <= MAX_FIELDS:
        _fail(f"fields: expected 1..{MAX_FIELDS} fields")
    seen = set()
    for i, f in enumerate(fields):
        w = f"fields[{i}]"
        if not isinstance(f, dict):
            _fail(f"{w}: expected an object")
        missing = sorted(_FIELD_KEYS - {"max_speed", "description"} - set(f))
        if missing:
            _fail(f"{w}: missing {missing}")
        name, role = f["name"], f["role"]
        if not (isinstance(name, str) and _NAME_RE.match(name) and isinstance(role, str) and _NAME_RE.match(role)):
            _fail(f"{w}: name/role must match [a-z0-9_]{{1,40}}")
        if (name, role) in seen:
            _fail(f"{w}: duplicate field {name}.{role}")
        seen.add((name, role))
        if f["kind"] not in {x.value for x in DataKind}:
            _fail(f"{w}: invalid data kind")
        _str(f["units"], f"{w}.units", 40)
        if f["components"] != ["u_east", "v_north"]:
            _fail(f"{w}: components must be [u_east, v_north]")
        if f["file"] != f"{name}.{role}.i16.gz":
            _fail(f"{w}: file must be {name}.{role}.i16.gz")
        if f["dtype"] != "int16-le" or f["compression"] != "gzip":
            _fail(f"{w}: unsupported dtype/compression")
        if f["shape"] != [nt, 2, grid.nlat, grid.nlon]:
            _fail(f"{w}: shape {str(f['shape'])[:60]} does not match grid/times")
        _num(f["scale"], f"{w}.scale", lo=1e-9, hi=1e6)
        _num(f["offset"], f"{w}.offset", lo=-1e9, hi=1e9)
        if f["missing"] != MISSING:
            _fail(f"{w}: missing value must be {MISSING}")
        if not isinstance(f["sha256_uncompressed"], str) or not _SHA_RE.match(f["sha256_uncompressed"]):
            _fail(f"{w}: invalid sha256")
        _str(f["source"], f"{w}.source", 500)
        _str(f.get("description", ""), f"{w}.description", 2000)
        if f.get("max_speed") is not None:
            _num(f["max_speed"], f"{w}.max_speed", lo=0, hi=1e4)
        for k, v in f.items():
            if k in _FIELD_KEYS:
                continue
            if k in PER_STEP_KEYS:
                if not isinstance(v, list) or len(v) != nt:
                    _fail(f"{w}.{k}: expected one value per valid time")
                for j, x in enumerate(v):
                    _num(x, f"{w}.{k}[{j}]")
            elif not _KEY_RE.match(k):
                _fail(f"{w}: invalid key")
            else:
                _metadata(v, f"{w}.{k}", 1)
        if nt * 2 * grid.nlat * grid.nlon * 2 > MAX_FIELD_BYTES:
            _fail(f"{w}: field too large")
    for k in ("metrics", "run"):
        if not isinstance(m.get(k, {}), dict):
            _fail(f"{k}: expected an object")
        _metadata(m.get(k, {}), k)
    for k, n_max in (("attribution", 20), ("notes", 50)):
        v = m.get(k, [])
        if not isinstance(v, list) or len(v) > n_max:
            _fail(f"{k}: expected a list of at most {n_max} strings")
        for j, x in enumerate(v):
            _str(x, f"{k}[{j}]", 1000)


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
