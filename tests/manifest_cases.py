"""Manifest validation cases shared by tests/test_audit_regressions.py and
scripts/make_js_fixtures.py (which must not depend on pytest)."""

from __future__ import annotations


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
