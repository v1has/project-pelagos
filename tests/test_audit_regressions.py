"""Regression tests for the 2026-12-18 independent audit findings.

Each test reproduces one finding on the reference (Python) implementation. The
browser mirrors live in web/tests/audit-tests.js.
"""

from __future__ import annotations

import copy
import json

import numpy as np
import pytest

from pelagos import advect, geo, interp
from pelagos.artifact import ArtifactError, validate_manifest


# --------------------------------------------------------------------------------------
# Finding 2: valid samples masked at exact timestamps
# --------------------------------------------------------------------------------------

def test_exact_timestamp_ignores_zero_weight_neighbour():
    times = np.array([0.0, 6.0, 12.0, 18.0])
    # cell 1 is valid at steps 0 and 1 and missing at step 2 (e.g. wetting/drying, or a
    # gap in one source step); cell 0 is always valid.
    steps = np.array([[1.0, 2.0], [3.0, 4.0], [5.0, np.nan], [7.0, 8.0]])
    # At exactly t = 6 h the bracketing pair is (1, 2) with weight 0 on step 2:
    # the sample is step 1's value, valid.
    np.testing.assert_array_equal(interp.lerp_in_time(steps, times, 6.0), [3.0, 4.0])
    # Exactly at step 2 the cell is missing; strictly between, a missing endpoint masks it.
    assert np.isnan(interp.lerp_in_time(steps, times, 12.0)[1])
    assert np.isnan(interp.lerp_in_time(steps, times, 9.0)[1])
    assert np.isnan(interp.lerp_in_time(steps, times, 15.0)[1])
    assert interp.lerp_in_time(steps, times, 9.0)[0] == pytest.approx(4.0)


# --------------------------------------------------------------------------------------
# Finding 3: sampling outside regional longitude coverage
# --------------------------------------------------------------------------------------

REGIONAL = geo.RegularGrid(lat0=20.0, dlat=1.0, nlat=11, lon0=280.0, dlon=1.0, nlon=21)  # 80W..60W


def test_regional_grid_is_nan_outside_longitude_coverage():
    f = np.ones((REGIONAL.nlat, REGIONAL.nlon))
    lat = np.full(6, 25.0)
    lon = np.array([-81.0, -100.0, 0.0, 120.0, -59.0, -59.999])
    out = interp.bilinear(f, REGIONAL, lat, lon)
    assert np.all(np.isnan(out[:5])), out
    # Just inside the last column (within the edge tolerance) is still covered.
    assert np.isclose(interp.bilinear(f, REGIONAL, 25.0, -60.0), 1.0)
    assert np.isclose(interp.bilinear(f, REGIONAL, 25.0, -80.0), 1.0)
    assert np.isclose(interp.bilinear(f, REGIONAL, 25.0, -70.5), 1.0)


def test_global_grid_still_wraps():
    g = geo.RegularGrid(lat0=-90.0, dlat=1.0, nlat=181, lon0=0.0, dlon=1.0, nlon=360)
    f = np.tile(np.arange(360.0), (181, 1))
    assert interp.bilinear(f, g, 0.0, 359.5) == pytest.approx(179.5)  # 359 -> 0 seam blends


# --------------------------------------------------------------------------------------
# Finding 4: particles entering masked cells; high-latitude integration
# --------------------------------------------------------------------------------------

G1 = geo.RegularGrid(lat0=-90.0, dlat=1.0, nlat=181, lon0=0.0, dlon=1.0, nlon=360)


def _uniform(u, v):
    return np.full((181, 360), float(u)), np.full((181, 360), float(v))


@pytest.mark.parametrize("lat", [0.0, 45.0, 80.0, 88.0, 89.4, 89.9])
@pytest.mark.parametrize("uv", [(20.0, 0.0), (0.0, 20.0), (14.0, -14.0)])
def test_step_moves_the_great_circle_distance_at_every_latitude(lat, uv):
    u, v = _uniform(*uv)
    dt = 3000.0
    la, lo = advect.step_rk2(np.array([lat]), np.array([10.0]), u, v, G1, dt)
    d = geo.great_circle_distance_m(lat, 10.0, la[0], lo[0])
    assert d == pytest.approx(np.hypot(*uv) * dt, rel=2e-3), (lat, uv, la, lo)


def test_particle_crosses_the_pole():
    u, v = _uniform(0.0, 30.0)  # northward everywhere (the field's own convention)
    dt = 6000.0                  # 180 km: from 89N across the pole
    la, lo = advect.step_euler(np.array([89.0]), np.array([10.0]), u, v, G1, dt)
    # 111 km to the pole, 69 km beyond it on the 190 meridian.
    assert la[0] == pytest.approx(90.0 - (180e3 - 111.19e3) / 111.19e3, abs=0.02)
    assert geo.wrap_lon(lo[0] - 190.0) == pytest.approx(0.0, abs=0.5)


def test_particles_never_end_a_step_in_a_masked_cell():
    u, v = _uniform(10.0, 0.0)
    u[:, 30:40] = np.nan  # land strip 30E..39E
    v[:, 30:40] = np.nan
    lat = np.linspace(-60, 60, 50)
    lon = np.full(50, 27.0)
    tl, tn = advect.advect(lat, lon, u, v, G1, 3600.0, 200)
    vel = interp.bilinear(u, G1, tl, tn)
    alive = np.isfinite(tl)
    # Any particle that is alive sits on valid water; ones that reached land stop (NaN).
    assert np.all(np.isfinite(vel[alive]))
    assert np.isnan(tl[-1]).all(), "particles should have been stopped at the coast"
    # They stopped at the coast, not inside the land block.
    last = np.array([tn[np.isfinite(tn[:, k]), k][-1] for k in range(50)])
    assert np.all(geo.wrap_lon360(last) < 30.0)


