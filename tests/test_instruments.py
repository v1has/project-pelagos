"""Physics behind the instruments: geostrophy, wind power, stretching."""

import numpy as np
import pytest

from pelagos.airsea import drag_coefficient, wind_power, wind_stress
from pelagos.diagnostics import OMEGA, geostrophic_velocity
from pelagos.geo import EARTH_RADIUS_M, RegularGrid
from pelagos.release import distance_km, release
from pelagos.stretching import ftle


def test_geostrophic_flow_follows_the_hillside():
    g = RegularGrid(20.0, 0.5, 41, -180.0, 0.5, 720)
    eta = (1e-6 * EARTH_RADIUS_M * np.radians(g.lats - 30))[:, None] * np.ones((1, g.nlon))     # up to the north
    u, v = geostrophic_velocity(eta, g)
    k = int(np.argmin(abs(g.lats - 30)))
    assert np.allclose(u[k], -9.81 / OMEGA * 1e-6, rtol=1e-6)       # f = OMEGA at 30 N: westward, high ground on the right
    assert np.allclose(v[k], 0, atol=1e-12)
    # A round hill in the north is circled clockwise: northward on its west side.
    lat, lon = np.meshgrid(g.lats, g.lons, indexing="ij")
    u, v = geostrophic_velocity(np.exp(-((lat - 30) ** 2 + lon ** 2) / 4), g)
    west = int(np.argmin(abs(g.lons + 2)))
    assert v[k, west] > 0 and abs(u[k, west]) < 0.02 * v[k, west]


def test_geostrophic_velocity_has_gaps_where_it_is_undefined():
    g = RegularGrid(-10.0, 1.0, 21, -180.0, 1.0, 360)
    eta = np.zeros((g.nlat, g.nlon))
    eta[3, 50] = np.nan
    u, _ = geostrophic_velocity(eta, g)
    assert np.isnan(u[abs(g.lats) < 5]).all() and np.isnan(u[[0, -1]]).all()
    assert np.isnan([u[3, 49], u[3, 50], u[3, 51], u[2, 50], u[4, 50]]).all() and u[3, 48] == 0


def test_moving_water_never_receives_more_power_than_the_still_sea_formula_gives():
    rng = np.random.default_rng(0)
    w, o = rng.normal(0, 9, (2, 20000)), rng.normal(0, 0.8, (2, 20000))
    rel, rest = wind_power(*w, *o)
    assert (rel - rest <= 1e-12).all()
    assert wind_power(10, 0, 0, 0) == (0, 0)


def test_wind_stress_values():
    assert drag_coefficient(5.0) == 1.2e-3 and drag_coefficient(20.0) == pytest.approx(1.79e-3)
    assert wind_stress(10.0, 0.0)[0] == pytest.approx(0.147)
    rel, rest = wind_power(10.0, 0.0, 1.0, 0.0)
    assert rest == pytest.approx(0.147) and rel == pytest.approx(1.225 * 1.2e-3 * 81)


@pytest.fixture(scope="module")
def strain():
    g = RegularGrid(-20.0, 0.5, 81, -20.0, 0.5, 81)
    lat, lon = np.meshgrid(g.lats, g.lons, indexing="ij")
    a = 0.4 / 86400
    u = a * EARTH_RADIUS_M * np.radians(lon) * np.cos(np.radians(lat))
    v = -a * EARTH_RADIUS_M * np.radians(lat)
    return g, np.stack([u, u]), np.stack([v, v])


@pytest.mark.parametrize("t0,t1", [(0.0, 48.0), (48.0, 0.0)])
def test_ftle_of_pure_strain_is_the_strain_rate_both_ways(strain, t0, t1):
    g, u, v = strain
    at = RegularGrid(-3.0, 0.5, 13, -3.0, 0.5, 13)
    assert ftle(u, v, [0.0, 48.0], g, at, t0, t1)[6, 6] == pytest.approx(0.4, rel=0.02)


def test_ftle_of_rigid_rotation_is_zero():
    g = RegularGrid(-60.0, 2.0, 61, -180.0, 2.0, 180)
    u = np.broadcast_to(0.5 * np.cos(np.radians(g.lats))[:, None], (2, 61, 180))
    out = ftle(u, np.zeros_like(u), [0.0, 48.0], g, RegularGrid(-20.0, 4.0, 11, -20.0, 4.0, 11), 0.0, 48.0)
    assert np.nanmax(abs(out)) < 2e-3


def test_ftle_matches_two_drops_let_go_side_by_side(strain):
    """The number means what the caption says: neighbours part by exp(ftle * days)."""
    g, u, v = strain
    _, la, lo = release(u, v, [0.0, 48.0], g, [0.0, 0.0], [1.0, 1.1], 0.0, 48.0, out_every_h=48.0)
    grow = distance_km(la[-1, 0], lo[-1, 0], la[-1, 1], lo[-1, 1]) / distance_km(0, 1.0, 0, 1.1)
    assert np.log(grow) / 2 == pytest.approx(0.4, rel=0.02)


def test_ftle_in_isotropic_contraction_is_negative(strain):
    g, u, v = strain
    at = RegularGrid(-3, .5, 13, -3, .5, 13)
    assert ftle(-u, v, [0, 48], g, at, 0, 48)[6, 6] == pytest.approx(-.4, rel=.02)
