"""Adversarial regression tests from the independent technical audit."""

from __future__ import annotations

import numpy as np
import pytest

from pelagos import interp
from pelagos.artifact import ArtifactError, validate_manifest
from pelagos.geo import RegularGrid


def test_non_periodic_regional_grid_returns_nan_outside_longitude():
    g = RegularGrid(lat0=20.0, dlat=1.0, nlat=11, lon0=-80.0, dlon=1.0, nlon=21)  # 20..30N, 80W..60W
    f = np.ones((g.nlat, g.nlon))
    assert interp.bilinear(f, g, 25.0, -70.0) == pytest.approx(1.0)
    assert interp.bilinear(f, g, 25.0, -80.0) == pytest.approx(1.0)
    assert interp.bilinear(f, g, 25.0, -60.0) == pytest.approx(1.0)
    assert np.isnan(interp.bilinear(f, g, 25.0, -81.0))
    assert np.isnan(interp.bilinear(f, g, 25.0, -59.0))
    assert np.isnan(interp.bilinear(f, g, 25.0, 120.0))


def test_manifest_rejects_empty_times_and_degenerate_grid():
    base = {
        "format": "pelagos-artifact",
        "format_version": 1,
        "artifact_id": "abc-test",
        "mode": "historical",
        "valid_times": ["2022-01-01T12:00:00Z"],
        "grid": {"lat0": -90, "dlat": 1, "nlat": 3, "lon0": 0, "dlon": 1, "nlon": 4},
        "fields": [{"kind": "local_prediction", "file": "w.prediction.i16.gz", "shape": [1, 2, 3, 4]}],
    }
    validate_manifest(base)
    for key, val in [("valid_times", []), ("grid", {"lat0": 0, "dlat": 1, "nlat": 1, "lon0": 0, "dlon": 1, "nlon": 4}),
                     ("grid", {"lat0": 0, "dlat": 0, "nlat": 3, "lon0": 0, "dlon": 1, "nlon": 4})]:
        m = {**base, key: val}
        with pytest.raises(ArtifactError):
            validate_manifest(m)
