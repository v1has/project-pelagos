"""The scores and tables of research/oil, without its data."""

import sys
from pathlib import Path

import numpy as np
import pytest

pytest.importorskip("shapefile"); pytest.importorskip("netCDF4"); pytest.importorskip("pyproj")
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "research" / "oil"))
import ageing  # noqa: E402
import compare  # noqa: E402

c = compare.c


def test_equal_weights_give_the_old_footprint():
    rng = np.random.default_rng(1); la, lo = 28.5 + 0.4 * rng.normal(size=3000), -88.5 + 0.6 * rng.normal(size=3000)
    assert (compare.print_of(la, lo, np.ones(3000), 9000.0) == c.footprint(la, lo, 9000.0)).all()


def test_weights_move_the_footprint():
    la, lo = np.array([28.02] * 10 + [29.02]), np.array([-88.02] * 10 + [-87.02]); one = float(c.AREA[80, 0]) * 1.2
    a = compare.print_of(la, lo, np.ones(11), one); b = compare.print_of(la, lo, np.append(np.full(10, 0.01), 1.0), one)
    assert a.sum() == b.sum() == 1 and not (a & b).any()


def test_fractions_skill_score():
    a = np.zeros((c.ROWS, c.COLS), bool); a[60:80, 100:130] = True; near, far = np.roll(a, 2, 1), np.roll(a, 90, 1)
    assert compare.fss(a, a) == pytest.approx(1) and compare.fss(a, far) == pytest.approx(0) and c.iou(a, near) < compare.fss(a, near) < 1


def test_the_table_gives_back_a_steady_wind_and_never_more_than_all():
    h = np.arange(ageing.HOURS + 1.0); w = ageing.WINDS[:, None]; e, d = 0.35 * (1 - np.exp(-h * (0.02 + 0.02 * w))), 0.4 * (1 - np.exp(-h * 0.003 * w))
    tab = np.broadcast_to(np.stack([e, d], -1), (len(ageing.WARM), *e.shape, 2)); j = 3
    out = ageing.walk(tab, 15.0, np.full(ageing.HOURS, ageing.WINDS[j]))
    assert np.allclose(out[:, 0], e[j], atol=2e-3) and np.allclose(out[:, 1], d[j], atol=2e-3)
    gust = ageing.walk(tab, 12.0, 10 + 9 * np.sin(h)); assert (np.diff(gust.sum(1)) >= -1e-12).all() and gust.sum(1).max() <= 1
