"""Vorticity against flows whose answer is known exactly."""

import numpy as np

from pelagos.diagnostics import OMEGA, relative_vorticity, rossby_number
from pelagos.geo import EARTH_RADIUS_M, RegularGrid

G = RegularGrid(-90.0, 0.5, 361, 0.0, 0.5, 720)


def grids():
    return np.meshgrid(G.lats, G.lons, indexing="ij")


def test_solid_body_rotation_has_twice_its_spin_times_sin_lat():
    la, _ = grids()
    w = 1e-5
    z = relative_vorticity(w * EARTH_RADIUS_M * np.cos(np.radians(la)), np.zeros_like(la), G)
    inner = np.abs(la) < 80
    assert np.allclose(z[inner], 2 * w * np.sin(np.radians(la))[inner], atol=2e-9)


def test_a_gradient_flow_has_no_vorticity():
    la, lo = np.radians(grids())
    # velocity potential cos^2(lat) sin(2 lon)
    u, v = 2 * np.cos(la) * np.cos(2 * lo) * 1e1, -2 * np.cos(la) * np.sin(la) * np.sin(2 * lo) * 1e1
    z = relative_vorticity(u, v, G)
    assert np.nanmax(np.abs(z[40:-40])) < 1e-3 * 20 / EARTH_RADIUS_M


def test_cyclonic_is_positive_in_both_hemispheres_and_the_equator_is_masked():
    la, _ = grids()
    w = 1e-6   # turns with the planet: cyclonic everywhere
    r = rossby_number(relative_vorticity(w * EARTH_RADIUS_M * np.cos(np.radians(la)), np.zeros_like(la), G), G.lats)
    mid = (np.abs(la) >= 5) & (np.abs(la) < 80)
    assert np.allclose(r[mid], w / OMEGA, rtol=1e-3)
    assert np.all(np.isnan(r[np.abs(la) < 5]))


def test_missing_cells_and_regional_edges_are_not_filled():
    g = RegularGrid(20.0, 1.0, 11, 280.0, 1.0, 21)
    u, v = np.ones((11, 21)), np.ones((11, 21))
    u[5, 5] = v[5, 5] = np.nan
    z = relative_vorticity(u, v, g)
    for r, c in ((5, 5), (4, 5), (6, 5), (5, 4), (5, 6)):
        assert np.isnan(z[r, c])
    assert np.isnan(z[[0, -1]]).all() and np.isnan(z[:, [0, -1]]).all() and np.isfinite(z[3, 10])
