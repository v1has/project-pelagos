"""HYCOM/DAP2 tests. Fixtures are real, tiny responses saved from tds.hycom.org on
2026-12-18 (see tests/fixtures/README.md); no network access is needed."""

from pathlib import Path

import numpy as np
import pytest

from pelagos.ocean import dap2, hycom

FIX = Path(__file__).parent / "fixtures"


def test_parse_real_int16_response():
    arrays = dap2.parse_dods((FIX / "hycom_uv3z_water_u_probe.dods").read_bytes())
    u = arrays["water_u"]
    assert u.shape == (1, 1, 2, 3) and u.dtype == np.int16
    np.testing.assert_array_equal(u[0, 0], [[765, 714, 634], [784, 766, 683]])
    ms = hycom.decode_velocity(u)
    assert ms[0, 0, 0, 0] == pytest.approx(0.765)


def test_parse_real_time_and_tau():
    arrays = dap2.parse_dods((FIX / "hycom_uv3z_time_tau_probe.dods").read_bytes())
    times = hycom.decode_times(arrays["time"])
    assert str(times[0]) == "2022-01-01T00:00:00" and str(times[-1]) == "2022-01-01T12:00:00"
    np.testing.assert_array_equal(arrays["tau"], [12, 15, 18, 21, 0])  # 12 UTC analysis


def test_truncated_and_error_responses_rejected():
    good = (FIX / "hycom_uv3z_water_u_probe.dods").read_bytes()
    with pytest.raises(dap2.DapError):
        dap2.parse_dods(good[:-4])
    with pytest.raises(dap2.DapError):
        dap2.parse_dods(good + b"\x00\x00\x00\x00")
    err = b'Error {\n code = 0;\n message = "bad";\n};\n'
    with pytest.raises(dap2.DapError):
        dap2.parse_dods(err)


def test_fill_becomes_nan():
    out = hycom.decode_velocity(np.array([hycom.FILL, 1000, -250], np.int16))
    assert np.isnan(out[0]) and out[1] == pytest.approx(1.0) and out[2] == pytest.approx(-0.25)


def test_default_subset_is_global_quarter_degree_and_periodic():
    g = hycom.Subset().grid
    assert (g.nlat, g.nlon) == (709, 1500)
    assert g.dlat == pytest.approx(0.24) and g.dlon == pytest.approx(0.24)
    assert g.lats[-1] == pytest.approx(89.92) and g.periodic_lon


def test_query_built_from_validated_integers_only():
    q = hycom.uv_query(8985, hycom.Subset())
    assert q.startswith("https://tds.hycom.org/") and "water_v.water_v%5B8985%5D%5B0%5D" in q
    with pytest.raises(ValueError):
        hycom.uv_query("8985];drop", hycom.Subset())
    with pytest.raises(ValueError):
        hycom.uv_query(hycom.NTIME, hycom.Subset())
    with pytest.raises(ValueError):
        hycom.Subset(lat_stride=0)
    with pytest.raises(ValueError):
        hycom.Subset(lat_start=10, lat_stop=5)


def test_exact_time_matching():
    axis = np.arange("2022-01-01T00", "2022-01-02T00", 3, dtype="datetime64[h]")
    assert hycom.indices_for(["2022-01-01T06", "2022-01-01T12"], axis, offset=100) == [102, 104]
    with pytest.raises(ValueError):
        hycom.indices_for(["2022-01-01T07"], axis)


def test_only_https_fetch():
    with pytest.raises(dap2.DapError):
        dap2.fetch("http://example.org/x.dods")


def test_index_window_contains_verified_indices():
    # Verified on the server: 2022-01-01T00 is index 8981, 2022-01-11T06 is 9063.
    lo, hi = hycom.index_window("2022-01-01T00", "2022-01-11T06")
    assert lo <= 8981 and 9063 <= hi and hi - lo < 120
    with pytest.raises(ValueError):
        hycom.index_window("2018-01-01T00", "2018-01-02T00")


def test_row_tiles_cover_every_row_once_in_order():
    s = hycom.Subset()
    tiles = hycom.row_tiles(s, 48)
    rows = np.concatenate([t.lat_idx for t in tiles])
    np.testing.assert_array_equal(rows, s.lat_idx)
    assert all(t.lat_stride == 6 and t.lon_stride == 3 for t in tiles)
    assert max(len(t.lat_idx) for t in tiles) <= 48


def test_tiled_fetch_assembles_bands(monkeypatch):
    s = hycom.Subset(lat_stride=25, lon_stride=12)

    def fake(time_index, tile, verbose, depth_index=0):  # rows encode their native latitude index
        r = tile.lat_idx[:, None] * np.ones(len(tile.lon_idx), np.int16)
        return r.astype(np.int16), (-r).astype(np.int16)

    monkeypatch.setattr(hycom, "_fetch_tile", fake)
    u, v = hycom.fetch_uv(100, s, rows_per_tile=7, workers=3)
    np.testing.assert_allclose(u[:, 0], s.lat_idx * hycom.SCALE, rtol=1e-6)
    np.testing.assert_allclose(v, -u)


def test_depth_is_an_exact_level_and_reaches_the_query():
    assert hycom.DEPTHS[7] == 15 and len(hycom.DEPTHS) == 40
    assert "water_u.water_u%5B8985%5D%5B7%5D" in hycom.uv_query(8985, hycom.Subset(), hycom.DEPTHS.index(15))


def test_region_covers_the_box_on_the_global_strided_spacing():
    s = hycom.Subset.region(15, 65, -85, -1)
    g = s.grid
    assert g.lats[0] <= 15 and g.lats[-1] >= 65 - 1e-9 and g.lons[0] <= 275 and g.lons[-1] >= 359 - 1e-9
    assert abs(g.dlat - 0.24) < 1e-12 and abs(g.dlon - 0.24) < 1e-12 and not g.periodic_lon
    for box in ((10, 5, -80, -10), (0, 10, -10, 10)):
        with pytest.raises(ValueError):
            hycom.Subset.region(*box)
