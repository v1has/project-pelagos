"""Update web/data/events/dwh-2010/ from verified local event arrays, SCAT surveys, and NESDIS catalog.

Use this when data/audit/images.pkl and data/events/dwh/runs/ are not present locally. It preserves
the validated images, NOAA forecasts, HYCOM/ERA5 films, and PyGNOME/OpenOil particle arrays from the
existing event bundle while:
  1. Updating satellite image sensor labels from research/events/dwh-sensors.json (B-14).
  2. Rebuilding coast/points and coast/days from raw SCAT shapefiles in data/events/scat/ with
     distinct tar-ball severity levels (B-10).
  3. Pinning the 46-day audit report URL and clarifying the windage knob label (B-07, B-11).

Run: .venv/Scripts/python.exe -X utf8 scripts/update_event_dwh.py
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT), str(ROOT / "research" / "events")]

import coast  # noqa: E402
from pelagos import events  # noqa: E402

LEVELS = {
    "NOO": 0,
    "Very_Light": 1,
    "Light": 2,
    "Moderate": 3,
    "Heavy": 4,
    "Light_TB": 2,
    "Mod_TB": 3,
    "Heavy_TB": 4,
    "Neg_TB": 1,
}
LEVEL_LABELS = [
    "walked, no oil found",
    "very light oil or negligible tar balls",
    "light oil or light tar balls",
    "moderate oil or moderate tar balls",
    "heavy oil or heavy tar balls",
]
RECORD_URL = "https://github.com/v1has/project-pelagos/blob/0e31725/docs/experiments/audit-results.md"


def rebuild_surveys(origin: list[float], since_str: str) -> tuple[np.ndarray, np.ndarray, str, int]:
    """Recompute 0.02-deg shoreline survey cells from raw SCAT records."""
    since = np.datetime64(since_str[:10])
    cells: dict[tuple[int, int], list] = {}
    n = 0
    for la, lo, day, code in coast.surveys():
        if code not in LEVELS:
            continue
        n += 1
        k = (round(la / 0.02), round(lo / 0.02))
        d = int((np.datetime64(day) - since) / np.timedelta64(1, "D"))
        c = cells.setdefault(k, [[], [999] * 5])
        c[0].append((la, lo))
        for j in range(LEVELS[code] + 1):
            c[1][j] = min(c[1][j], d)
    at = np.array([np.mean(c[0], 0) for c in cells.values()])
    days = np.array([[-1 if x == 999 else x for x in c[1]] for c in cells.values()], dtype=np.int16)
    pts = np.rint((at - np.array(origin)) * 1000).astype(np.int16)
    return pts, days, str(np.datetime64(since, "s")) + "Z", n


def main() -> None:
    folder = events.DIR / "dwh-2010"
    head, arrays = events.read(folder)
    catalog = json.loads((ROOT / "research" / "events" / "dwh-sensors.json").read_text(encoding="utf-8"))

    # Remove generated envelope metadata before re-saving
    head.pop("format", None)
    head.pop("format_version", None)
    head.pop("file", None)

    images_layer = next(y for y in head["layers"] if y["id"] == "images")
    blank_before = sum(not x.get("by") for x in images_layer["items"])
    for item in images_layer["items"]:
        hit = catalog.get(item["t"])
        if hit and hit.get("by"):
            item["by"] = hit["by"]
    blank_after = sum(not x.get("by") for x in images_layer["items"])

    coast_layer = next(y for y in head["layers"] if y["id"] == "coast")
    pts, days, since, n_surveys = rebuild_surveys(head["origin"], coast_layer["since"])
    arrays["coast/points"] = pts
    arrays["coast/days"] = days
    coast_layer["since"] = since
    coast_layer["levels"] = LEVEL_LABELS
    coast_layer["surveys"] = n_surveys

    reconstruct = next(s for s in head["scenes"] if s["type"] == "reconstruct")
    reconstruct["record"] = RECORD_URL
    release_note = "The two retrospective models used different well releases (OpenOil used ~57.6% of the DWH 72 h flow rate)."
    if release_note not in reconstruct["verdict"]:
        reconstruct["verdict"].append(release_note)

    experiment = next(s for s in head["scenes"] if s["type"] == "experiment")
    experiment["knob"]["label"] = "Windage (historical run assumes 3%)"

    saved = events.save(folder, head, arrays)
    # Round-trip verify
    check_head, check_arrays = events.read(folder)
    level_counts = {lvl: int((check_arrays["coast/days"][:, lvl] >= 0).sum()) for lvl in range(5)}
    print(json.dumps({
        "bytes": saved["file"]["bytes"],
        "sha256": saved["file"]["sha256"],
        "images": len(images_layer["items"]),
        "blank_sensors_before": blank_before,
        "blank_sensors_after": blank_after,
        "surveys": n_surveys,
        "coast_cells": int(len(pts)),
        "coast_cells_by_level_ge": level_counts,
        "record_url": check_head["scenes"][1]["record"],
        "knob_label": check_head["scenes"][2]["knob"]["label"],
    }, indent=2))


if __name__ == "__main__":
    main()
