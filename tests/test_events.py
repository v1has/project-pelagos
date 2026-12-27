"""Past events (pelagos/events.py): the one that ships, and one of quite another sort that proves the format is not made for oil."""

import copy
import json
import re
from pathlib import Path

import numpy as np
import pytest

from pelagos import events

ROOT = Path(__file__).resolve().parents[1]; DWH = events.DIR / "dwh-2010"


@pytest.fixture(scope="module")
def E():
    return events.read(DWH)


def wave():
    """Invented numbers, for the format only: a wave, gauges, and no oil anywhere."""
    grid = {"lat0": 30.0, "dlat": 1.0, "nlat": 4, "lon0": 140.0, "dlon": 1.0, "nlon": 5}; src = {"source": "invented for a test", "url": "https://example.org/"}
    head = {"id": "wave-test", "title": "A wave", "event": "invented", "at": {"lat": 32.0, "lon": 142.0, "far": 0.4}, "origin": [32.0, 142.0], "source": {"lat": 32.0, "lon": 143.0, "name": "where it began"},
            "layers": [{"id": "gauges", "kind": "stations", "voice": "seen", "title": "gauges", **src, "items": [{"name": "A", "lat": 31.0, "lon": 141.0, "seen": 1.5, "computed": 1.4}, {"name": "B", "lat": 33.0, "lon": 144.0, "seen": None, "computed": 0.7}]},
                       {"id": "flow", "kind": "film", "voice": "field", "title": "flow", "start": "2011-03-11T05:46:00Z", "step_h": 1, "scale": 0.001, "grid": grid, **src}],
            "scenes": [{"id": "day", "name": "the day", "type": "observe", "ask": "How far did it reach?", "press": "a gauge.", "from": "2011-03-11T05:46:00Z", "to": "2011-03-11T09:46:00Z", "days_per_second": 0.02, "layers": ["gauges"], "words": [{"t": "2011-03-11T05:46:00Z", "say": "Invented."}], "after": "Invented."}],
            "harm": [], "limits": ["Everything in it is invented."]}
    return head, {"flow/values": np.arange(3 * 2 * 4 * 5).reshape(3, 2, 4, 5)}


def test_the_event_of_2010_is_whole_small_and_says_where_everything_is_from(E):
    d, a = E; assert d["file"]["bytes"] < 1_500_000 and len(d["layers"]) == 11
    by = {y["id"]: y for y in d["layers"]}; assert by["images"]["voice"] == by["coast"]["voice"] == "seen" and by["noaa"]["voice"] == "forecast"
    assert {y["model"] for y in d["layers"] if y["voice"] == "computed"} == {"PyGNOME 1.1.23", "OpenOil (OpenDrift 1.14)"} and [y["id"] for y in d["layers"] if y["voice"] == "forecast"] == ["noaa"]
    assert all(re.search("accession.nodc.noaa.gov|response.restoration.noaa.gov|github.com|hycom.org|doi.org", y["url"]) for y in d["layers"]) and len(by["images"]["items"]) == 229


def test_what_the_page_says_of_2010_is_what_the_audit_found(E):
    d, _ = E; s = next(x for x in d["scenes"] if x["type"] == "reconstruct"); f = json.loads((ROOT / "docs" / "experiments" / "audit-forecast.json").read_text())["72 h"]
    assert [round(100 * f[k]["overlap"]) for k in ("NOAA", "outline", "Adrift")] == [int(x.split()[0]) for _, x in s["score"]] and f"{f['days compared']} days" in s["score"][0][0]
    assert f["overlap"]["NOAA minus outline"][1] < 0 < f["overlap"]["NOAA minus outline"][2]                                    # so nobody is shown to be better, and the page says so
    assert "could be shown to beat an outline that stays put" in s["verdict"][0]; text = json.dumps(d).lower(); assert not re.search(r"validated|accurate|proves|successful", text)
    seen = json.loads((ROOT / "docs" / "experiments" / "audit-seen.json").read_text())["days"]; by = {y["id"]: y for y in d["layers"]}
    for c in s["cases"]:                                                                                                       # both ends: one image, at a known hour, and a map of NOAA's
        a, b = (np.datetime64(by[i]["items"][k]["t"][:-1]) for i, k in (c["begin"], c["after"])); start = np.datetime64(c["start"][:-1]); assert abs(a - start) < np.timedelta64(15, "m") and abs((b - a) / np.timedelta64(1, "h") - 70) < 3
        for t in (a, b):
            x = seen[str(t.astype("M8[D]"))]; assert x["explained"] >= 0.8 and x["first to last, h"] <= 0.1
        m = by["noaa"]["items"][c["forecast"][1]]; assert np.datetime64(m["made"][:-1]) < np.datetime64(m["t"][:-1]) and abs(np.datetime64(m["t"][:-1]) - b) < np.timedelta64(6, "h")


