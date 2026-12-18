"""Web derivative (pelagos/webpack.py): lossless native level, honest coarse levels,
strict index validation."""

from __future__ import annotations

import copy
import gzip
import hashlib
import json

import numpy as np
import pytest

from pelagos import webpack
from pelagos.artifact import MISSING, ArtifactError
from pelagos.geo import RegularGrid

from web_cases import BAD_INDEX, GRID, make_artifact

@pytest.fixture
def built(tmp_path, monkeypatch):
    monkeypatch.setattr(webpack, "FINE_GRID_CELLS", 1000)   # force coarse levels on a small grid
    d = make_artifact(tmp_path)
    ix_path = webpack.build(d, log=lambda *_: None)
    return d, ix_path.parent, json.loads(ix_path.read_text())


def test_native_level_is_bit_identical_to_the_research_artifact(built):
    d, web, ix = built
    m = json.loads((d / "manifest.json").read_text())
    e = m["fields"][0]
    full = np.frombuffer(gzip.decompress((d / e["file"]).read_bytes()), "<i2").reshape(e["shape"])
    f = ix["fields"][0]
    for t in range(full.shape[0]):
        np.testing.assert_array_equal(webpack.read_chunk(web, ix, f, 1, t), full[t])


def test_chunks_are_interleaved_rg16_after_unshuffle(built):
    _, web, ix = built
    c = ix["fields"][0]["levels"][-1]["chunks"][0]
    data = gzip.decompress((web / c["file"]).read_bytes())
    n = GRID.nlat * GRID.nlon * 2
    b = np.frombuffer(data, np.uint8).reshape(2, n)
    rg = np.ascontiguousarray(b.T).view("<i2").reshape(GRID.nlat, GRID.nlon, 2)
    q = webpack.read_chunk(web, ix, ix["fields"][0], 1, 0)
    np.testing.assert_array_equal(rg[..., 0], q[0])
    np.testing.assert_array_equal(rg[..., 1], q[1])


def test_coarse_levels_mask_mostly_missing_blocks_and_keep_periodicity(built):
    _, web, ix = built
    f = ix["fields"][0]
    assert [lv["factor"] for lv in f["levels"]] == [4, 2, 1]
    for lv in f["levels"]:
        g = RegularGrid.from_dict(lv["grid"])
        assert g.periodic_lon, lv["grid"]
    q4 = webpack.read_chunk(web, ix, f, 4, 0)
    # The 8 x 40 land block covers whole 4 x 4 blocks.
    assert (q4[:, 2:4, 25:35] == MISSING).all()
    assert (q4[:, 1, 25:35] != MISSING).all() and (q4[:, 4, 25:35] != MISSING).all()
    # An isolated missing cell (1 of 16) does not mask its block.
    assert q4[0, 20 // 4, 200 // 4] != MISSING


def test_block_mean_value_and_threshold():
    q = np.full((2, 4, 4), 100, "<i2")
    q[:, 0, :] = MISSING                                  # 4 of 16 missing: 75 % valid
    q[0, 1, 0] = 140
    out = webpack.block_mean(q, 4)
    assert out.shape == (2, 1, 1)
    assert out[0, 0, 0] == round((100 * 11 + 140) / 12)
    q[:, 1, :] = MISSING
    q[:, 2, :2] = MISSING                                 # 10 of 16 missing: masked
    assert webpack.block_mean(q, 4)[0, 0, 0] == MISSING


def test_degradation_is_measured_and_recorded(built):
    _, _, ix = built
    for lv in ix["fields"][0]["levels"]:
        if lv["factor"] == 1:
            assert "degradation" not in lv
            continue
        d = lv["degradation"]
        assert d["steps_measured"] == 3
        assert 0 < d["vector_rmse"]["mean"] < 0.2
        assert 0 <= d["coverage_lost"]["max"] < 0.2


def test_index_round_trips_through_the_validator(built):
    _, web, _ = built
    webpack.parse_web_index_bytes((web / "index.json").read_bytes())


@pytest.mark.parametrize("path,value", BAD_INDEX)
def test_bad_index_rejected(built, path, value):
    _, web, ix = built
    ix = copy.deepcopy(ix)
    obj = ix
    for k in path[:-1]:
        obj = obj[k]
    obj[path[-1]] = value
    with pytest.raises(ArtifactError):
        webpack.validate_web_index(ix)


def test_missing_native_level_rejected(built):
    _, _, ix = built
    ix = copy.deepcopy(ix)
    ix["fields"][0]["levels"] = [lv for lv in ix["fields"][0]["levels"] if lv["factor"] != 1]
    with pytest.raises(ArtifactError, match="factor 1"):
        webpack.validate_web_index(ix)


def test_tampered_chunk_rejected_before_inflating(built):
    _, web, ix = built
    f = ix["fields"][0]
    c = f["levels"][0]["chunks"][1]
    p = web / c["file"]
    blob = bytearray(p.read_bytes())
    blob[-9] ^= 0xFF
    p.write_bytes(bytes(blob))
    with pytest.raises(ArtifactError, match="checksum"):
        webpack.read_chunk(web, ix, f, f["levels"][0]["factor"], 1)


def test_derivation_refuses_a_corrupt_research_artifact(tmp_path, monkeypatch):
    d = make_artifact(tmp_path)
    m = json.loads((d / "manifest.json").read_text())
    m["fields"][0]["sha256_uncompressed"] = hashlib.sha256(b"other").hexdigest()
    (d / "manifest.json").write_text(json.dumps(m))
    with pytest.raises(ArtifactError, match="refusing"):
        webpack.build(d, log=lambda *_: None)


def test_chunks_are_deterministic(tmp_path, monkeypatch):
    monkeypatch.setattr(webpack, "FINE_GRID_CELLS", 1000)
    d = make_artifact(tmp_path)
    a = webpack.build(d, tmp_path / "w1", log=lambda *_: None).read_bytes()
    b = webpack.build(d, tmp_path / "w2", log=lambda *_: None).read_bytes()
    assert a == b
