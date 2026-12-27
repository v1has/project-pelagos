"""Static layers: round trip, pinned bytes, and an index that rejects everything unexpected."""

import json
from pathlib import Path

import numpy as np
import pytest

from layer_cases import BAD, GRID, make_layers, mutate
from pelagos import layers
from pelagos.artifact import ArtifactError

SHIPPED = Path(__file__).resolve().parents[1] / "web" / "data" / "layers"


@pytest.fixture()
def folder(tmp_path):
    ix = make_layers(tmp_path)
    (tmp_path / "index.json").write_text(json.dumps(ix))
    return tmp_path, ix


def test_round_trip_keeps_values_and_missing_cells(folder):
    d, ix = folder
    layers.validate_index(ix)
    a, b, g, _ = layers.read_layer(d, "ground")
    assert g == GRID
    lat, lon = np.meshgrid(GRID.lats, GRID.lons, indexing="ij")
    assert np.abs(a - (4000 * np.sin(np.radians(2 * lat)) * np.cos(np.radians(lon)) - 1000)).max() <= 5.0 + 1e-9
    assert np.abs(b - 60 * np.cos(np.radians(3 * lon)) * np.cos(np.radians(lat))).max() <= 0.025 + 1e-9
    c, z, _, _ = layers.read_layer(d, "height")
    assert np.isnan(c[10:14, 20:28]).all() and np.isnan(z[10:14, 20:28]).all() and np.isfinite(c).sum() == c.size - 32


def test_altered_file_is_refused(folder):
    d, _ = folder
    p = d / "ground.L1.bin.gz"
    raw = bytearray(p.read_bytes())
    raw[len(raw) // 2] ^= 1
    p.write_bytes(raw)
    with pytest.raises(ArtifactError):
        layers.read_layer(d, "ground")


def test_values_outside_the_scale_are_an_error(tmp_path):
    with pytest.raises(ValueError):
        layers.quantize(np.array([4e5]), 10.0)


@pytest.mark.parametrize("path,value", BAD, ids=lambda x: str(x)[:40])
def test_invalid_index_is_refused(folder, path, value):
    with pytest.raises(ArtifactError):
        layers.validate_index(mutate(folder[1], path, value))


@pytest.mark.skipif(not (SHIPPED / "index.json").exists(), reason="layers not built")
def test_shipped_layers():
    """The files a visitor gets: complete, small, physically sane, and consistent with their stats."""
    ix = layers.parse_index_bytes((SHIPPED / "index.json").read_bytes())
    assert [la["name"] for la in ix["layers"]] == ["ground", "height", "push", "stretch", "coverage", "reach"]
    assert sum(lv["bytes"] for la in ix["layers"] for lv in la["levels"]) < 8e6
    z, n, g, e = layers.read_layer(SHIPPED, "ground")
    for lv in e["levels"]:
        layers.read_layer(SHIPPED, "ground", lv["factor"])

    def at(f, lat, lon):
        return f[round((lat - g.lat0) / g.dlat), round((lon - g.lon0) / g.dlon) % g.nlon]
    assert at(z, 11.3, 142.2) < -9000 and at(z, 28.0, 86.9) > 4500          # Mariana Trench, Himalaya
    assert -107 < np.nanmin(n) < -105 and 80 < np.nanmax(n) < 90              # EGM2008
    assert at(n, 4.7, 78.8) < -100                                           # the low south of India
    assert 0.68 < ((z < 0) * np.cos(np.radians(g.lats))[:, None]).sum() / (np.cos(np.radians(g.lats)).sum() * g.nlon) < 0.73
    eta, _, _, e = layers.read_layer(SHIPPED, "height")
    assert -3 < np.nanmin(eta) < -1 and 0.8 < np.nanmax(eta) < 2.5 and 0.7 < e["stats"]["geostrophic_share_fast"] < 0.85
    p, fb, _, e = layers.read_layer(SHIPPED, "push")
    assert np.nanmax(fb) <= 0.05                     # never positive: by construction (airsea.py)
    assert e["stats"]["relative_tw"] < e["stats"]["still_sea_tw"]
    f, b, _, _ = layers.read_layer(SHIPPED, "stretch")
    assert np.isfinite(f).mean() > 0.4 and np.nanpercentile(f, 50) > 0
    chance, hours, g, e = layers.read_layer(SHIPPED, "reach")                # scripts/build_reach.py
    assert e["stats"]["hours"] == 72 and np.nanmin(chance) >= 0 and 90 < np.nanmax(chance) <= 100
    assert np.nanmax(hours) <= 72 and np.isfinite(chance).sum() == e["stats"]["cells"]
    assert not at(chance, 30, -40) > 0 and at(chance, 49.75, -6.5) > 10      # mid-Atlantic; next to the Isles of Scilly


@pytest.mark.skipif(not (SHIPPED / "quakes.json").exists(), reason="layers not built")
def test_shipped_quakes():
    d = json.loads((SHIPPED / "quakes.json").read_text())
    e = np.array(d["events"])
    assert d["columns"] == ["lat", "lon", "depth_km", "magnitude"] and 200 < len(e) < 2000
    assert np.abs(e[:, 0]).max() <= 90 and np.abs(e[:, 1]).max() <= 180 and e[:, 2].min() >= 0 and e[:, 2].max() < 700 and e[:, 3].min() >= 4.5