def test_places_make_sense(E):
    d, a = E; o = np.array(d["origin"])
    n = a["images/rings"]; p = a["images/points"]; assert n.sum() == len(p) and sum(x["count"] for x in d["layers"][0]["items"]) == len(n); k = np.r_[0, np.cumsum(n)[:-1]]
    c = np.cumsum(p, 0); xy = o + (c - np.repeat(np.concatenate([[[0, 0]], c])[k], n, 0)) / 100; assert (np.abs(xy - o) < [6, 8]).all()
    at = o + a["coast/points"] / 1000; assert (at[:, 0] > 28.8).all() and (at[:, 0] < 31).all(); w = a["coast/days"]; assert (w[:, 0] >= 0).all()
    for j in range(1, 5):
        k = w[:, j] >= 0; assert (w[k, j] >= w[k, j - 1]).all()                                                                # heavier oil is never found before oil
    for y in d["layers"]:
        if y["kind"] == "paths":
            q, live = a[f"{y['id']}/points"], a[f"{y['id']}/alive"]; assert (live[:, 0] <= live[:, 1]).all() and (np.abs(q) < 6000).all()


def test_an_event_of_another_sort_needs_no_change(tmp_path):
    head, arrays = wave(); events.save(tmp_path / "w", head, arrays); d, a = events.read(tmp_path / "w"); assert (a["flow/values"] == arrays["flow/values"]).all() and d["layers"][0]["items"][1]["seen"] is None


BAD = [(("format_version",), 2), (("file", "sha256"), "x"), (("layers", 0, "source"), ""), (("layers", 0, "url"), "http://example.org"), (("layers", 0, "voice"), "true"), (("layers", 0, "kind"), "smoke"), (("layers", 2, "items", 0, "made"), "yesterday"),
       (("layers", 0, "items", 3, "t"), "2010-05-31"), (("scenes", 1, "verdict"), None), (("scenes", 1, "cases", 0, "after"), ["noaa", 0]), (("scenes", 0, "layers"), ["smoke"]), (("harm", 0, "url"), None), (("limits",), []), (("scenes", 0, "press"), ""), (("scenes", 2, "knob"), {}), (("layers", 2, "by"), None), (("layers", 5, "model"), None)]


@pytest.mark.parametrize("path, value", BAD, ids=[".".join(map(str, p)) for p, _ in BAD])
def test_what_does_not_say_what_it_is_is_refused(E, path, value):
    d = copy.deepcopy(E[0]); x = d
    for k in path[:-1]:
        x = x[k]
    x[path[-1]] = value
    with pytest.raises((events.EventError, TypeError, KeyError)):
        events.validate(d)


def test_a_damaged_file_is_refused(tmp_path):
    for f in ("event.json", "event.bin.gz"):
        (tmp_path / f).write_bytes((DWH / f).read_bytes())
    b = bytearray((tmp_path / "event.bin.gz").read_bytes()); b[len(b) // 2] ^= 1; (tmp_path / "event.bin.gz").write_bytes(bytes(b))
    with pytest.raises(events.EventError):
        events.read(tmp_path)


def test_the_list_of_the_page_names_the_scenes_of_the_event(E):
    js = (ROOT / "web" / "src" / "lesson-list.js").read_text()
    for m in re.finditer(r'event: "([a-z0-9-]+)", steps: (\[\[.*?\]\])', js):
        d = json.loads((events.DIR / m[1] / "event.json").read_text(encoding="utf-8")); assert json.loads(m[2]) == [[s["id"], s["name"]] for s in d["scenes"]]
    assert 'event: "dwh-2010"' in js


def test_the_player_knows_no_event_in_particular():
    for f in ("event.js", "event-draw.js", "event-data.js"):
        code = "\n".join(x for x in (ROOT / "web" / "src" / f).read_text(encoding="utf-8").splitlines() if not x.lstrip().startswith("//"))
        assert not re.search(r"\b(oil|slick|NOAA|2010|well|Gulf|tsunami)\b", code, re.I), f
