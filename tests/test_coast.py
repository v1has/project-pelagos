"""The fine coast (pelagos/coast.py, scripts/build_coast.py): what is drawn is what things land on."""

import json

import numpy as np
import pytest
from coast_cases import PLACES, ways

from pelagos import coast, shore
from pelagos.drift import ashore


@pytest.fixture(scope="module")
def C():
    return coast.read()


def test_the_file_is_small_and_whole(C):
    d = json.loads((coast.DIR / "coast.json").read_text())
    assert d["bytes"] < 1_000_000 and d["rings"] == len(C.off) - 1 and all((C.xy[a] == C.xy[b - 1]).all() for a, b in zip(C.off[:-1], C.off[1:]))
    assert (np.abs(C.xy[:, 0]) <= 180_000).all() and (np.abs(C.xy[:, 1]) <= 90_000).all() and "naturalearthdata" in json.dumps(d["sources"])


def test_a_damaged_file_is_refused(tmp_path):
    for f in ("coast.json", "coast.bin.gz"):
        (tmp_path / f).write_bytes((coast.DIR / f).read_bytes())
    coast.read(tmp_path); b = bytearray((tmp_path / "coast.bin.gz").read_bytes()); b[len(b) // 2] ^= 1; (tmp_path / "coast.bin.gz").write_bytes(bytes(b))
    with pytest.raises(ValueError):
        coast.read(tmp_path)


def test_known_islands_and_straits(C):
    s = shore.read(); w = coast.Window(C, 37.4, 25.2, s)
    assert w(np.array([37.05]), np.array([25.48]))[0] and not w(np.array([37.10]), np.array([25.33]))[0]                 # Naxos, and the strait to Paros
    o = coast.Window(C, 55.8, 12.6, s); assert not o(np.array([55.90]), np.array([12.69]))[0] and o(np.array([55.9]), np.array([12.71 + 0.2]))[0]      # the Oresund and Sweden
    f = coast.Window(C, -17.2, 179.8, s); a = f(np.array([-16.85, -16.85]), np.array([179.99, -179.99])); assert a[0] and a[1]                             # Taveuni, on both sides of the date line


def test_a_window_does_not_depend_on_where_it_begins(C):
    a, b = coast.cells(C, 3400, 2300, 900), coast.cells(C, 3550, 2400, 700); assert (a[150:850, 100:800] == b).all()
    a, b = coast.cells(C, -1900, 17700, 600), coast.cells(C, -1900, 17700 - 36000, 600); assert (a == b).all()               # the same place named in two ways


@pytest.mark.parametrize("name", PLACES)
def test_nothing_ends_on_drawn_land_and_nothing_lands_on_drawn_sea(C, name):
    w = coast.Window(C, *PLACES[name], shore.read()); x = ways(PLACES[name], 4000); wet = ~w(x[0], x[1]); hit, la, lo = ashore(w, *x)
    assert w(la[hit], lo[hit]).all() and not w(la[~hit], lo[~hit]).any() and hit[wet].any() and (~hit[wet]).any()
    # and a way that is said to be free crosses no land, looked at ten times as finely, but for corners shorter than a cell
    k = np.flatnonzero(~hit & wet); f = np.linspace(0, 1, 400)[:, None]; run = longest = np.zeros(len(k), int)
    for on in w(x[0][k] + f * (x[2][k] - x[0][k]), x[1][k] + f * ((x[3][k] - x[1][k] + 540) % 360 - 180)):
        run = np.where(on, run + 1, 0); longest = np.maximum(longest, run)
    size = np.maximum(np.abs(x[2] - x[0]), np.abs((x[3] - x[1] + 540) % 360 - 180))[k]; assert (longest * size / 400 < 0.0105).all()
