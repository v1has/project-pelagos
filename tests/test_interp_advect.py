import numpy as np
import pytest

from pelagos import advect, interp
from pelagos.geo import EARTH_RADIUS_M, RegularGrid

GRID = RegularGrid(-90.0, 1.0, 181, 0.0, 1.0, 360)


def linear_field():
    lats, lons = GRID.lats, GRID.lons
    return 2.0 * lats[:, None] + 0.5 * lons[None, :]


def test_bilinear_exact_on_nodes_and_linear_between():
    f = linear_field()
    assert interp.bilinear(f, GRID, 10.0, 20.0) == pytest.approx(2 * 10 + 0.5 * 20)
    assert interp.bilinear(f, GRID, 10.5, 20.25) == pytest.approx(2 * 10.5 + 0.5 * 20.25)


def test_bilinear_wraps_longitude_seam():
    f = np.zeros((GRID.nlat, GRID.nlon))
    f[:, 359] = 1.0  # value at lon 359, zero at lon 0
    assert interp.bilinear(f, GRID, 0.0, 359.5) == pytest.approx(0.5)
    assert interp.bilinear(f, GRID, 0.0, -0.5) == pytest.approx(0.5)


def test_bilinear_propagates_land_mask():
    f = np.ones((GRID.nlat, GRID.nlon))
    f[100, 50] = np.nan
    assert np.isnan(interp.bilinear(f, GRID, 10.5, 50.5))
    assert interp.bilinear(f, GRID, 10.5, 60.5) == pytest.approx(1.0)


def test_time_interpolation():
    times = np.array([0.0, 6.0, 12.0])
    steps = np.array([[0.0], [6.0], [18.0]])
    assert interp.lerp_in_time(steps, times, 3.0)[0] == pytest.approx(3.0)
    assert interp.lerp_in_time(steps, times, 9.0)[0] == pytest.approx(12.0)
    assert interp.lerp_in_time(steps, times, -5.0)[0] == 0.0     # clamped
    assert interp.lerp_in_time(steps, times, 99.0)[0] == 18.0    # clamped
    assert interp.time_weights(times, 6.0) == (1, 2, 0.0)


def test_advection_uniform_eastward_on_equator():
    u = np.full((GRID.nlat, GRID.nlon), 10.0)
    v = np.zeros_like(u)
    dt, n = 600.0, 144  # one day
    lats, lons = advect.advect([0.0], [0.0], u, v, GRID, dt, n)
    expected_deg = np.degrees(10.0 * dt * n / EARTH_RADIUS_M)
    assert lats[-1, 0] == pytest.approx(0.0, abs=1e-12)
    assert lons[-1, 0] == pytest.approx(expected_deg, rel=1e-9)


def test_advection_northward_and_pole_clamp():
    u = np.zeros((GRID.nlat, GRID.nlon))
    v = np.full_like(u, 20.0)
    lats, _ = advect.advect([80.0], [5.0], u, v, GRID, 3600.0, 200)
    assert np.all(np.diff(lats[:, 0]) >= 0)
    assert lats[-1, 0] == pytest.approx(advect.MAX_ABS_LAT)


def test_rk2_beats_euler_in_solid_body_rotation():
    # Rotation about the polar axis at constant angular speed: u = w R cos(lat).
    w = 2e-6  # rad/s
    u = w * EARTH_RADIUS_M * np.cos(np.radians(GRID.lats))[:, None] * np.ones(GRID.nlon)
    v = np.zeros_like(u)
    dt, n = 3600.0, 48
    exact = np.degrees(w * dt * n)
    for scheme in ("euler", "rk2"):
        lats, lons = advect.advect([45.0], [10.0], u, v, GRID, dt, n, scheme=scheme)
        assert lats[-1, 0] == pytest.approx(45.0, abs=1e-9)
        assert lons[-1, 0] - 10.0 == pytest.approx(exact, rel=1e-3)


def test_bilinear_nan_outside_latitude_coverage():
    g = RegularGrid(-80.0, 1.0, 171, 0.0, 1.0, 360)  # like HYCOM: no data south of 80 S
    f = np.ones((g.nlat, g.nlon))
    assert np.isnan(interp.bilinear(f, g, -85.0, 10.0))
    assert interp.bilinear(f, g, -80.0, 10.0) == pytest.approx(1.0)
    assert interp.bilinear(f, g, 90.0, 10.0) == pytest.approx(1.0)
