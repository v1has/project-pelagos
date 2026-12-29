"""The two drawn files of the page, the lettering and the seafloor under the journey, are what their scripts make."""

import importlib.util
import re
import struct
import zlib
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]


def load(name):
    spec = importlib.util.spec_from_file_location(name, ROOT / "scripts" / f"{name}.py")
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


def tables(woff):
    """Its tables, unpacked: two versions of zlib may pack the same font differently."""
    out = {}
    for i in range(struct.unpack(">H", woff[12:14])[0]):
        name, at, packed, size, _ = struct.unpack(">4sIIII", woff[44 + 20 * i:64 + 20 * i])
        data = woff[at:at + packed]
        out[name] = data if packed == size else zlib.decompress(data)
    return out


def test_the_lettering_is_the_one_the_script_draws():
    made, kept = tables(load("build_lettering").build()), tables((ROOT / "web" / "fonts" / "pelagos.woff").read_bytes())
    assert len(kept) > 8 and made.keys() == kept.keys()
    assert [k for k in kept if made[k] != kept[k]] == []


def test_every_character_of_the_page_has_been_drawn():
    """A missing one would come from another font, at another slope."""
    have = set(load("build_lettering").glyphs()) | set("\n\r\t")
    text = {p: p.read_text(encoding="utf-8") for p in [ROOT / "web" / "index.html", *(ROOT / "web" / "src").glob("*.js")]}
    missing = {c: p.name for p, s in text.items() for c in set(re.sub(r"(?m)(?<!:)//.*$|/\*.*?\*/", "", s)) - have}
    # Signs of the controls that are drawn by the system, not read as words.
    assert not set(missing) - set("▶❚`{}|\\^~$#@"), missing


def test_the_floor_under_the_journey_is_the_floor_of_the_globe():
    if not (ROOT / "web" / "data" / "layers" / "index.json").is_file():
        pytest.skip("no layers here")
    m = load("build_route")
    made = (ROOT / "web" / "src" / "route.js").read_text(encoding="utf-8")
    floor, _ = m.route()
    assert [int(x) for x in re.search(r"FLOOR = \[(.*)\]", made)[1].split(",")] == floor
    assert int(re.search(r"STEPS = (\d+)", made)[1]) == m.STEPS and len(floor) == m.STEPS * (len(m.STATIONS) - 1) + 1
    travel = (ROOT / "web" / "src" / "travel.js").read_text(encoding="utf-8")
    assert len(re.findall(r'^  \{ id: "', travel, re.M)) == len(m.STATIONS)
    for lat, lon in m.STATIONS:                 # the profile goes where the journey goes
        assert f"[{lat:g}, {lon:g}]" in travel, (lat, lon)
