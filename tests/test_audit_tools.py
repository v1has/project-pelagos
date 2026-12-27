"""The audit's own arithmetic: written anew for the audit, so it has to be right by itself (research/audit, research/geography)."""

import sys
from pathlib import Path

import numpy as np
import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "scripts"), str(ROOT / "research" / "audit"), str(ROOT / "research" / "geography"), str(ROOT / "research" / "oil")]


def test_land_cells_of_a_square_a_hole_and_a_speck():
    import pack_coast as p
    ring = lambda *q: np.array([*q, q[0]])      # noqa: E731
    R = [ring((100, 100), (200, 100), (200, 200), (100, 200)), ring((130, 130), (170, 130), (170, 170), (130, 170)), ring((301, 301), (303, 301), (303, 303))]
    a = p.cells(np.r_[0, np.cumsum([len(r) for r in R])], np.array([[*r.min(0), *r.max(0)] for r in R]), np.concatenate(R), 0, 0, 40)
    assert a[10:20, 10:20].sum() == 100 - 16 and not a[13:17, 13:17].any()       # the lake stays water
    assert a[30, 30] == 1 and a.sum() == 85                                      # an islet smaller than a cell still counts


def test_score_written_twice_says_the_same():
    pytest.importorskip("scipy"); pytest.importorskip("shapefile"); pytest.importorskip("shapely")
    import check_drift_oil as c
    import score as s
    rng = np.random.default_rng(2); la, lo = 28.7 + rng.normal(0, 0.4, 3000), -88.4 + rng.normal(0, 0.7, 3000); A = s.area()
    assert np.allclose(A, c.AREA, rtol=1e-3)
    new = s.densest(s.count(la, lo), 9000.0, A); old = c.footprint(la, lo, 9000.0)
    assert (new != old).mean() < 1e-3 and abs(s.iou(new, old, A) - 1) < 0.02
    assert s.iou(new, new, A) == 1 and s.iou(new, np.roll(new, 90, 1) & ~new, A) == 0
    assert np.allclose(s.km(s.centre(new), s.centre(np.roll(new, 2, 0))), [11.12, 0], atol=0.01)      # two cells north


def test_forecast_map_paths():
    pytest.importorskip("scipy")
    import forecast as f
    assert f.blue(f.colour("rgb(0%, 100%, 100%)")) and not f.blue(f.colour("rgb(84.3%, 76.1%, 62.0%)"))
    r = f.rings("M 0 0 L 10 0 C 1 1 2 2 10 5 L 0 5 Z M 1 1 L 2 1 L 2 2 Z", [1, 0, 0, -1, 100, 50])
    assert [len(x) for x in r] == [4, 3] and r[0][1].tolist() == [110, 50] and r[0][2].tolist() == [110, 45]
