"""Web-derivative cases shared by tests/test_webpack.py and scripts/make_js_fixtures.py
(no pytest dependency)."""

from __future__ import annotations

import numpy as np

from pelagos.artifact import ArtifactWriter, FieldSpec, Manifest
from pelagos.geo import RegularGrid
from pelagos.provenance import DataKind, RunMode

GRID = RegularGrid(-80.0, 1.0, 41, 0.0, 1.0, 360)   # global in longitude, regional in latitude


def make_artifact(tmp_path, nt=3):
    rng = np.random.default_rng(3)
    lat = GRID.lat0 + GRID.dlat * np.arange(GRID.nlat)
    lon = GRID.lon0 + GRID.dlon * np.arange(GRID.nlon)
    u = np.cos(np.radians(lon))[None, None, :] * np.ones((nt, GRID.nlat, 1)) + rng.normal(0, 0.05, (nt, GRID.nlat, GRID.nlon))
    v = np.sin(np.radians(2 * lat))[None, :, None] * np.ones((nt, 1, GRID.nlon))
    u[:, 8:16, 100:140] = np.nan        # "land": whole 4 x 4 blocks at coarse rows 2-3, cols 25-34
    v[:, 8:16, 100:140] = np.nan
    u[:, 20, 200] = np.nan              # an isolated missing cell
    v[:, 20, 200] = np.nan
    w = ArtifactWriter(tmp_path, "web-test")
    w.add_vector_field(FieldSpec("current_surface", "external", DataKind.ANALYSIS, "m s-1", 0.001,
                                 source="unit test", extra={"tau_hours": [0.0, 6.0, 12.0][:nt]}),
                       u.astype(np.float32), v.astype(np.float32))
    times = [f"2022-01-01T{6 * i:02d}:00:00Z" for i in range(nt)]
    w.finish(Manifest("web-test", "t", RunMode.HISTORICAL, {"name": "x"}, times[0], times, GRID))
    return tmp_path / "web-test"


BAD_INDEX = [
    (("format_version",), 2),
    (("encoding", "filter"), "none"),
    (("derived_from", "manifest_sha256"), "x"),
    (("fields", 0, "levels", 0, "factor"), 3),                        # grid no longer matches
    (("fields", 0, "levels", 0, "chunks", 0, "file"), "../../etc/passwd"),
    (("fields", 0, "levels", 0, "chunks", 0, "file"), "current_surface.external.L4.0001.bin.gz"),
    (("fields", 0, "levels", 0, "chunks", 0, "bytes"), 10 ** 12),
    (("fields", 0, "levels", 0, "chunks", 0, "sha256"), "A" * 64),
    (("fields", 0, "levels", 0, "chunks", 0, "extra"), 1),
    (("fields", 0, "levels", 0, "evil"), "<img onerror>"),
    (("fields", 0, "file"), "current_surface.external.i16.gz"),
    (("fields", 0, "source"), "x" * 5000),
    (("fields", 0, "tau_hours"), [0.0]),
    (("title",), {"nested": "object"}),
    (("valid_times",), ["2022-01-01T06:00:00Z", "2022-01-01T00:00:00Z", "2022-01-01T12:00:00Z"]),
]
