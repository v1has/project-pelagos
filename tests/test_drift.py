"""The drift engine: exact answers where there are some, statistics where there are not."""

import numpy as np
import pytest

from pelagos.drift import AFLOAT, ASHORE, DEG_M, LEFT, THINGS, Doubt, Film, Thing, disc, drift, fill, normals, rank_in, uniform
from pelagos.geo import RegularGrid
from pelagos.release import distance_km, release

STILL = Thing("cork", walk=0.0)
G = RegularGrid(-60.0, 1.0, 121, 0.0, 1.0, 360)
H = np.array([0.0, 100.0])


def film(u, v, hours=H, grid=G):
    s = (len(hours), grid.nlat, grid.nlon)
    return Film(hours, grid, np.broadcast_to(np.asarray(u, float), s).copy(), np.broadcast_to(np.asarray(v, float), s).copy())


def test_steady_current_goes_the_exact_distance():
    r = drift([0.0, 40.0], [10.0, 10.0], 0, 72, film(0.5, 0.0), None, STILL)
    d = distance_km(r.lat[0], r.lon[0], r.lat[-1], r.lon[-1])
    assert d == pytest.approx(0.5 * 72 * 3.6, rel=2e-4)


def test_agrees_with_the_spherical_rk4_engine():
    """Sheared, time-varying flow, up to 2 m/s: within 0.5 km of pelagos/release.py at 900 s."""
    la, lo = np.meshgrid(G.lats, G.lons, indexing="ij")
    u = np.stack([1.2 * np.cos(np.radians(6 * la)) + 0.6 * np.sin(np.radians(8 * lo)), 1.0 + 0.8 * np.cos(np.radians(9 * lo))])
    v = np.stack([0.7 * np.sin(np.radians(7 * lo)), 0.6 * np.cos(np.radians(5 * la + 4 * lo))])
    f = Film(H, G, u, v)
    a, b = np.array([10.0, 45.0, -50.0, 0.3]), np.array([30.0, 359.6, 180.2, -120.0])
    r = drift(a, b, 5, 72, f, None, STILL)
    _, x, y = release(u, v, H, G, a, b, 5.0, 77.0)
    assert distance_km(r.lat[-1], r.lon[-1], x[-1], y[-1]).max() < 0.5


def test_wind_carries_along_and_across():
    f = Thing("t", along=(0.03, 0.03), across=0.01, walk=0.0)
    r = drift(np.zeros(400), np.full(400, 20.0), 0, 24, None, film(10.0, 0.0), f)
    km = 24 * 3.6
    assert (r.lon[-1] - 20) * DEG_M / 1000 == pytest.approx(0.3 * km * np.ones(400), rel=1e-3)
    assert set(np.round(r.lat[-1] * DEG_M / 1000 / km, 3)) == {-0.1, 0.1}
    assert 0.4 < np.mean(r.lat[-1] > 0) < 0.6


def test_walk_spreads_as_the_square_root_of_time():
    r = drift(np.zeros(20000), np.zeros(20000), 0, 48, None, None, Thing("t", walk=10.0))
    for h in (12, 48):
        s = np.sqrt(2 * 10.0 * h * 3600)
        assert np.std(r.lat[h] * DEG_M) == pytest.approx(s, rel=0.03) and np.std(r.lon[h] * DEG_M) == pytest.approx(s, rel=0.03)


def test_random_flight_has_taylors_variance():
    """Taylor (1921): var = 2 s2 T2 (t/T - 1 + exp(-t/T))."""
    d = Doubt(still=0.1, memory_h=24.0)
    r = drift(np.zeros(20000), np.zeros(20000), 0, 72, None, None, STILL, doubt=d, seed=5)
    for h in (6, 24, 72):
        T = 24 * 3600.0; x = h / 24
        assert np.var(r.lat[h] * DEG_M) == pytest.approx(2 * 0.01 * T * T * (x - 1 + np.exp(-x)), rel=0.06)


def test_doubt_grows_with_the_current():
    a, b = (np.std(drift(np.zeros(4000), np.zeros(4000), 0, 24, film(u, 0), None, STILL, doubt=Doubt(0.05, 0.3, 48)).lat[-1]) for u in (0.0, 1.0))
    assert b / a == pytest.approx(np.hypot(0.05, 0.3) / 0.05, rel=0.02)


def test_shore_keeps_what_reaches_it_and_says_when():
    land = lambda la, lo: np.asarray(lo) > 11.0
    r = drift([0.0, 0.0], [10.0, 12.0], 0, 72, film(1.0, 0.0), None, STILL, land=land)
    assert list(r.fate) == [ASHORE, ASHORE] and r.when[1] == 0
    assert r.when[0] == np.ceil(DEG_M / 3600) and r.lon[-1, 0] == r.lon[int(r.when[0]), 0]
    assert r.fate_at(10)[0] == AFLOAT and r.fate_at(40)[0] == ASHORE


