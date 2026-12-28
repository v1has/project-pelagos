"""The wave model against formulas and against USGS' own file. The scores on real buoys are in research/arrivals/wave.py."""
from pathlib import Path

import numpy as np
import pytest

from pelagos import wave as w

DATA = Path(__file__).resolve().parents[1] / "data" / "arrivals" / "wave"


def test_okada_against_his_own_table():      # Okada 1985, table 2, case 2
    at = (2.0, 3.0, 4.0, 70, 3.0, 2.0)
    assert w.okada_up(*at, 1, 0) == pytest.approx(-2.747e-3, abs=1e-6)
    assert w.okada_up(*at, 0, 1) == pytest.approx(-3.564e-2, abs=1e-5)


@pytest.mark.skipif(not (DATA / "basic_inversion.param").exists(), reason="run research/arrivals/fetch.py wave")
def test_the_ground_rises_as_usgs_says():
    fault, size = w.read_fault(DATA / "basic_inversion.param"); d = np.loadtxt(DATA / "surface_deformation.disp"); up = w.lifted(d[:, 1], d[:, 0], fault, size)
    assert np.corrcoef(up, d[:, 5])[0, 1] > 0.975 and 0.93 < (up * d[:, 5]).sum() / (up**2).sum() < 1.07


def flat(depth=4000.0, n=121, spin=0.0):
    lat = np.linspace(-24, 24, n); return w.Sea(lat, 0.4, np.full((n, 240), -depth), ring=False, spin=spin)


def test_still_water_stays_still():
    s = flat(spin=w.SPIN); s.run(7200); assert not s.z.any() and not s.m.any()


def test_no_water_is_lost():
    s = flat(spin=w.SPIN); s.z[55:65, 100:110] = 1.0; area = s.cos; before = (s.z * area).sum(); s.run(4 * 3600)
    assert (s.z * area).sum() == pytest.approx(before, rel=1e-3) and np.abs(s.z).max() < 1


def test_speed_over_an_even_floor():
    """A wide hump: its crest passes two places on the equator with the square root of g times depth between them."""
    s = flat(); lon = 0.4 * (np.arange(240) - 120); d = np.degrees(np.hypot(np.radians(lon)[None], np.radians(s.lat)[:, None])); s.z[:] = np.exp(-(d / 2.5) ** 2)
    t, h = s.run(6 * 3600, [(60, 120 + 38), (60, 120 + 88)]); a, b = t[h.argmax(0)]
    assert np.radians(20) * w.R / (b - a) == pytest.approx(np.sqrt(w.G * 4000), rel=0.01)


def test_walls_send_it_back_and_land_stays_dry():
    z = np.full((41, 120), -4000.0); z[:, 80:] = 50.0; s = w.Sea(np.linspace(-8, 8, 41), 0.4, z, ring=False, spin=0); s.z[:, 40:44] = 1.0; s.run(3 * 3600)
    assert not s.z[:, 80:].any() and s.z[:, :80].any()


def test_too_long_a_step_would_blow_up():      # so the limit the class keeps is the real one
    s = flat(); s.z[60, 120] = 1.0; s2 = w.Sea(s.lat, 0.4, -s.h, ring=False, dt=1.3 * s.limit, spin=0); s2.z[60, 120] = 1.0; s.run(6 * 3600)
    with np.errstate(all="ignore"):
        s2.run(6 * 3600)
    assert np.abs(s.z).max() < 1 and not np.abs(s2.z).max() < 100
