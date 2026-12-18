"""Web derivative of a Pelagos artifact: per-step, multi-resolution, checksummed chunks.

The research artifact (format v1, docs/data-format.md) stores each field as one gzip
file of shape (T, 2, nlat, nlon). That is the archival form: one checksum, one download.
A browser should not need the whole archive to show one time step, so the web derivative
splits it:

* one chunk per (field, level, step), so the viewer fetches only the steps near the
  playhead;
* levels: the native grid (factor 1) and, for fine grids, block means at factor 2 and 4,
  so the first view arrives from a few hundred kilobytes and is refined in place;
* each chunk is int16 little-endian, interleaved (nlat, nlon, 2) = exactly the layout of
  an RG16I texture, byte-shuffled (low bytes, then high bytes) and gzipped. Shuffling
  is lossless and saves ~17 % on these fields;
* each chunk carries the SHA-256 of its compressed bytes and its byte length, verified
  before it is inflated; the inflated length is fixed by the grid.

Level 1 is bit-identical to the research artifact (tested). Coarser levels are
measured against it (bilinear upsampling back to the native grid) and the degradation
is recorded in the index, so the viewer can say what it is showing.
"""

from __future__ import annotations

import gzip
import hashlib
import json
from pathlib import Path

import numpy as np

from . import interp
from .artifact import (ArtifactError, MISSING, _fail, _metadata, _num, _str, read_manifest,
                       validate_grid)
from .geo import RegularGrid

WEB_FORMAT = "pelagos-web"
WEB_FORMAT_VERSION = 1
MAX_INDEX_BYTES = 1024 * 1024
MAX_CHUNK_BYTES = 64 * 1024 * 1024        # compressed, per chunk
FACTORS_FOR_FINE_GRIDS = (4, 2, 1)
FINE_GRID_CELLS = 200_000                 # grids larger than this get coarse levels
MIN_VALID_FRACTION = 0.5                  # a coarse cell needs this share of valid fine cells


def coarse_grid(g: RegularGrid, f: int) -> RegularGrid:
    """Grid of f x f block means: centres of the blocks, remainder rows/cols dropped."""
    if f == 1:
        return g
    nlat, nlon = g.nlat // f, g.nlon // f
    return RegularGrid(g.lat0 + g.dlat * (f - 1) / 2, g.dlat * f, nlat,
                       g.lon0 + g.dlon * (f - 1) / 2, g.dlon * f, nlon)


