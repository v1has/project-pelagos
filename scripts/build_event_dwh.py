"""Build web/data/events/dwh-2010/: the oil of the Deepwater Horizon, as it was seen, forecast and worked out afterwards.

    python -I scripts/build_event_dwh.py        # after research/events/dwh_starts.py and the two models it names; about a minute

Sources: images and outlines NCEI 0163807, shoreline surveys NCEI 0163818, forecast maps of NOAA OR&R (see research/audit/README.md
for how they are fetched). Nothing is scored or fitted here. The words are those of docs/experiments/audit-results.md.
"""

import json
import pickle
import re
import sys
from pathlib import Path

import numpy as np
import shapely

ROOT = Path(__file__).resolve().parents[1]; sys.path[:0] = [str(ROOT), str(ROOT / "scripts"), str(ROOT / "research" / "events"), str(ROOT / "research" / "oil")]
import build_adrift  # noqa: E402
import check_drift_oil as oil  # noqa: E402
import coast  # noqa: E402
import dwh_starts as starts  # noqa: E402

from pelagos import events  # noqa: E402

RUNS = ROOT / "data" / "events" / "dwh" / "runs"; H = np.timedelta64(1, "h"); ORIGIN = [28.0, -88.0]
IMAGES, SURVEYS, MAPS = "https://accession.nodc.noaa.gov/0163807", "https://accession.nodc.noaa.gov/0163818", "https://response.restoration.noaa.gov/node/817"
HARM = "https://gulfspillrestoration.noaa.gov/media/document/chapter-4injurytonaturalresources508pdf"; EVERY = 4
SHIPS = {"envisat": "Envisat", "radarsat1": "RADARSAT-1", "rs1": "RADARSAT-1", "radarsat2": "RADARSAT-2", "rs2": "RADARSAT-2", "csk": "COSMO-SkyMed", "alos": "ALOS", "aster": "ASTER"}
iso = lambda t: str(np.datetime64(t, "s")) + "Z"      # noqa: E731


class Shapes:
    """Outlines as rings of places in hundredths of a degree from the origin; each ring as its first point and the steps after it."""

    def __init__(self):
        self.items, self.rings, self.points = [], [0], []

    def add(self, polygons, least=0.0008, **item):
        """polygons: [(level or None, geometry), ...]"""
        first = len(self.rings) - 1; levels = []
        for level, g in polygons:
            for q in shapely.get_parts(shapely.make_valid(shapely.simplify(g, 0.01))):
                if q.geom_type != "Polygon" or q.area < least:
                    continue
                for r in (q.exterior, *(h for h in q.interiors if shapely.Polygon(h).area > least)):
                    p = np.rint((np.array(r.coords)[:-1, ::-1] - ORIGIN) * 100).astype(int); keep = np.any(np.diff(p, axis=0, prepend=p[-1:]) != 0, axis=1); p = p[keep]
                    if len(p) > 2:
                        self.points.append(np.diff(p, axis=0, prepend=0)); self.rings.append(self.rings[-1] + len(p)); levels.append(level)
        self.items.append({**item, "first": first, "count": len(self.rings) - 1 - first, **({"levels": levels} if any(x is not None for x in levels) else {})})

    def arrays(self, name):
        n = np.diff(self.rings); return {f"{name}/rings": n, f"{name}/points": np.concatenate(self.points)}


def images():
    s = Shapes()
    catalog = json.loads((ROOT / "research/events/dwh-sensors.json").read_bytes())
    for t, name, g in sorted(pickle.load(open(ROOT / "data" / "audit" / "images.pkl", "rb")), key=lambda x: x[0]):
        by = next((v for k, v in SHIPS.items() if re.search(rf"(^|[/_:]){k}\d?_", name, re.I) or re.search(rf"_{k}(\.|$|_)", name, re.I)), "")
        by = catalog.get(iso(t), {}).get("by", by)
        s.add([(None, g)], t=iso(t), by=by, name=name.split("/")[-1].split(":")[-1])
    return s


def forecasts(pick):
    s = Shapes(); got = starts.maps()
    for d in pick:
        name, x = got[d]; polys = []
        for r in x["rings"]:
            box = shapely.box(*r.min(0), *r.max(0)); p = shapely.make_valid(shapely.Polygon(r))
            if not (len(r) <= 6 and p.area > 0.98 * box.area):                     # the key of the map: small boxes
                polys.append(p)
        s.add([(None, shapely.union_all(polys))], least=0.0003, t=iso(x["for"]), made=iso(x["made"]), by="NOAA", name=name)
    return s


def surveys():
    """Cells of 0.02 degrees: the first day each was walked, and the first on which it was found at least so heavily oiled."""
    level = {"NOO": 0, "Very_Light": 1, "Light": 2, "Moderate": 3, "Heavy": 4, "Light_TB": 2, "Mod_TB": 3, "Heavy_TB": 4, "Neg_TB": 1}; since = np.datetime64("2010-05-08"); cells = {}; n = 0
    for la, lo, day, code in coast.surveys():
        if code not in level:
            continue
        n += 1; k = (round(la / 0.02), round(lo / 0.02)); d = int((np.datetime64(day) - since) / np.timedelta64(1, "D")); c = cells.setdefault(k, [[], [999] * 5]); c[0].append((la, lo))
        for j in range(level[code] + 1):
            c[1][j] = min(c[1][j], d)
    at = np.array([np.mean(c[0], 0) for c in cells.values()]); days = np.array([[-1 if x == 999 else x for x in c[1]] for c in cells.values()]); return np.rint((at - ORIGIN) * 1000).astype(int), days, iso(since), n


