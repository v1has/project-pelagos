import numpy as np
import pytest

from pelagos import geo


def test_known_points():
    np.testing.assert_allclose(geo.latlon_to_xyz(0, 0), [1, 0, 0], atol=1e-12)
    np.testing.assert_allclose(geo.latlon_to_xyz(90, 123), [0, 1, 0], atol=1e-12)
    np.testing.assert_allclose(geo.latlon_to_xyz(0, -90), [0, 0, 1], atol=1e-12)
    np.testing.assert_allclose(geo.latlon_to_xyz(0, 90), [0, 0, -1], atol=1e-12)


def test_roundtrip_random_points():
    rng = np.random.default_rng(0)
    lat = rng.uniform(-89.9, 89.9, 1000)
    lon = rng.uniform(-180, 180, 1000)
    lat2, lon2 = geo.xyz_to_latlon(geo.latlon_to_xyz(lat, lon) * 3.7)
    np.testing.assert_allclose(lat2, lat, atol=1e-9)
    np.testing.assert_allclose(geo.wrap_lon(lon2 - lon), 0, atol=1e-9)


@pytest.mark.parametrize("lon,expect", [(180, -180), (-180, -180), (359, -1), (721, 1), (-190, 170)])
def test_wrap_lon(lon, expect):
    assert geo.wrap_lon(lon) == pytest.approx(expect)


def test_great_circle_quarter_meridian():
    d = geo.great_circle_distance_m(0, 0, 90, 0)
    assert d == pytest.approx(np.pi / 2 * geo.EARTH_RADIUS_M)


def test_grid_from_coords_and_index():
    lats = np.linspace(-90, 90, 181)
    lons = np.arange(0, 360, 1.0)
    g = geo.RegularGrid.from_coords(lats, lons)
    assert g.periodic_lon and g.nlat == 181
    row, col = g.fractional_index(0.0, -1.0)
    assert row == pytest.approx(90) and col == pytest.approx(359)
    assert geo.RegularGrid.from_dict(g.to_dict()) == g


def test_irregular_grid_rejected():
    with pytest.raises(ValueError):
        geo.RegularGrid.from_coords([0, 1, 3], [0, 1, 2])


def test_tangent_vectors_are_tangent_and_oriented():
    lat, lon = 30.0, 40.0
    p = geo.latlon_to_xyz(lat, lon)
    east = geo.local_velocity_to_xyz(lat, lon, 1.0, 0.0)
    north = geo.local_velocity_to_xyz(lat, lon, 0.0, 1.0)
    assert abs(np.dot(p, east)) < 1e-12 and abs(np.dot(p, north)) < 1e-12
    # Moving a little north increases latitude; a little east increases longitude.
    lat2, _ = geo.xyz_to_latlon(p + 1e-6 * north)
    _, lon2 = geo.xyz_to_latlon(p + 1e-6 * east)
    assert lat2 > lat and lon2 > lon