def block_mean(q: np.ndarray, f: int, missing: int = MISSING) -> np.ndarray:
    """Block mean of a quantized (2, nlat, nlon) int16 step; missing if < 50 % valid."""
    if f == 1:
        return q
    _, ny, nx = q.shape
    a = q[:, : ny // f * f, : nx // f * f].reshape(2, ny // f, f, nx // f, f)
    valid = (a[0] != missing) & (a[1] != missing)
    vals = np.where(valid[None], a.astype(np.float64), 0.0).sum(axis=(2, 4))
    n = valid.sum(axis=(1, 3))
    out = np.full((2, ny // f, nx // f), missing, dtype="<i2")
    ok = n >= MIN_VALID_FRACTION * f * f
    out[:, ok] = np.clip(np.rint(vals[:, ok] / n[ok]), -32767, 32767).astype("<i2")
    return out


def encode_chunk(q: np.ndarray) -> bytes:
    """(2, nlat, nlon) int16 -> interleaved (nlat, nlon, 2), byte-shuffled, gzipped."""
    inter = np.ascontiguousarray(q.transpose(1, 2, 0)).astype("<i2", copy=False)
    b = inter.view(np.uint8).reshape(-1, 2)
    return gzip.compress(np.ascontiguousarray(b.T).tobytes(), compresslevel=9, mtime=0)


def decode_chunk(raw: bytes, nlat: int, nlon: int) -> np.ndarray:
    """Inverse of encode_chunk -> (2, nlat, nlon) int16."""
    n = nlat * nlon * 2
    with gzip.GzipFile(fileobj=__import__("io").BytesIO(raw)) as gz:
        data = gz.read(2 * n + 1)
    if len(data) != 2 * n:
        raise ArtifactError(f"chunk inflates to {len(data)} bytes, expected {2 * n}")
    b = np.frombuffer(data, np.uint8).reshape(2, n)
    inter = np.ascontiguousarray(b.T).view("<i2").reshape(nlat, nlon, 2)
    return np.ascontiguousarray(inter.transpose(2, 0, 1))


def degradation(fine: np.ndarray, coarse: np.ndarray, g: RegularGrid, gc: RegularGrid,
                scale: float, offset: float) -> dict:
    """Upsample the coarse step bilinearly to the native grid and compare where valid."""
    lat = (g.lat0 + g.dlat * np.arange(g.nlat))[:, None] * np.ones((1, g.nlon))
    lon = (g.lon0 + g.dlon * np.arange(g.nlon))[None, :] * np.ones((g.nlat, 1))

    def deq(a):
        return np.where(a == MISSING, np.nan, a.astype(np.float64) * scale + offset)

    fu, fv = deq(fine[0]), deq(fine[1])
    cu = interp.bilinear(deq(coarse[0]), gc, lat, lon)
    cv = interp.bilinear(deq(coarse[1]), gc, lat, lon)
    fine_ok = np.isfinite(fu) & np.isfinite(fv)
    both = fine_ok & np.isfinite(cu) & np.isfinite(cv)
    du, dv = cu[both] - fu[both], cv[both] - fv[both]
    err = np.hypot(du, dv)
    sf, sc = np.hypot(fu[both], fv[both]), np.hypot(cu[both], cv[both])
    return {
        "vector_rmse": float(np.sqrt(np.mean(du ** 2 + dv ** 2))),
        "p99_vector_error": float(np.percentile(err, 99)),
        "max_vector_error": float(err.max()),
        "speed_bias": float(np.mean(sc - sf)),
        "fine_rms_speed": float(np.sqrt(np.mean(sf ** 2))),
        "coverage_lost": float(1.0 - both.sum() / max(1, fine_ok.sum())),
    }


def build(artifact_dir: Path, out_dir: Path | None = None, *, stats_steps: int | None = None,
          log=print) -> Path:
    """Write <artifact_dir>/web (or out_dir): index.json + chunks. Returns the index path."""
    artifact_dir = Path(artifact_dir)
    raw_manifest = (artifact_dir / "manifest.json").read_bytes()
    m = read_manifest(artifact_dir)
    out = Path(out_dir) if out_dir else artifact_dir / "web"
    out.mkdir(parents=True, exist_ok=True)
    g = RegularGrid.from_dict(m["grid"])
    factors = FACTORS_FOR_FINE_GRIDS if g.nlat * g.nlon > FINE_GRID_CELLS else (1,)
    nt = len(m["valid_times"])
    fields = []
    for e in m["fields"]:
        expected = int(np.prod(e["shape"])) * 2
        with gzip.open(artifact_dir / e["file"], "rb") as gz:
            raw = gz.read(expected + 1)
        if len(raw) != expected or hashlib.sha256(raw).hexdigest() != e["sha256_uncompressed"]:
            raise ArtifactError(f"{e['file']}: size or checksum mismatch; refusing to derive")
        data = np.frombuffer(raw, "<i2").reshape(e["shape"])
        levels = []
        stat_idx = range(nt) if stats_steps is None else np.unique(np.linspace(0, nt - 1, stats_steps).round().astype(int))
        for f in factors:
            gc = coarse_grid(g, f)
            chunks, stats = [], []
            for t in range(nt):
                q = block_mean(data[t], f)
                blob = encode_chunk(q)
                name = f"{e['name']}.{e['role']}.L{f}.{t:04d}.bin.gz"
                (out / name).write_bytes(blob)
                chunks.append({"file": name, "bytes": len(blob), "sha256": hashlib.sha256(blob).hexdigest()})
                if f > 1 and t in stat_idx:
                    stats.append(degradation(data[t], q, g, gc, e["scale"], e["offset"]))
            lvl = {"factor": f, "grid": gc.to_dict(), "chunks": chunks,
                   "bytes_total": int(sum(c["bytes"] for c in chunks))}
            if stats:
                lvl["degradation"] = {k: {"mean": float(np.mean([s[k] for s in stats])),
                                          "max": float(np.max([s[k] for s in stats]))} for k in stats[0]}
                lvl["degradation"]["steps_measured"] = len(stats)
            levels.append(lvl)
            log(f"  {e['name']}.{e['role']} L{f}: {gc.nlat}x{gc.nlon}, {lvl['bytes_total'] / 1e6:.2f} MB")
        fe = {k: v for k, v in e.items() if k not in ("file", "dtype", "compression", "shape", "sha256_uncompressed")}
        fe["levels"] = levels
        fe["research_file"] = {"file": e["file"], "sha256_uncompressed": e["sha256_uncompressed"]}
        fields.append(fe)
    index = {
        "format": WEB_FORMAT, "format_version": WEB_FORMAT_VERSION,
        "artifact_id": m["artifact_id"],
        "derived_from": {"manifest_sha256": hashlib.sha256(raw_manifest).hexdigest(),
                         "builder": "pelagos.webpack"},
        "encoding": {"dtype": "int16-le", "layout": "nlat,nlon,2", "filter": "byteshuffle2",
                     "compression": "gzip", "missing": MISSING},
        **{k: m[k] for k in ("title", "mode", "init_time", "valid_times", "grid", "model", "run",
                             "attribution", "notes", "metrics") if k in m},
        "fields": fields,
    }
    validate_web_index(index)
    path = out / "index.json"
    path.write_text(json.dumps(index, separators=(",", ":")), encoding="utf-8")
    return path


_CHUNK_RE = __import__("re").compile(r"^[a-z0-9_]{1,40}\.[a-z0-9_]{1,40}\.L[1-9][0-9]?\.[0-9]{4}\.bin\.gz$")
_SHA_RE = __import__("re").compile(r"^[0-9a-f]{64}$")


def validate_web_index(ix) -> None:
    """Strict validation of an untrusted web index (mirrors web/src/stream.js)."""
    from .artifact import validate_manifest
    if not isinstance(ix, dict):
        _fail("index: expected an object")
    if ix.get("format") != WEB_FORMAT or ix.get("format_version") != WEB_FORMAT_VERSION:
        _fail("unsupported web format/version")
    enc = ix.get("encoding")
    if enc != {"dtype": "int16-le", "layout": "nlat,nlon,2", "filter": "byteshuffle2",
               "compression": "gzip", "missing": MISSING}:
        _fail("unsupported encoding")
    dfrom = ix.get("derived_from")
    if not isinstance(dfrom, dict) or not _SHA_RE.match(str(dfrom.get("manifest_sha256", ""))):
        _fail("derived_from.manifest_sha256 missing")
    _str(dfrom.get("builder", ""), "derived_from.builder", 100)
    # The research-level keys are validated by the manifest validator on a v1-shaped view.
    fields = ix.get("fields")
    if not isinstance(fields, list) or not fields:
        _fail("fields: expected a list")
    nt = len(ix.get("valid_times") or [])
    g = validate_grid(ix.get("grid"))
    shadow = {k: v for k, v in ix.items() if k not in ("format", "format_version", "derived_from", "encoding", "fields")}
    shadow.update(format="pelagos-artifact", format_version=1, fields=[])
    for f in fields:
        if not isinstance(f, dict):
            _fail("field: expected an object")
        for k in ("file", "dtype", "compression", "shape", "sha256_uncompressed"):
            if k in f:
                _fail(f"field: research-format key {k!r} not allowed in a web index")
        if not isinstance(f.get("levels"), list):
            _fail("field.levels: expected a list")
        rf = f.get("research_file")
        if not isinstance(rf, dict) or not _SHA_RE.match(str(rf.get("sha256_uncompressed", ""))):
            _fail("field.research_file invalid")
        v1 = {k: v for k, v in f.items() if k not in ("levels", "research_file")}
        v1.update(file=f"{f.get('name')}.{f.get('role')}.i16.gz", dtype="int16-le", compression="gzip",
                  shape=[nt, 2, g.nlat, g.nlon], sha256_uncompressed=rf["sha256_uncompressed"])
        shadow["fields"].append(v1)
    validate_manifest(shadow)
    for f in fields:
        levels = f["levels"]
        if not isinstance(levels, list) or not 1 <= len(levels) <= 4:
            _fail("levels: expected 1..4")
        seen = set()
        for lv in levels:
            fac = _num(lv.get("factor"), "level.factor", lo=1, hi=16, integer=True)
            if fac in seen:
                _fail("duplicate level")
            seen.add(fac)
            gc = validate_grid(lv.get("grid"))
            exp = coarse_grid(g, fac)
            if gc.to_dict() != exp.to_dict():
                _fail(f"level {fac}: grid does not match the factor")
            ch = lv.get("chunks")
            if not isinstance(ch, list) or len(ch) != nt:
                _fail(f"level {fac}: expected one chunk per valid time")
            prefix = f"{f['name']}.{f['role']}.L{fac}."
            for t, c in enumerate(ch):
                if not isinstance(c, dict) or set(c) != {"file", "bytes", "sha256"}:
                    _fail(f"level {fac} chunk {t}: expected file, bytes, sha256")
                if c["file"] != f"{prefix}{t:04d}.bin.gz" or not _CHUNK_RE.match(c["file"]):
                    _fail(f"level {fac} chunk {t}: unexpected file name")
                _num(c["bytes"], f"chunk {t}.bytes", lo=20, hi=MAX_CHUNK_BYTES, integer=True)
                if not _SHA_RE.match(str(c["sha256"])):
                    _fail(f"chunk {t}: invalid sha256")
            _num(lv.get("bytes_total"), "level.bytes_total", lo=0, hi=1e12, integer=True)
            if "degradation" in lv:
                _metadata(lv["degradation"], "level.degradation")
            extra = set(lv) - {"factor", "grid", "chunks", "bytes_total", "degradation"}
            if extra:
                _fail(f"level: unexpected keys {sorted(extra)[:3]}")
        if 1 not in seen:
            _fail("levels: the native grid (factor 1) is required")


def parse_web_index_bytes(raw: bytes) -> dict:
    if len(raw) > MAX_INDEX_BYTES:
        _fail("index too large")

    def _no_constants(name):
        _fail(f"index contains non-JSON constant {name}")
    try:
        ix = json.loads(raw.decode("utf-8"), parse_constant=_no_constants)
    except (UnicodeDecodeError, json.JSONDecodeError, RecursionError) as e:
        raise ArtifactError(f"index is not valid JSON: {e}") from None
    validate_web_index(ix)
    return ix


def read_chunk(web_dir: Path, ix: dict, field: dict, factor: int, t: int) -> np.ndarray:
    """Verified read of one chunk -> (2, nlat, nlon) int16."""
    lv = next(lv for lv in field["levels"] if lv["factor"] == factor)
    c = lv["chunks"][t]
    raw = (Path(web_dir) / c["file"]).read_bytes()
    if len(raw) != c["bytes"] or hashlib.sha256(raw).hexdigest() != c["sha256"]:
        raise ArtifactError(f"{c['file']}: size or checksum mismatch")
    return decode_chunk(raw, lv["grid"]["nlat"], lv["grid"]["nlon"])