# --------------------------------------------------------------------------------------
# Finding 5: artifact validation
# --------------------------------------------------------------------------------------

from manifest_cases import BAD, _mutate, _valid_manifest  # noqa: E402


def test_valid_manifest_passes():
    validate_manifest(_valid_manifest())


@pytest.mark.parametrize("path,value", BAD, ids=[f"{'.'.join(map(str, p))}={str(v)[:20]}" for p, v in BAD])
def test_invalid_manifest_is_rejected_with_artifact_error(path, value):
    with pytest.raises(ArtifactError):
        validate_manifest(_mutate(list(path), value))


def test_duplicate_field_rejected():
    m = _valid_manifest()
    m["fields"].append(copy.deepcopy(m["fields"][0]))
    with pytest.raises(ArtifactError):
        validate_manifest(m)


def test_manifest_with_nan_literal_rejected():
    # json.loads accepts NaN/Infinity by default; the loader must not.
    from pelagos.artifact import parse_manifest_bytes
    raw = json.dumps(_valid_manifest()).replace('"max_speed": 30.0', '"max_speed": NaN').encode()
    with pytest.raises(ArtifactError):
        parse_manifest_bytes(raw)
    with pytest.raises(ArtifactError):
        parse_manifest_bytes(b"{" * 10 + b"x" * (300 * 1024))  # oversized


# --------------------------------------------------------------------------------------
# Findings from the external audits (Sol: codex/pelagos-research-audit; Gemini:
# exp/observatory-prototypes), reproduced here.
# --------------------------------------------------------------------------------------

def test_regional_grid_across_the_antimeridian():
    # 170E .. 170W (lon0 170, 21 columns): -175 is inside, 160E and 160W are outside.
    g = geo.RegularGrid(lat0=0.0, dlat=1.0, nlat=5, lon0=170.0, dlon=1.0, nlon=21)
    f = np.tile(np.arange(21.0), (5, 1))
    assert interp.bilinear(f, g, 2.0, -175.0) == pytest.approx(15.0)
    assert interp.bilinear(f, g, 2.0, 180.0) == pytest.approx(10.0)
    assert np.isnan(interp.bilinear(f, g, 2.0, 160.0))
    assert np.isnan(interp.bilinear(f, g, 2.0, -160.0))


def test_constant_bearing_step_at_80n_converges_to_the_rhumb_line():
    """Sol's case: u = v = 10 m/s everywhere, 7200 s from 80 N 0 E. The exact path is a
    rhumb line ending at 80.64751 N, 3.85382 E. The old lat/lon RK2 ended 2.25 km away
    (3.72931 E). The great-circle RK2 must be within 50 m in one step and converge at
    second order."""
    g = geo.RegularGrid(-90.0, 1.0, 181, 0.0, 1.0, 360)
    u = np.full((181, 360), 10.0)
    phi1 = np.radians(80.0)
    phi2 = phi1 + np.hypot(10, 10) * 7200 * np.cos(np.pi / 4) / geo.EARTH_RADIUS_M
    psi = lambda p: np.log(np.tan(np.pi / 4 + p / 2))  # noqa: E731
    exact = (np.degrees(phi2), np.degrees(psi(phi2) - psi(phi1)))
    errs = []
    for n in (1, 2, 4, 8):
        la, lo = advect.advect(np.array([80.0]), np.array([0.0]), u, u, g, 7200.0 / n, n, "rk2")
        la, lo = float(np.ravel(la)[-1]), float(np.ravel(lo)[-1])
        dy = np.radians(la - exact[0]); dx = np.radians(lo - exact[1]) * np.cos(phi2)
        errs.append(geo.EARTH_RADIUS_M * np.hypot(dx, dy))
    assert errs[0] < 50.0, errs
    for a, b in zip(errs, errs[1:]):
        assert 3.0 < a / b < 5.0, errs   # halving the step quarters the error


def test_field_larger_than_the_byte_ceiling_is_rejected():
    m = _valid_manifest()
    m["grid"] = {"lat0": -90.0, "dlat": 0.045, "nlat": 4000, "lon0": 0.0, "dlon": 0.09, "nlon": 4000}
    m["valid_times"] = [f"2022-01-01T{h:02d}:00:00Z" for h in range(9)]
    for f in m["fields"]:
        f["shape"] = [9, 2, 4000, 4000]
        f.pop("tau_hours", None)
    with pytest.raises(ArtifactError, match="too large"):
        validate_manifest(m)


def test_iso_formatter_still_formats_after_the_validator_was_added():
    """Regression: the manifest validator's ISO parser once shadowed artifact._iso, so
    artifact.iso() (used by the GraphCast runner and the HYCOM fetcher) raised."""
    from pelagos.artifact import iso
    assert iso(np.datetime64("2022-01-01T06")) == "2022-01-01T06:00:00Z"
    assert iso("2022-01-11T06:00:00") == "2022-01-11T06:00:00Z"
