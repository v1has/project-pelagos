"""Water on the map that the ocean model does not contain."""

from pathlib import Path

import numpy as np
import pytest

from pelagos import layers
from pelagos.coverage import beside, gaps, map_water
from pelagos.geo import RegularGrid

WEB = Path(__file__).resolve().parents[1] / "web"


def test_gaps_are_more_than_a_cell_from_data():
    water = np.ones((7, 9), bool)
    has = np.zeros_like(water)
    has[3, 0] = True
    near = beside(has)
    assert near.sum() == 9 and near[2, 8] and near[4, 1] and not near[3, 2]      # longitude wraps
    top = np.zeros_like(water)
    top[0, 4] = True
    assert beside(top).sum() == 6                                                # latitude does not
    g = gaps(water, has)
    assert not g[near].any() and g[~near].all()
    with pytest.raises(ValueError):
        gaps(water, has[:3])


def test_map_water_agrees_with_geography():
    g = RegularGrid(-89.5, 1.0, 180, -179.5, 1.0, 360)
    w = map_water(WEB / "assets" / "basemap.bin", g)

    def at(lat, lon):
        return bool(w[round(lat + 89.5), round(lon + 179.5) % 360])
    assert at(42, 50.5) and at(0, -30) and at(43, 34) and not at(50, 100) and not at(-85, 0) and not at(20, 10)
    area = np.cos(np.radians(g.lats))[:, None] * np.ones(g.nlon)
    assert 0.69 < (w * area).sum() / area.sum() < 0.73


@pytest.mark.skipif(not (WEB / "data" / "layers" / "index.json").exists(), reason="layers not built")
def test_shipped_coverage_marks_the_caspian_and_not_the_black_sea():
    a, _, g, e = layers.read_layer(WEB / "data" / "layers", "coverage")

    def at(lat, lon):
        return a[round((lat - g.lat0) / g.dlat), round((lon - g.lon0) / g.dlon) % g.nlon]
    assert at(42, 50.5) == 1 and at(38.5, 51.5) == 1 and at(-79, -60) == 1       # Caspian, Ronne ice shelf
    assert at(43, 34) == 0 and at(57, 19) == 0 and at(0, -30) == 0 and at(50, 100) == 0
    assert e["stats"]["caspian_cells"] > 700 and e["stats"]["caspian_cells_with_data"] == 0 and e["stats"]["calm_share"] < 0.02
