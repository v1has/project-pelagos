from pathlib import Path

import pytest

from pelagos.forecast import assets
from pelagos.forecast.graphcast_runner import dataset_for_steps, load_config

ROOT = Path(__file__).resolve().parents[1]
CFG = ROOT / "configs" / "graphcast_small_era5_2022-01-01.toml"
DS = "graphcast/dataset/source-era5_date-2022-01-01_res-1.0_levels-13_steps-40.nc"


@pytest.mark.parametrize("steps,suffix", [(1, "01"), (2, "04"), (4, "04"), (5, "12"),
                                          (20, "20"), (21, "40"), (40, "40")])
def test_smallest_sufficient_example_file(steps, suffix):
    assert dataset_for_steps(DS, steps).endswith(f"_steps-{suffix}.nc")


def test_shipped_config_is_valid():
    cfg = load_config(CFG)
    assert cfg["rollout"]["steps"] == 40 and cfg["mode"] == "historical"
    assert "06 UTC" in cfg["title"]  # verified initialisation time of the example


@pytest.mark.parametrize("steps", [0, 41, -3])
def test_steps_out_of_range_rejected(tmp_path, steps):
    text = CFG.read_text(encoding="utf-8").replace("steps = 40", f"steps = {steps}")
    p = tmp_path / "c.toml"
    p.write_text(text, encoding="utf-8")
    with pytest.raises(ValueError):
        load_config(p)


@pytest.mark.parametrize("obj", ["other/thing.nc", "graphcast/params/../../x",
                                 "graphcast/private/x.npz"])
def test_asset_fetch_refuses_unexpected_objects(obj):
    with pytest.raises(ValueError):
        assets._check_object(obj)


def test_commit_recorded_from_archive_env(tmp_path, monkeypatch):
    from pelagos.forecast.graphcast_runner import _git_commit
    sha = "a" * 64
    monkeypatch.setenv("PELAGOS_SOURCE_COMMIT", sha)
    assert _git_commit(tmp_path) == sha + "+archive"
    monkeypatch.setenv("PELAGOS_SOURCE_COMMIT", "not-a-sha; rm -rf /")
    assert _git_commit(tmp_path) is None
