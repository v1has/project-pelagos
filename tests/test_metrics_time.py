import numpy as np
import pytest

from pelagos import metrics, timeutil

LATS = np.linspace(-90, 90, 181)


def test_lat_weights_mean_one_and_zero_at_poles():
    w = metrics.lat_weights(LATS)
    assert w.mean() == pytest.approx(1.0)
    assert w[0] == pytest.approx(0.0, abs=1e-12) and w[90] == w.max()


def test_rmse_constant_error_and_per_lead():
    ref = np.zeros((3, 181, 360))
    pred = ref + np.array([1.0, 2.0, 3.0])[:, None, None]
    np.testing.assert_allclose(metrics.rmse(pred, ref, LATS), [1, 2, 3])
    np.testing.assert_allclose(metrics.mae(-pred, ref, LATS), [1, 2, 3])
    np.testing.assert_allclose(metrics.bias(-pred, ref, LATS), [-1, -2, -3])


def test_rmse_is_area_weighted():
    ref = np.zeros((181, 360))
    pred = np.zeros((181, 360))
    pred[-1, :] = 100.0  # error only on the north-pole row: zero area
    assert metrics.rmse(pred, ref, LATS) == pytest.approx(0.0, abs=1e-6)
    pred2 = np.zeros((181, 360))
    pred2[90, :] = 1.0  # error on the equator row only
    assert metrics.rmse(pred2, ref, LATS) > 0


def test_nan_excluded():
    ref = np.zeros((181, 360))
    pred = np.ones((181, 360))
    pred[:10] = np.nan
    assert metrics.rmse(pred, ref, LATS) == pytest.approx(1.0)


def test_vector_rmse_and_speed():
    pu = np.full((181, 360), 3.0)
    pv = np.full((181, 360), 4.0)
    z = np.zeros((181, 360))
    assert metrics.vector_rmse(pu, pv, z, z, LATS) == pytest.approx(5.0)
    assert metrics.speed(3.0, 4.0) == 5.0
    rep = metrics.wind_report(pu[None], pv[None], z[None], z[None], LATS, [6])
    assert rep["speed_mae"][0] == pytest.approx(5.0)


def test_alignment_exact_and_interpolated():
    src = np.arange("2022-01-01T00", "2022-01-02T01", 3, dtype="datetime64[h]")
    tgt = ["2022-01-01T06:00", "2022-01-01T07:30Z"]
    a, b = timeutil.align(src, tgt)
    assert a.exact and src[a.i0] == np.datetime64("2022-01-01T06")
    assert (b.i0, b.i1) == (2, 3) and b.weight == pytest.approx(0.5)


def test_alignment_refuses_extrapolation_and_big_gaps():
    src = np.array(["2022-01-01T00", "2022-01-03T00"], dtype="datetime64[h]")
    with pytest.raises(ValueError, match="outside"):
        timeutil.align(src, ["2022-01-04T00"])
    with pytest.raises(ValueError, match="gap"):
        timeutil.align(src, ["2022-01-02T00"], max_gap_hours=24)


def test_lead_hours():
    lh = timeutil.lead_hours("2022-01-01T00:00Z", ["2022-01-01T06:00", "2022-01-11T00:00"])
    np.testing.assert_allclose(lh, [6, 240])
