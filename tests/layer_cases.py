"""Layer-index cases shared by tests/test_layers.py and scripts/make_js_fixtures.py (no pytest)."""

from __future__ import annotations

import numpy as np

from pelagos import layers
from pelagos.geo import RegularGrid

GRID = RegularGrid(-90.0, 5.0, 37, -180.0, 5.0, 72)


def make_layers(out) -> dict:
    """Two small layers with a patch of missing cells and different scales per channel."""
    lat, lon = np.meshgrid(GRID.lats, GRID.lons, indexing="ij")
    a = 4000 * np.sin(np.radians(2 * lat)) * np.cos(np.radians(lon)) - 1000
    b = 60 * np.cos(np.radians(3 * lon)) * np.cos(np.radians(lat))
    c = a / 3000
    c[10:14, 20:28] = np.nan
    common = dict(kind="derived", title="T", source="unit test", note="N", units=("m", "m"), stats={"max_m": 1.5})
    made = [layers.write_layer(out, "ground", GRID, a, b, (10.0, 0.05), (3, 1), valid=[], names=("elevation", "geoid"), **common),
            layers.write_layer(out, "height", GRID, c, 0 * c, (0.002, 1.0), valid=["2022-01-05T12:00:00Z"], names=("eta", "unused"), **common)]
    return {"format": layers.FORMAT, "format_version": layers.VERSION, "layers": made}


DELETE = object()
BAD = [
    (("format",), "pelagos-web"),
    (("format_version",), 2),
    (("format_version",), True),
    (("extra",), 1),
    (("layers",), []),
    (("layers",), {"0": 1}),
    (("layers", 0, "name"), "../x"),
    (("layers", 1, "name"), "ground"),
    (("layers", 0, "kind"), "truth"),
    (("layers", 0, "kind"), ["derived"]),
    (("layers", 0, "note"), "  "),
    (("layers", 0, "source"), "x" * 601),
    (("layers", 0, "source"), DELETE),
    (("layers", 0, "evil"), "<img onerror>"),
    (("layers", 0, "valid"), ["2022-01-05"]),
    (("layers", 0, "valid"), ["2022-01-05T12:00:00Z"] * 3),
    (("layers", 0, "stats"), [1]),
    (("layers", 0, "stats", "max_m"), "1.5"),
    (("layers", 0, "channels", 0, "scale"), 0),
    (("layers", 0, "channels", 0, "scale"), "10"),
    (("layers", 0, "channels", 0, "units"), "u" * 31),
    (("layers", 0, "channels"), [{"name": "a", "units": "m", "scale": 1}]),
    (("layers", 0, "levels"), []),
    (("layers", 0, "levels", 0, "factor"), 4),
    (("layers", 0, "levels", 0, "factor"), 1),
    (("layers", 0, "levels", 0, "file"), "../../etc/passwd"),
    (("layers", 0, "levels", 0, "file"), "ground.L1.bin.gz"),
    (("layers", 0, "levels", 0, "bytes"), 10 ** 9),
    (("layers", 0, "levels", 0, "bytes"), 1.5),
    (("layers", 0, "levels", 0, "sha256"), "A" * 64),
    (("layers", 0, "levels", 0, "grid", "dlat"), 10.0),
    (("layers", 0, "levels", 1, "grid", "nlat"), 10 ** 7),
]


def mutate(ix, path, value):
    import copy
    m = copy.deepcopy(ix)
    o = m
    for k in path[:-1]:
        o = o[k]
    if value is DELETE:
        del o[path[-1]]
    else:
        o[path[-1]] = value
    return m
