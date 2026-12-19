"""The two drawn files of the page, the lettering and the seafloor under the voyage, are what their scripts make."""

import importlib.util
import re
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]


def load(name):
    spec = importlib.util.spec_from_file_location(name, ROOT / "scripts" / f"{name}.py")
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


def test_the_lettering_is_the_one_the_script_draws():
    assert load("build_lettering").build() == (ROOT / "web" / "fonts" / "pelagos.woff").read_bytes()


def test_every_character_of_the_page_has_been_drawn():
    """A missing one would come from another font, at another slope."""
    have = set(load("build_lettering").glyphs()) | set("\n\r\t")
    text = {p: p.read_text(encoding="utf-8") for p in [ROOT / "web" / "index.html", *(ROOT / "web" / "src").glob("*.js")]}
    missing = {c: p.name for p, s in text.items() for c in set(re.sub(r"(?m)(?<!:)//.*$|/\*.*?\*/", "", s)) - have}
    # Signs of the controls that are drawn by the system, not read as words.
    assert not set(missing) - set("▶❚`{}|\\^~$#@"), missing


def test_the_floor_under_the_voyage_is_the_floor_of_the_globe():
    if not (ROOT / "web" / "data" / "layers" / "index.json").is_file():
        pytest.skip("no layers here")
    m = load("build_route")
    made = (ROOT / "web" / "src" / "route.js").read_text(encoding="utf-8")
    floor, _ = m.route()
    assert [int(x) for x in re.search(r"FLOOR = \[(.*)\]", made)[1].split(",")] == floor
    assert int(re.search(r"STEPS = (\d+)", made)[1]) == m.STEPS and len(floor) == m.STEPS * (len(m.STATIONS) - 1) + 1
    voyage = (ROOT / "web" / "src" / "voyage.js").read_text(encoding="utf-8")
    assert len(re.findall(r'^  \{ id: "', voyage, re.M)) == len(m.STATIONS)
    for lat, lon in m.STATIONS:                 # the profile goes where the voyage goes
        assert f"[{lat:g}, {lon:g}]" in voyage, (lat, lon)
