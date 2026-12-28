"""The sea-level room (scripts/build_rise.py): between NOAA's three maps the page estimates; at them it must show exactly what NOAA drew."""

import hashlib
import json
import sys
from pathlib import Path

import numpy as np
import pytest
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import build_rise as R  # noqa: E402


@pytest.fixture(scope="module")
def rise():
    return np.asarray(Image.open(R.DIR / "rise.png").convert("RGB")).astype(int)


@pytest.fixture(scope="module")
def noaa():
    return {ft: R.rgba(f"slr_{ft}ft.png") for ft in R.LEVELS}


@pytest.mark.parametrize("ft", R.LEVELS)
def test_at_noaas_heights_the_room_shows_noaas_maps_pixel_by_pixel(rise, noaa, ft):
    a = noaa[ft]
    seen, low = a[..., 3] > 0, (a[..., :3] == R.LOW_GREEN).all(-1)
    other = (rise[..., 0] <= ft * R.PER_FOOT) != (seen & ~low)
    # The only exceptions: connected with the sea at a lower height, and "unconnected" at this one. Water that has come stays.
    before = np.any([(noaa[f][..., 3] > 0) & ~(noaa[f][..., :3] == R.LOW_GREEN).all(-1) for f in R.LEVELS if f < ft] or [np.zeros_like(low)], axis=0)
    assert np.array_equal(other, before & low) and other.sum() < 10
    # Low ground is drawn from the first height at which NOAA draws it until the sea arrives there.
    drawn = (rise[..., 1] > 0) & (rise[..., 1] <= ft) & (rise[..., 0] > ft * R.PER_FOOT)
    assert not (seen & low & ~drawn & ~other).any()
    assert (drawn & ~(seen & low)).mean() < 0.002


def test_low_confidence_is_noaas(rise):
    for i, ft in enumerate(R.LEVELS):
        c = R.rgba(f"conf_{ft}ft.png")
        assert np.array_equal((rise[..., 2] >> i & 1) == 1, (c[..., :3] == R.UNSURE).all(-1) & (c[..., 3] > 0))


def test_the_water_only_rises_and_the_estimate_between_the_maps_is_checked(rise):
    facts = json.loads((R.DIR / "rise.json").read_text(encoding="utf-8"))
    flooded = [facts["share_of_land_flooded"][str(ft)] for ft in R.LEVELS]
    assert 0 < flooded[0] < flooded[1] < flooded[2] < 0.5
    land = rise[..., 0] > 0
    for ft, share in zip(R.LEVELS, flooded):
        assert (land & (rise[..., 0] <= ft * R.PER_FOOT)).sum() / land.sum() == pytest.approx(share, abs=1e-4)
    d = facts["between_1_and_3_ft_two_maps_differ_ft"]
    assert d["mean"] < 0.4 and d["nine_in_ten_below"] < 0.6 and d["places"] > 5000
    assert max(facts["share_on_the_wrong_side"].values()) < 0.12


def test_the_file_is_what_the_script_makes():
    px, facts = R.build()
    assert np.array_equal(px, np.asarray(Image.open(R.DIR / "rise.png").convert("RGB")))
    kept = json.loads((R.DIR / "rise.json").read_text(encoding="utf-8"))
    assert kept["sha256"] == hashlib.sha256((R.DIR / "rise.png").read_bytes()).hexdigest()
    assert {k: kept[k] for k in facts} == json.loads(json.dumps(facts))


def test_a_broken_scale_of_colours_is_refused():
    a = np.zeros((1, 3, 4), int)
    a[0] = [[*R.SHALLOW, 255], [*R.OPEN, 255], [120, 30, 30, 255]]
    with pytest.raises(ValueError, match="scale"):
        R.shades({1: a})
