"""The mask and the names of the world's coasts (pelagos/shore.py, scripts/build_shore.py)."""

import gzip
import json

import numpy as np
import pytest

from pelagos import shore


@pytest.fixture(scope="module")
def L():
    return shore.read()


def test_the_shipped_shore_knows_land_water_and_names(L):
    land = [(48.2, -3.0), (51.5, 0.3), (-33.9, 18.7), (28.0, 86.9), (49.93, -6.28), (-20.3, 57.5)]
    water = [(47.9, -6.2), (0, -30), (28.74, -88.37), (-40, 100), (43, 5)]
    assert all(L(a, b) for a, b in land) and not any(L(a, b) for a, b in water)
    assert "Scilly" in L.name(49.92, -6.3) and "Mauritius" in L.name(-20.3, 57.3)


def test_longitudes_wrap(L):
    la = np.array([48.2, 47.9, -16.8]); lo = np.array([-3.0, -6.2, 180.0])
    assert (L(la, lo) == L(la, lo + 360)).all() and (L(la, lo) == L(la, lo - 360)).all()


def test_a_damaged_file_is_refused(tmp_path):
    for f in ("shore.json", "shore.bin.gz"):
        (tmp_path / f).write_bytes((shore.DIR / f).read_bytes())
    shore.read(tmp_path)
    b = bytearray((tmp_path / "shore.bin.gz").read_bytes()); b[len(b) // 2] ^= 1
    (tmp_path / "shore.bin.gz").write_bytes(bytes(b))
    with pytest.raises((ValueError, OSError, gzip.BadGzipFile)):
        shore.read(tmp_path)


def test_every_coast_cell_is_land_beside_water():
    a = np.zeros((9, 12), bool); a[3:6, 4:8] = True
    c = shore.coast_cells(a)
    assert not (c & ~a).any() and not c[4, 5] and c[3, 4] and c.sum() == 10


def test_the_buoys_and_the_spill_of_the_page():
    d = json.loads((shore.DIR.parent / "adrift" / "buoys.json").read_text())
    assert len(d["buoys"]) == 852 and all(len(x) == d["steps"] for b in d["buoys"] for x in b)
    s = json.loads((shore.DIR.parent / "adrift" / "spill.json").read_text())
    r = json.loads((shore.DIR.parents[2] / "docs" / "experiments" / "adrift-oil.json").read_text())["72 h"]["overlap"]
    assert (s["days"], s["days_model_better"]) == (r["model"]["days"], r["days the model is better"])      # what the page says is what was found
    b = json.loads((shore.DIR.parents[2] / "docs" / "experiments" / "adrift-buoys.json").read_text())["test at 0.24 deg"]
    js = (shore.DIR.parents[1] / "src" / "lesson-adrift.js").read_text(); fast = next(v for k, v in b.items() if "by speed" in k)["fastest third"]
    assert f"const FAST = {b['speed_cuts_m_s'][1]:.3f};" in js and "only 83 in water as fast" in js and 0.825 <= next(v for v in fast.values() if isinstance(v, float) and v < 1) < 0.835
    assert "Of 100 real buoys, 85 ended" in js and round(100 * b["inside"]["90% region, 72 h"]["value"]) == 85
    assert [c["name"] for c in s["cases"]] == ["a good day", "a middling day", "a bad day"]
