import gzip
import json

import numpy as np
import pytest

from pelagos.artifact import (MISSING, ArtifactError, ArtifactWriter, FieldSpec, Manifest,
                              dequantize, quantize, read_manifest, read_vector_field,
                              validate_manifest)
from pelagos.geo import RegularGrid
from pelagos.provenance import DataKind, RunMode

GRID = RegularGrid(-90.0, 2.0, 91, 0.0, 2.0, 180)


def make_fields(t=3):
    rng = np.random.default_rng(1)
    u = rng.normal(0, 8, (t, GRID.nlat, GRID.nlon)).astype(np.float32)
    v = rng.normal(0, 8, (t, GRID.nlat, GRID.nlon)).astype(np.float32)
    u[:, 10, 10] = np.nan
    return u, v


def write(tmp_path, u, v, artifact_id="test-artifact"):
    w = ArtifactWriter(tmp_path, artifact_id)
    w.add_vector_field(FieldSpec("wind10m", "prediction", DataKind.LOCAL_PREDICTION,
                                 "m s-1", 0.01, source="unit test"), u, v)
    times = [f"2022-01-01T{6 * (i + 1):02d}:00:00Z" for i in range(u.shape[0])]
    return w.finish(Manifest(artifact_id, "t", RunMode.HISTORICAL, {"name": "x"},
                             "2022-01-01T00:00:00Z", times, GRID))


def test_quantize_roundtrip_and_missing():
    x = np.array([0.0, 1.234, -40.0, np.nan])
    q = quantize(x, 0.01)
    assert q[-1] == MISSING
    back = dequantize(q, 0.01)
    np.testing.assert_allclose(back[:3], x[:3], atol=0.005 + 1e-6)
    assert np.isnan(back[3])


def test_quantize_overflow_rejected():
    with pytest.raises(ArtifactError):
        quantize(np.array([400.0]), 0.01)


def test_artifact_roundtrip(tmp_path):
    u, v = make_fields()
    path = write(tmp_path, u, v)
    m = read_manifest(path.parent)
    (entry,) = m["fields"]
    assert entry["shape"] == [3, 2, GRID.nlat, GRID.nlon]
    ru, rv = read_vector_field(path.parent, entry)
    np.testing.assert_allclose(ru, u, atol=0.0051, equal_nan=True)
    np.testing.assert_allclose(rv, v, atol=0.0051)
    assert np.isnan(ru[0, 10, 10])


def test_artifact_is_deterministic(tmp_path):
    u, v = make_fields()
    p1 = write(tmp_path / "a", u, v)
    p2 = write(tmp_path / "b", u, v)
    f = "wind10m.prediction.i16.gz"
    assert (p1.parent / f).read_bytes() == (p2.parent / f).read_bytes()


def test_tampered_payload_detected(tmp_path):
    u, v = make_fields()
    path = write(tmp_path, u, v)
    m = read_manifest(path.parent)
    fpath = path.parent / m["fields"][0]["file"]
    raw = bytearray(gzip.decompress(fpath.read_bytes()))
    raw[100] ^= 0xFF
    fpath.write_bytes(gzip.compress(bytes(raw)))
    with pytest.raises(ArtifactError, match="checksum"):
        read_vector_field(path.parent, m["fields"][0])


@pytest.mark.parametrize("bad", ["../etc/passwd.i16.gz", "sub/x.i16.gz", ".hidden.i16.gz", "x.bin"])
def test_manifest_rejects_unsafe_file_names(tmp_path, bad):
    u, v = make_fields()
    m = json.loads(write(tmp_path, u, v).read_text())
    m["fields"][0]["file"] = bad
    with pytest.raises(ArtifactError):
        validate_manifest(m)


def test_manifest_rejects_shape_mismatch_and_bad_kind(tmp_path):
    u, v = make_fields()
    m = json.loads(write(tmp_path, u, v).read_text())
    m2 = json.loads(json.dumps(m))
    m2["valid_times"] = m2["valid_times"][:2]
    with pytest.raises(ArtifactError):
        validate_manifest(m2)
    m["fields"][0]["kind"] = "definitely_live"
    with pytest.raises(ArtifactError):
        validate_manifest(m)


@pytest.mark.parametrize("bad_id", ["../x", "A", "x", "has space", "UPPER-case"])
def test_bad_artifact_ids(tmp_path, bad_id):
    with pytest.raises(ArtifactError):
        ArtifactWriter(tmp_path, bad_id)


def test_extra_metadata_stored_but_cannot_override(tmp_path):
    u, v = make_fields(2)
    w = ArtifactWriter(tmp_path, "extra-test")
    e = w.add_vector_field(FieldSpec("current_surface", "external", DataKind.ANALYSIS, "m s-1",
                                     0.01, source="t", extra={"tau_hours": [0, 3]}), u, v)
    assert e["tau_hours"] == [0, 3] and e["kind"] == "analysis"
    with pytest.raises(ArtifactError):
        w.add_vector_field(FieldSpec("x", "external", DataKind.ANALYSIS, "m s-1", 0.01,
                                     source="t", extra={"sha256_uncompressed": "0"}), u, v)