def paths(case, day):
    z = np.load(RUNS / case / f"{day}.npz", allow_pickle=True); wait = np.load(ROOT / "data" / "events" / "dwh" / "starts.npz")["wait"]; steps = range(0, 73, 3); N = len(wait); P = np.full((25, N, 2), np.nan)
    if case.startswith("openoil"):
        who = z["who"]
        for k, h in enumerate(steps):
            on = np.isfinite(z[f"lat{h}"]); P[k, who[on]] = np.stack([z[f"lat{h}"], z[f"lon{h}"]], 1)[on]
        for j in np.flatnonzero(z["fate"] == "stranded"):                                # it stays where it met the coast
            P[int(np.ceil(z["last"][j] / 3)):, who[j]] = z["elat"][j], z["elon"][j]
    else:
        for k, h in enumerate(steps):
            P[k, :len(z[f"lat{h}"])] = np.stack([z[f"lat{h}"], z[f"lon{h}"]], 1)
    P = P[:, ::EVERY]; on = np.isfinite(P[..., 0]); assert (np.abs(np.diff(on.astype(int), axis=0)).sum(0) <= 2).all()
    P = P[:, on.any(0)]; on = np.isfinite(P[..., 0]); alive = np.stack([on.argmax(0), 24 - on[::-1].argmax(0)], 1); q = np.where(on[..., None], np.rint((P - ORIGIN) * 1000), 0).astype(int); return q, alive


