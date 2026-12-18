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

def _valid_manifest():
    return {
        "format": "pelagos-artifact", "format_version": 1, "artifact_id": "test-artifact",
        "title": "t", "mode": "historical", "model": {"name": "m"},
        "init_time": "2022-01-01T06:00:00Z",
        "valid_times": ["2022-01-01T06:00:00Z", "2022-01-01T12:00:00Z"],
        "grid": {"lat0": -90.0, "dlat": 1.0, "nlat": 181, "lon0": 0.0, "dlon": 1.0, "nlon": 360},
        "fields": [{
            "name": "wind10m", "role": "prediction", "kind": "local_prediction", "units": "m s-1",
            "components": ["u_east", "v_north"], "file": "wind10m.prediction.i16.gz",
            "dtype": "int16-le", "compression": "gzip", "shape": [2, 2, 181, 360],
            "scale": 0.01, "offset": 0.0, "missing": -32768, "sha256_uncompressed": "a" * 64,
            "source": "s", "description": "d", "max_speed": 30.0,
        }],
        "metrics": {}, "run": {}, "attribution": ["x"], "notes": [],
    }


def test_valid_manifest_passes():
    validate_manifest(_valid_manifest())


def _mutate(path, value):
    m = _valid_manifest()
    obj = m
    for k in path[:-1]:
        obj = obj[k]
    if value is _DELETE:
        del obj[path[-1]]
    else:
        obj[path[-1]] = value
    return m


_DELETE = object()
BAD = [
    (("valid_times",), ["2022-01-01T12:00:00Z", "2022-01-01T06:00:00Z"]),   # not increasing
    (("valid_times",), ["2022-01-01T06:00:00Z", "yesterday"]),              # not ISO
    (("valid_times",), []),
    (("init_time",), "<script>"),
    (("fields", 0, "scale"), 0.0),
    (("fields", 0, "scale"), float("nan")),
    (("fields", 0, "scale"), "0.01"),
    (("fields", 0, "missing"), 0),
    (("fields", 0, "dtype"), "float64"),
    (("fields", 0, "compression"), "zstd"),
    (("fields", 0, "sha256_uncompressed"), "abc"),
    (("fields", 0, "sha256_uncompressed"), _DELETE),
    (("fields", 0, "shape"), _DELETE),
    (("fields", 0, "name"), "Wind<img>"),
    (("fields", 0, "role"), "../x"),
    (("fields", 0, "source"), "x" * 5000),
    (("fields", 0, "source"), {"html": "<b>"}),
    (("fields", 0, "tau_hours"), [0.0]),             # per-step metadata of the wrong length
    (("fields", 0, "tau_hours"), ["<img src=x onerror=alert(1)>", 0.0]),
    (("fields", 0, "max_speed"), float("inf")),
    (("title",), "t" * 1000),
    (("title",), ["not", "a", "string"]),
    (("grid", "nlat"), 1),
    (("grid", "dlat"), 0.0),
    (("grid", "nlat"), 100000),
    (("grid", "lat0"), -95.0),
    (("grid", "dlon"), float("nan")),
    (("model", "name"), "m" * 1000),
    (("attribution",), "not a list"),
    (("fields",), []),
    (("fields",), [{}]),
    (("grid",), _DELETE),
]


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
