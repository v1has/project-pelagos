"""Static layers of the viewer: seafloor, geoid, sea height, wind power, stretching.

Forecasts and currents change every few hours and live in artifacts (docs/data-format.md).
These fields do not change while one looks at them, so they are a small set of reviewed files
under web/data/layers/, each fetched only when a visitor first needs it.

A layer is two scalar channels on one regular grid, stored exactly like one time step of a web
artifact (webpack.encode_chunk): int16, interleaved, byte-shuffled, gzipped, pinned by size and
SHA-256. So the browser reuses the same verified decoder and the same RG16I textures. Unlike a
vector's components the two channels have their own scale.

validate_index is mirrored in web/src/layers.js; both run the same cases (tests/layer_cases.py).
"""

from __future__ import annotations

import hashlib
import json
import re
from pathlib import Path

import numpy as np

from . import webpack
from .artifact import ArtifactError, MISSING, _fail, _num, _str, validate_grid
from .geo import RegularGrid

FORMAT, VERSION = "pelagos-layers", 1
MAX_INDEX, MAX_FILE = 64 * 1024, 8 * 1024 * 1024
# As for artifact fields (provenance.py), and: compilation, many surveys merged into one map;
# derived, computed by Pelagos from other fields.
KINDS = {"observed", "reanalysis", "analysis", "compilation", "derived"}
_NAME = re.compile(r"^[a-z0-9_]{1,40}$")
_SHA = re.compile(r"^[0-9a-f]{64}$")
_TIME = re.compile(r"^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$")
_KEYS = {"name", "kind", "title", "source", "note", "valid", "channels", "levels", "stats"}


def quantize(a, scale: float) -> np.ndarray:
    q = np.rint(np.asarray(a, np.float64) / scale)
    if np.nanmax(np.abs(q)) > 32767:
        raise ValueError("values do not fit the scale")
    return np.where(np.isfinite(q), q, MISSING).astype("<i2")


def write_layer(out: Path, name: str, grid: RegularGrid, a, b, scales, factors=(1,), **meta) -> dict:
    """Write one layer's files; returns its index entry. meta: kind, title, source, note, valid, names, units, stats."""
    q = np.stack([quantize(a, scales[0]), quantize(b, scales[1])])
    missing = (q == MISSING).any(0)
    q[:, missing] = MISSING                   # a cell has both channels or neither, as for vectors
    levels = []
    for f in factors:
        blob = webpack.encode_chunk(webpack.block_mean(q, f))
        file = f"{name}.L{f}.bin.gz"
        (out / file).write_bytes(blob)
        levels.append({"factor": f, "grid": webpack.coarse_grid(grid, f).to_dict(), "file": file,
                       "bytes": len(blob), "sha256": hashlib.sha256(blob).hexdigest()})
    names, units = meta.pop("names"), meta.pop("units")
    return {"name": name, **meta, "channels": [{"name": n, "units": u, "scale": s} for n, u, s in zip(names, units, scales)], "levels": levels}


def validate_index(ix) -> None:
    if not isinstance(ix, dict) or set(ix) != {"format", "format_version", "layers"}:
        _fail("layers: unexpected shape")
    if ix["format"] != FORMAT or ix["format_version"] != VERSION or type(ix["format_version"]) is not int:
        _fail("layers: unsupported format")
    if not isinstance(ix["layers"], list) or not 1 <= len(ix["layers"]) <= 32:
        _fail("layers: expected 1..32 layers")
    seen = set()
    for la in ix["layers"]:
        if not isinstance(la, dict) or set(la) != _KEYS:
            _fail("layer: unexpected keys")
        name = la["name"]
        if not isinstance(name, str) or not _NAME.fullmatch(name) or name in seen:
            _fail("layer: invalid or duplicate name")
        seen.add(name)
        if not isinstance(la["kind"], str) or la["kind"] not in KINDS:
            _fail(f"{name}: unknown kind")
        for k in ("title", "source", "note"):
            if not _str(la[k], f"{name}.{k}", 600).strip():
                _fail(f"{name}: {k} is required")
        if not isinstance(la["valid"], list) or len(la["valid"]) > 2 or not all(isinstance(t, str) and _TIME.fullmatch(t) for t in la["valid"]):
            _fail(f"{name}: invalid times")
        if not isinstance(la["stats"], dict) or len(la["stats"]) > 40:
            _fail(f"{name}: stats")
        for k, x in la["stats"].items():
            _num(x, f"{name}.stats.{k}", lo=-1e12, hi=1e12)
        if not isinstance(la["channels"], list) or len(la["channels"]) != 2:
            _fail(f"{name}: expected two channels")
        for c in la["channels"]:
            if not isinstance(c, dict) or set(c) != {"name", "units", "scale"} or not isinstance(c["name"], str) or not _NAME.fullmatch(c["name"]):
                _fail(f"{name}: invalid channel")
            _str(c["units"], f"{name}.units", 30)
            _num(c["scale"], f"{name}.scale", lo=1e-9, hi=1e6)
        if not isinstance(la["levels"], list) or not 1 <= len(la["levels"]) <= 4:
            _fail(f"{name}: expected 1..4 levels")
        base, factors = None, []
        for lv in la["levels"]:
            if not isinstance(lv, dict) or set(lv) != {"factor", "grid", "file", "bytes", "sha256"}:
                _fail(f"{name}: invalid level")
            f = _num(lv["factor"], f"{name}.factor", lo=1, hi=16, integer=True)
            g = validate_grid(lv["grid"])
            if lv["file"] != f"{name}.L{f}.bin.gz":
                _fail(f"{name}: unexpected file name")
            _num(lv["bytes"], f"{name}.bytes", lo=20, hi=MAX_FILE, integer=True)
            if not isinstance(lv["sha256"], str) or not _SHA.fullmatch(lv["sha256"]):
                _fail(f"{name}: invalid sha256")
            base = g if f == 1 else base
            factors.append((f, g))
        if base is None or len({f for f, _ in factors}) != len(factors):
            _fail(f"{name}: needs its full grid once")
        for f, g in factors:
            want = webpack.coarse_grid(base, f).to_dict()
            if any(abs(g.to_dict()[k] - want[k]) > 1e-9 for k in want):
                _fail(f"{name}: grid does not match the factor")


def parse_index_bytes(raw: bytes) -> dict:
    if len(raw) > MAX_INDEX:
        _fail("layers index too large")
    try:
        ix = json.loads(raw.decode("utf-8"), parse_constant=lambda c: _fail(f"non-JSON constant {c}"))
    except (UnicodeDecodeError, json.JSONDecodeError, RecursionError) as e:
        raise ArtifactError(f"layers index is not valid JSON: {e}") from None
    validate_index(ix)
    return ix


def read_layer(folder: Path, name: str, factor: int = 1):
    """Verified read -> (channel a, channel b, grid, entry), NaN where missing."""
    ix = parse_index_bytes((Path(folder) / "index.json").read_bytes())
    la = next(x for x in ix["layers"] if x["name"] == name)
    lv = next(x for x in la["levels"] if x["factor"] == factor)
    raw = (Path(folder) / lv["file"]).read_bytes()
    if len(raw) != lv["bytes"] or hashlib.sha256(raw).hexdigest() != lv["sha256"]:
        raise ArtifactError(f"{lv['file']}: size or checksum mismatch")
    g = RegularGrid.from_dict(lv["grid"])
    q = webpack.decode_chunk(raw, g.nlat, g.nlon)
    a, b = (np.where(q[i] == MISSING, np.nan, q[i] * la["channels"][i]["scale"]) for i in (0, 1))
    return a, b, g, la
