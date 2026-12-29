"""The five towns of the sea-level room (scripts/build_places.py), and the other records of what reaches a shore (scripts/build_shores.py)."""

import hashlib
import json
from pathlib import Path

import numpy as np
import pytest
from PIL import Image

WEB = Path(__file__).resolve().parents[1] / "web"
ROOM = json.loads((WEB / "sea-level" / "places.json").read_text(encoding="utf-8"))
TOWNS = {p["id"]: p for p in ROOM["places"]}


def field(pid):
    return np.asarray(Image.open(WEB / "sea-level" / "places" / f"{pid}.png").convert("RGB")).astype(int)


@pytest.mark.parametrize("pid", TOWNS)
def test_a_town_is_the_file_that_was_built(pid):
    q = TOWNS[pid]
    for f in (q["flood"], q["ground"]):
        raw = (WEB / "sea-level" / "places" / f["file"]).read_bytes(); assert len(raw) == f["bytes"] and hashlib.sha256(raw).hexdigest() == f["sha256"]
    r = field(pid)[..., 0]; assert set(np.unique(r)) <= {*range(21), 255}; land = (r > 0).sum()
    assert [round(float(((r > 0) & (r <= 2 * ft)).sum() / land), 4) for ft in np.arange(0, 10.5, 0.5)] == q["covered"]
    assert max(q["wet_then_dry_places"]) < 0.003 * r.size        # NOAA's own maps dry up again at so few points when the sea rises half a foot
    assert set(q["expected_cm"]["2100"]) == {"Low", "Intermediate-Low", "Intermediate", "Intermediate-High", "High"}


@pytest.mark.parametrize("ft", (1, 3, 6))
def test_norfolk_is_what_noaa_drew_when_the_first_version_was_frozen(ft):
    """slr_*ft.png were fetched for the first room, from another service of NOAA, months before."""
    a = np.asarray(Image.open(WEB / "sea-level" / f"slr_{ft}ft.png").convert("RGBA")); seen = a[..., 3] > 0; green = (a[..., :3] == (85, 255, 0)).all(-1); wet = field("norfolk")[..., 0] <= 2 * ft
    assert ((seen & ~green) != wet).mean() < 0.002


def test_the_gauges_of_the_world_agree_with_noaas_own_trends():
    """PSMSL and NOAA fit the same records, each in its own way."""
    g = json.loads((WEB / "data" / "shores" / "gauges.json").read_text(encoding="utf-8"))["gauges"]; near = {"norfolk": "Sewells Point", "new-orleans": "Grand Isle", "honolulu": "Honolulu", "new-york": "New York"}        # Miami is left out: NOAA joins two gauges back to 1931 there, PSMSL has Virginia Key alone, from 1994
    for pid, name in near.items():
        q = next(r for r in g if r[7].startswith(name)); assert q[2] == pytest.approx(TOWNS[pid]["gauge"]["mm_a_year"], abs=0.35), name


def test_the_animals_of_2010_add_up():
    d = json.loads((WEB / "data" / "shores" / "life.json").read_text(encoding="utf-8")); r, c = d["found"]["rows"], d["counts"]
    assert [sum(x[3] == k for x in r) for k in (0, 1, 2)] == [c["birds"] - d["left_out"]["birds without a place or a day"], c["Turtles"], c["Marine_Mammals"]] and c["birds, oil 1"] + c["birds, oil 0"] + c["birds, oil -1"] == c["birds"]
    assert all(24 < x[1] / 1000 < 34 and -98 < x[2] / 1000 < -78 for x in r)        # birds were collected as far as South Carolina; no oil is recorded on those
    assert not any(x[5] == 1 for x in r if x[2] / 1000 > -80.5)


def test_the_waters_closed_to_fishing_are_as_large_as_noaa_printed():
    """Every outline the page draws, thinned as it is, against NOAA's table. (A file of NOAA's also holds the waters opened again that day.)"""
    import datetime as D
    import sys
    sys.path.insert(0, str(WEB.parent / "scripts")); import build_shores as B
    d = json.loads((WEB / "data" / "shores" / "life.json").read_text(encoding="utf-8")); seen = 0
    for s in d["shut"]:
        day = (D.date(2010, 4, 20) + D.timedelta(days=s["day"])).strftime("%Y%m%d")
        if day in B.CLOSED:
            seen += 1; assert sum(B.square_miles(np.array(r)[:, ::-1]) for r in s["rings"]) == pytest.approx(B.CLOSED[day], rel=0.02), day
    assert seen == 33        # 2 May is not in degrees in the source


def test_fate_is_what_the_runs_say():
    """web/data/shores/fate.json holds shares that add up, only for winds at which both accounts close, and tracks that end where their scores say."""
    d = json.loads((WEB / "data" / "shores" / "fate.json").read_text(encoding="utf-8")); a, n = d["ageing"], d["norse"]
    assert d["branch"].endswith("2e8fc40") and len(d["sha256"]) == 8 and all(len(x) == 64 for x in d["sha256"].values())
    assert a["winds"] == [0, 4, 8, 12] and a["hours"] == [24, 48, 72] and set(a["oils"]) == {"light", "medium", "heavy", "bunker"}
    for oil in a["oils"].values():
        for m in ("gnome", "openoil"):
            for rows in oil[m].values():
                assert len(rows) == 3 and all(0.96 < sum(r[:3]) < 1.002 for r in rows)
                assert rows[0][0] >= rows[1][0] - 1e-9 >= rows[2][0] - 2e-9      # what floats grows less and less
    for m in ("gnome", "openoil"):
        t, end = n["tracks"][m], n["slicks"]["PO"][-1]["mid"]
        assert t["h"] == sorted(set(t["h"])) and len(t["h"]) == len(t["mid"]) == len(t["specks"]) and {len(s) for s in t["specks"]} == {16}
        assert abs(((t["mid"][-1][0] - end[0]) ** 2 + (t["mid"][-1][1] - end[1]) ** 2) ** 0.5 / 1000 - n["score"]["PO"][m]["off"]) < 0.15
    assert {o: len(s) for o, s in n["slicks"].items()} == {"PO": 22, "E40": 22, "E60": 22, "E80": 21}
    assert max(abs(x) for s in n["slicks"].values() for i in s for r in i["rings"] for p in r for x in p) < 6000      # all of it within 6 km


def test_plastic_is_what_the_research_says():
    """web/data/shores/plastic.json: shares that are shares, ways of ten days, and the four futures in their order; where the research lies beside, the same numbers."""
    d = json.loads((WEB / "data" / "shores" / "plastic.json").read_text(encoding="utf-8"))
    assert d["format"] == "pelagos-plastic" and set(d["things"]["ways"]) == {"deep", "water", "oil", "bottle", "foam"} and len(d["monsoon"]) == 6
    assert all(len(t["way"]) == 41 and 0 <= t["ashore"] <= 100 for t in d["things"]["ways"].values())
    assert d["mouths"]["of"] == 31819 and len(d["mouths"]["at"]) == 1500 and all(0 <= m[2] <= 1 for m in d["mouths"]["at"])
    assert len(d["models"]["specks"]) == 3 and {len(s) for s in d["models"]["specks"]} == {2400} and 0.8 < d["nets"]["blank"] < 0.82
    f = d["futures"]["runs"]
    assert f["source"]["p95"][-1] < f["bau"]["p05"][-1] and f["bau"]["p50"][-1] > f["sea"]["p50"][-1] > f["mouths"]["p50"][-1] > f["source"]["p50"][-1]
    assert all(a <= b <= c for run in f.values() for a, b, c in zip(run["p05"], run["p50"], run["p95"]))