def test_edge_of_a_regional_field_ends_the_track():
    g = RegularGrid(0.0, 1.0, 11, 0.0, 1.0, 11)
    r = drift([5.0], [9.5], 0, 72, film(1.0, 0.0, grid=g), None, STILL)
    assert r.fate[0] == LEFT and 0 < r.when[0] < 72 and np.isfinite(r.lon).all()


def test_backward_undoes_forward():
    f = film(np.stack([np.full((121, 360), 0.5), np.full((121, 360), -0.8)]), 0.4)
    r = drift([10.0], [50.0], 10, 48, f, None, STILL)
    b = drift(r.lat[-1], r.lon[-1], 58, 48, f, None, STILL, back=True)
    assert distance_km(b.lat[-1], b.lon[-1], 10.0, 50.0)[0] < 0.1


def test_frozen_holds_the_first_moment_and_delay_waits():
    f = film(np.stack([np.zeros((121, 360)), np.ones((121, 360))]), 0.0)
    assert drift([0.0], [0.0], 0, 48, f, None, STILL, frozen=True).lon[-1, 0] == 0
    r = drift([0.0, 0.0], [0.0, 0.0], 50, 20, film(1.0, 0.0), None, STILL, delay_h=np.array([0.0, 10.0]))
    assert r.lon[10, 1] == 0 and r.lon[20, 1] == pytest.approx(r.lon[10, 0], rel=1e-9)


def test_fill_carries_the_edge_and_no_further():
    u = np.full((9, 9), np.nan); u[:, :3] = 2.0
    a, b = fill(u, u, cells=2)
    assert np.all(a[:, :5] == 2.0) and np.isnan(a[:, 5:]).all() and np.array_equal(np.isnan(a), np.isnan(b))


def test_noise_is_uniform_normal_and_independent():
    i = np.arange(50000)
    x = uniform(7, i, 3, 1); assert abs(x.mean() - 0.5) < 0.005 and abs(x.std() - 12 ** -0.5) < 0.003
    a, b = normals(7, i, 3, 0); c, _ = normals(7, i, 4, 0); d, _ = normals(8, i, 3, 0)
    for z in (a, b, c):
        assert abs(z.mean()) < 0.02 and abs(z.std() - 1) < 0.02
    for p, q in ((a, b), (a, c), (a, d), (a[1:], a[:-1])):
        assert abs(np.corrcoef(p, q)[0, 1]) < 0.015
    # the same numbers as web/src/drift-engine.js
    assert uniform(1, np.array([0, 1, 4095]), 72, 5).round(9).tolist() == PINNED


PINNED = [0.049917603, 0.338436072, 0.372084359]


def test_region_of_a_normal_crowd_holds_its_share():
    rng = np.random.default_rng(0)
    crowd = rng.normal(0, 0.3, (2, 400)); inside = [rank_in(crowd[0], crowd[1], p) < 0.9 for p in rng.normal(0, 0.3, (600, 2))]
    assert 0.86 < np.mean(inside) < 0.94


def test_disc_is_even():
    la, lo = disc(50.0, 5.0, 10.0, 4000)
    d = distance_km(la, lo, 50.0, 5.0)
    assert d.max() < 10.05 and np.mean(d < 10 / np.sqrt(2)) == pytest.approx(0.5, abs=0.01)


def test_every_thing_names_its_source():
    assert all(t.source for t in THINGS.values())


def test_documented_transport_parameters():
    import pelagos.drift as model
    assert model.THINGS["oil"].walk == 10
    assert model.THINGS["oil"].along == (.01, .04)
    assert model.THINGS["person"].across == .0054
    assert model.THINGS["raft"].drift == (-.023, -.036)
    assert model.DOUBT == model.Doubt(.10, .45, 24)


def test_front_has_zero_cross_current_mean_and_integrated_ou_spread():
    from scripts.check_showcase_transport import front
    result = front(True, 1)
    assert result["exits"] == 0
    assert abs(result["mean_km"]) < 4 * result["se_km"]
    assert abs(result["sd_km"] / result["release_scale_sd_km"] - 1) < .035


def test_regional_longitude_roundoff_at_both_edges():
    from pelagos.drift import Film
    from pelagos.geo import RegularGrid
    grid = RegularGrid(0, 1, 2, 179, 1, 3)
    values = np.arange(6.).reshape(1, 2, 3)
    sample = Film([0], grid, values, values).at(0)
    lon = np.array([179-1e-12, -179+1e-12, 178.99, -178.99])
    np.testing.assert_allclose(sample(np.zeros(4), lon)[0], [0, 2, np.nan, np.nan])
