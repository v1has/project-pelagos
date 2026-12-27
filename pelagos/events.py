"""Past events as the page reads them: one folder in web/data/events/ with event.json and event.bin.gz.

An event is a list of layers, each of one kind and one voice, and a list of scenes that use them. Nothing here knows what sort
of event it is: oil has shapes seen from satellites, a tsunami would have stations and arrival times. What is the same for all
is that every layer says where it comes from and in which voice it speaks:

    seen        somebody or something looked: an image with its hour, a survey with its date
    forecast    issued at the time, by whom, for when
    computed    worked out afterwards by a named model from named inputs
    field       currents, wind: what a model of the page is driven with; never drawn as a result

Kinds (the arrays each needs):
    shapes      items [{t, by, first, count, level?}] ; rings: start of every ring ; points: lat, lon
    marks       points: lat, lon ; days: for each point the first day (from `since`) on which each level was reached, -1 never
    paths       steps, step_h, start ; points: [step, n, lat/lon] ; alive: [n, first step/last step]
    film        grid, hours ; values: [step, u/v, lat, lon], missing -32768
    stations    items [{name, lat, lon, seen, computed}] in hours; for waves and floods
All arrays are int16. Places are degrees times 100 or 1000 from `origin`. In the file: every array split into its low and its high
bytes, one after the other, gzip. The browser reads the same rules in web/src/event-data.js. docs/events.md says how to add one.
"""

from __future__ import annotations

import gzip
import hashlib
import json
import re
from pathlib import Path

import numpy as np

DIR = Path(__file__).resolve().parents[1] / "web" / "data" / "events"
VOICES, SCENES = ("seen", "forecast", "computed", "field"), ("observe", "reconstruct", "experiment")
KINDS = {"shapes": ("rings", "points"), "marks": ("points", "days"), "paths": ("points", "alive"), "film": ("values",), "stations": ()}
KNOB = ("label", "min", "max", "step", "real", "times", "digits", "unit")
MOST, TIME = 8_000_000, re.compile(r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ")


class EventError(ValueError):
    pass


def need(ok, what):
    if not ok:
        raise EventError(what)


def save(folder: Path, head: dict, arrays: dict[str, np.ndarray]) -> dict:
    """Write an event. arrays: "layer/array" -> integers that fit int16."""
    blob, table, at = [], {}, 0
    for name, a in arrays.items():
        a = np.asarray(a); need(a.size and a.min() >= -32768 and a.max() <= 32767, f"{name}: does not fit int16"); b = a.astype("<i2").tobytes(); blob += [b[0::2], b[1::2]]; table[name] = {"at": at, "shape": list(a.shape)}; at += a.size
    raw = b"".join(blob); z = gzip.compress(raw, 9, mtime=0); folder.mkdir(parents=True, exist_ok=True); (folder / "event.bin.gz").write_bytes(z)
    d = {"format": "pelagos-event", "format_version": 1, **head, "file": {"bytes": len(z), "raw_bytes": len(raw), "sha256": hashlib.sha256(z).hexdigest(), "arrays": table}}; validate(d)
    (folder / "event.json").write_text(json.dumps(d, separators=(",", ":"), ensure_ascii=False) + "\n", encoding="utf-8", newline="\n"); return d


def validate(d: dict) -> dict:
    need(isinstance(d, dict) and d.get("format") == "pelagos-event" and d.get("format_version") == 1, "unsupported format"); f = d["file"]
    need(0 < f["bytes"] <= MOST and 0 < f["raw_bytes"] <= 4 * MOST and re.fullmatch("[0-9a-f]{64}", f["sha256"]), "sizes or checksum"); at = 0
    for name, a in f["arrays"].items():
        need(a["at"] == at and all(isinstance(n, int) and n > 0 for n in a["shape"]), f"{name}: place"); at += int(np.prod(a["shape"]))
    need(2 * at == f["raw_bytes"], "arrays do not fill the file"); ids = {}
    for y in d["layers"]:
        i = y.get("id"); need(isinstance(i, str) and i not in ids, "a layer without a name of its own"); ids[i] = y
        need(y.get("kind") in KINDS and y.get("voice") in VOICES, f"{i}: kind or voice"); need((y["kind"] == "film") == (y["voice"] == "field"), f"{i}: a film is a field")
        need(y.get("source") and str(y.get("url", "")).startswith("https://"), f"{i}: says not where it comes from"); need(all(f"{i}/{a}" in f["arrays"] for a in KINDS[y["kind"]]), f"{i}: an array is missing")
        need(y["voice"] != "computed" or y.get("model"), f"{i}: computed, but by what?")
        for t in [x.get("t") for x in y.get("items", []) if y["kind"] == "shapes"] + [y[k] for k in ("start", "since") if k in y]:
            need(isinstance(t, str) and TIME.fullmatch(t), f"{i}: a time that is none")
        need(y["voice"] != "forecast" or y.get("by") and all(TIME.fullmatch(x.get("made", "")) for x in y["items"]), f"{i}: a forecast says who made it and when")
    for s in d["scenes"]:
        need(s.get("type") in SCENES and s.get("id") and s.get("name"), "a scene of no known type")
        for name in [*s.get("layers", []), *(v for c in s.get("cases", []) for k, v in c.items() if k in ("current", "wind")), *(m["layer"] for c in s.get("cases", []) for m in c.get("models", []) if "layer" in m)]:
            need(name in ids, f"{s['id']}: no layer {name}")
        for c in s.get("cases", []):
            for k in ("begin", "after"):
                need(ids.get(c[k][0], {}).get("voice") == "seen" and c[k][1] < len(ids[c[k][0]]["items"]), f"{s['id']}: {k} must be something seen")
        need(s["type"] != "reconstruct" or s.get("verdict"), f"{s['id']}: a reconstruction says how good it is")
        need(s.get("press") and (s["type"] != "reconstruct" or s.get("thing")) and (s["type"] != "experiment" or (s.get("outside") and all(k in s.get("knob", {}) for k in KNOB))), f"{s['id']}: words the page needs are missing")
    for h in d.get("harm", []):
        need(h.get("what") and h.get("value") and str(h.get("url", "")).startswith("https://"), "harm without a source")
    need(d.get("limits"), "an event says what is not known"); return d


def read(folder: Path) -> tuple[dict, dict[str, np.ndarray]]:
    d = validate(json.loads((folder / "event.json").read_text(encoding="utf-8"))); z = (folder / "event.bin.gz").read_bytes(); f = d["file"]
    need(len(z) == f["bytes"] and hashlib.sha256(z).hexdigest() == f["sha256"], "event.bin.gz does not match event.json"); raw = np.frombuffer(gzip.decompress(z), np.uint8); out = {}
    for name, a in f["arrays"].items():
        n = int(np.prod(a["shape"])); b = raw[2 * a["at"]:2 * (a["at"] + n)]; out[name] = np.stack([b[:n], b[n:]], 1).copy().view("<i2").reshape(a["shape"])
    return d, out