def main():
    pick = starts.days(); starts.image.days = oil.outlines(); arrays, layers, cases = {}, [], []; im = images(); arrays |= im.arrays("images")
    layers.append({"id": "images", "kind": "shapes", "voice": "seen", "title": "oil on the water", "what": "Oil", "items": im.items, "source": "Outlines drawn from single satellite images by NOAA/NESDIS (NCEI accession 0163807)", "url": IMAGES})
    at, days, since, n = surveys(); arrays |= {"coast/points": at, "coast/days": days}
    layers.append({"id": "coast", "kind": "marks", "voice": "seen", "title": "oil on the shore", "what": "Oil", "found": "shore where oil was found", "since": since, "levels": ["walked, no oil found", "very light oil or negligible tar balls", "light oil or light tar balls", "moderate oil or moderate tar balls", "heavy oil or heavy tar balls"], "surveys": n,
                   "source": "Shoreline surveys on foot, Louisiana to Florida (SCAT; NCEI accession 0163818)", "url": SURVEYS})
    fc = forecasts(pick); arrays |= fc.arrays("noaa"); layers.append({"id": "noaa", "kind": "shapes", "voice": "forecast", "title": "NOAA's forecast of 2010", "by": "NOAA", "items": fc.items, "source": "72 hour trajectory maps, NOAA Office of Response and Restoration, read from the published PDF files", "url": MAPS})
    cur, wind = oil.films(); when = [x["t"] for x in im.items]
    for i, d in enumerate(pick):
        a, b = starts.image(d), starts.image(d + np.timedelta64(3, "D")); t0 = np.datetime64(f"{d}T16"); first = (d.astype("M8[s]") - oil.T0) / H + 12; hours = [first + 6 * k for k in range(15)]
        for name, film, every, title, source, url in (("current", cur, 2, "currents", "HYCOM Gulf of Mexico reanalysis, every second point of 1/25 degree", "https://www.hycom.org/data/gomu0pt04/expt-50pt1"), ("wind", wind, 2, "wind", "ERA5 reanalysis (ECMWF/Copernicus), 0.5 degree", "https://doi.org/10.24381/cds.adbb2d47")):
            q, g = build_adrift.cut(film, build_adrift.BOX, every, hours); arrays[f"{name}-{i}/values"] = q
            layers.append({"id": f"{name}-{i}", "kind": "film", "voice": "field", "title": title, "start": iso(d.astype("M8[s]") + 12 * H), "step_h": 6, "scale": build_adrift.SCALE, "grid": g, "source": source, "url": url})
        for name, case, model, about, url in (("gnome", "gnome-O-C", "PyGNOME 1.1.23", "NOAA's own model, run by us in 2026", "https://github.com/NOAA-ORR-ERD/PyGnome"), ("openoil", "openoil-O-C", "OpenOil (OpenDrift 1.14)", "the model of Norway's weather service, run by us in 2026", "https://github.com/OpenDrift/opendrift")):
            q, alive = paths(case, str(d)); arrays |= {f"{name}-{i}/points": q, f"{name}-{i}/alive": alive}
            layers.append({"id": f"{name}-{i}", "kind": "paths", "voice": "computed", "model": model, "title": model, "about": about, "start": iso(t0), "step_h": 3, "source": f"{model} on HYCOM Gulf of Mexico currents and ERA5 wind{' and waves' if name == 'openoil' else ''}; settings as its makers advise, docs/experiments/oil-models-plan.md", "url": url})
        cases.append({"name": f"{int(str(d)[8:])} May", "start": iso(t0), "hours": 72, "current": f"current-{i}", "wind": f"wind-{i}", "begin": ["images", when.index(iso(a[0]))], "after": ["images", when.index(iso(b[0]))], "forecast": ["noaa", i],
                      "models": [{"id": "ours", "engine": "drift", "model": "Pelagos"}, {"id": "gnome", "layer": f"gnome-{i}"}, {"id": "openoil", "layer": f"openoil-{i}"}]})
    head = {"id": "dwh-2010", "title": "The oil of 2010", "event": "Deepwater Horizon, Gulf of Mexico", "at": {"lat": 28.9, "lon": -88.3, "far": 0.17}, "origin": ORIGIN, "source": {"lat": oil.WELL[0], "lon": oil.WELL[1], "name": "the well"}, "layers": layers,
            "scenes": [
                {"id": "summer", "name": "the summer", "type": "observe", "ask": "What happened?", "press": "any place to ask how often oil was seen there.", "from": "2010-04-20T12:00:00Z", "to": "2010-08-05T00:00:00Z", "layers": ["images", "coast"], "days_per_second": 3.2,
                 "words": [{"t": "2010-04-20T12:00:00Z", "say": "On 20 April 2010 a drilling rig exploded in the Gulf of Mexico. Eleven people died. From the broken well, 1,500 metres down, oil began to run into the sea."},
                           {"t": "2010-05-02T00:00:00Z", "say": "White: oil on the water, as single satellite images showed it. Every image has its hour and its edge. Where no image looked, nothing is known."},
                           {"t": "2010-05-08T00:00:00Z", "say": "Orange: shore on which people walking it found oil. A place stays marked once oil was found there."},
                           {"t": "2010-07-15T00:00:00Z", "say": "On 15 July the well is closed. It had run for 87 days."}],
                 "end": "What it left", "after": "Counted, or estimated by the Trustees of the assessment from what was counted. Most animals were never found, so their numbers are ranges."},
                {"id": "days", "name": "three days", "type": "reconstruct", "ask": "Where will it be in three days?", "thing": "the oil", "press": "where you think its middle will be after three days. Then see what the models said.", "cases": cases,
                 "why": "These two starts were chosen because both ends of the three days are single images at a known hour. Not because a model did well.",
                 "verdict": ["Over the summer neither our model nor NOAA's forecasts could be shown to beat an outline that stays put. The satellite outlines are too patchy to say why.", "The two retrospective models used different well releases (OpenOil used ~57.6% of the DWH 72 h flow rate)."], "score": [["overlap with what was seen, over 46 days: NOAA", "26 %"], ["an outline that stays put", "24 %"], ["our model", "19 %"]], "record": "https://github.com/v1has/project-pelagos/blob/0e31725/docs/experiments/audit-results.md"},
                {"id": "if", "name": "what if", "type": "experiment", "ask": "What if the wind had been another?", "engine": "drift", "cases": cases, "press": "the sea to let oil go there instead.", "outside": "The sea of 2010 we have here ends before that. Try nearer to the well.",
                 "knob": {"label": "Windage (historical run assumes 3%)", "min": 0, "max": 0.06, "step": 0.005, "real": 0.03, "times": 100, "digits": 1, "unit": "% of its speed"},
                 "say": "Magenta did not happen. It is our model with something changed by you: the sea, never the people."}],
            "harm": [{"what": "people killed on the rig", "value": "11", "source": "US Chemical Safety Board", "url": "https://www.csb.gov/macondo-blowout-and-explosion/"},
                     {"what": "birds killed", "value": "51,600 to 84,500", "source": "Trustees' final assessment, chapter 4", "url": HARM}, {"what": "young sea turtles killed", "value": "55,000 to 160,000", "source": "Trustees' final assessment, chapter 4", "url": HARM},
                     {"what": "grown sea turtles killed", "value": "4,900 to 7,600", "source": "Trustees' final assessment, chapter 4", "url": HARM}, {"what": "shore found oiled", "value": "at least 2,113 km", "source": "Trustees' final assessment, chapter 4", "url": HARM}],
            "limits": ["An image shows only the strip it crossed; no oil drawn does not mean no oil.", "The shore was walked where people could go, and not every day.", "Oil was burned, skimmed and dispersed; no model here knows of it.", "The numbers of animals are estimates of the Trustees, made afterwards."]}
    d = events.save(events.DIR / "dwh-2010", head, arrays); f = d["file"]; print(f["bytes"], f["raw_bytes"], (events.DIR / "dwh-2010" / "event.json").stat().st_size); events.read(events.DIR / "dwh-2010")
    for k, a in f["arrays"].items():
        print("  ", k, a["shape"])
    print({x["by"] for x in im.items}, len(im.items), json.dumps(cases[0])[:400])


if __name__ == "__main__":
    main()
