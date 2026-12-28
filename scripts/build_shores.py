"""Data for the three arrivals: web/data/shores/. Sources: research/arrivals/fetch.py; tests: docs/experiments/arrivals-plan.md.

    python scripts/build_shores.py wave      # wave.json: how the sea floor rose, the buoys, the coasts with an hour or a height
    python scripts/build_shores.py life      # life.json: what was found on the Gulf coast in 2010, the waters closed to fishing
"""

from __future__ import annotations

import collections as C
import datetime as D
import glob
import json
import re
import sys
import xml.etree.ElementTree as E
import zipfile
from itertools import combinations
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]; sys.path[:0] = [str(ROOT), str(ROOT / "research" / "arrivals")]
OUT, DATA = ROOT / "web" / "data" / "shores", ROOT / "data" / "arrivals"


def write(name, d):
    OUT.mkdir(parents=True, exist_ok=True); f = OUT / name; f.write_text(json.dumps(d, separators=(",", ":"), ensure_ascii=False, allow_nan=False) + "\n", "utf-8", newline="\n"); print(f"{name}: {f.stat().st_size / 1e3:.0f} kB")


def tidy(s):
    """HAWAII, HI -> Hawaii, HI: the database prints names in capitals."""
    s = re.sub(r",\s*[A-Z ]+ REGION$", "", s.strip()).title().replace("Tshiba", "Chiba"); s = re.sub(r", ([A-Z][a-z])$", lambda m: ", " + m[1].upper(), s); return re.sub(r"\b(Of|The|De|Del|Iii|Ii)\b", lambda m: {"Of": "of", "The": "the", "De": "de", "Del": "del", "Iii": "III", "Ii": "II"}[m[1]], s)


def wave():
    import wave as score  # research/arrivals/wave.py
    # The lift on the page's own cells of 0.2 degrees, each the mean over the cell as in the reference run, so that both start from the same water.
    (la, lo), _ = score.page_floor(); lat, lon = la[(la > 28) & (la < 48)], lo[((lo % 360) > 133) & ((lo % 360) < 153)]; o = (np.arange(4) - 1.5) * 0.05; up = np.mean([score.source(lat + a, lon + b) for a in o for b in o], 0)
    ramp = lambda n: np.minimum(1, np.minimum(np.arange(n), np.arange(n)[::-1]) / 5)      # noqa: E731  so that no wall of water stands at the rim of the table
    rim = float(max(np.abs(up[:5]).max(), np.abs(up[-5:]).max(), np.abs(up[:, :5]).max(), np.abs(up[:, -5:]).max())); up = up * ramp(len(lat))[:, None] * ramp(len(lon)); print(f"lift {up.shape}, highest at the rim {rim:.3f} m"); at = score.buoys(); dart = np.load(DATA / "wave" / "dart.npz"); scores = json.loads((ROOT / "docs" / "experiments" / "arrivals-wave.json").read_text()); row = {x["name"]: x for x in scores["0.2 degrees"]["buoys"]}; buoys = []
    for n in sorted(row, key=lambda n: row[n]["seen at"]):
        x, d = row[n], dart[n]; a, b = 60 * x["start"], 60 * x["start"] + 4 * 3600; t, h = score.smooth(d[0][np.isfinite(d[3])], d[3][np.isfinite(d[3])], every=60, wide=60); q = (t >= a - 3600) & (t <= b); base = np.median(h[(t > a - 3 * 3600) & (t < a)]) if ((t > a - 3 * 3600) & (t < a)).any() else 0
        t, h = t[q][::2], h[q][::2] - base; buoys.append({"id": n, "at": [round(v, 3) for v in at[n][1:]], "depth": round(at[n][0]), "came": x["seen at"], "crest": round(100 * x["seen"], 1), "computed": round(100 * x["model"], 1), "t0": round(float(t[0] / 60), 2), "cm": [round(100 * float(v), 1) for v in h]})
    rows = [r for f in sorted(glob.glob(str(DATA / "wave" / "runups_*.json"))) for r in json.loads(Path(f).read_text("utf-8"))["items"]]; coast, seen = [], set()
    for r in rows:
        if r.get("doubtful") == "y" or r.get("latitude") is None or not r.get("runupHt"):
            continue
        h = r["travHours"] * 60 + (r.get("travMins") or 0) if r.get("travHours") is not None and r["typeMeasurementId"] == 2 else None; key = (round(r["latitude"], 1), round(r["longitude"], 1))
        coast.append((r["runupHt"], key, h, r["latitude"], r["longitude"], tidy(r.get("locationName") or "a place without a name"), {"USA": "USA", "USA TERRITORY": "USA"}.get(r.get("country") or "", (r.get("country") or "").title()), r["typeMeasurementId"]))
    coast.sort(key=lambda c: (c[2] is None, -c[0])); keep = []      # one for each tenth of a degree: a place with an hour first, then the highest
    for h, key, t, la, lo, name, land, kind in coast:
        if key in seen:
            continue
        seen.add(key); keep.append([round(la, 3), round(lo, 3), round(h, 2), t, name, land, kind])
    write("wave.json", {"format": "pelagos-wave", "version": 1, "event": "Tōhoku, 11 March 2011", "began": "2011-03-11T05:46:24Z", "magnitude": 9.1,
        "lift": {"what": "Metres the sea floor rose, after Okada (1985), from the finite-fault solution of USGS made from earthquake waves alone", "lat0": float(lat[0]), "lon0": float(lon[0]), "step": round(float(lat[1] - lat[0]), 6), "rows": len(lat), "cols": len(lon), "scale": 0.001, "values": np.rint(up / 0.001).astype(int).ravel().tolist()},
        "buoys": buoys, "coast": keep, "stats": {k: v for k, v in scores["0.2 degrees"].items() if k not in ("buoys", "left out")} | {"records": len(rows)},
        "sources": ["USGS finite fault usp000hvnu", "NOAA NCEI, DART records of March 2011", "NOAA NCEI/WDS Global Historical Tsunami Database, event 5413"]})
    print(len(buoys), "buoys,", len(keep), "places on coasts,", sum(c[3] is not None for c in keep), "with an hour; highest", max(keep, key=lambda c: c[2]))


DAY0 = D.date(2010, 4, 20)
LATIN = {"Lepidochelys kempii": "Kemp's ridley turtle", "Chelonia mydas": "green turtle", "Caretta caretta": "loggerhead turtle", "Eretmochelys imbricata": "hawksbill turtle", "Tursiops truncatus": "bottlenose dolphin", "Stenella sp.": "dolphin, genus Stenella",
         "Physter macrocephalus": "sperm whale", "Kogia sp.": "dwarf or pygmy sperm whale", "Peponocephala electra": "melon-headed whale"}


def birds():
    """Every row of the Trustees' list of birds (xlsx, read as the zip of XML that it is)."""
    z = zipfile.ZipFile(DATA / "life" / "birds.xlsx"); a = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"; words = ["".join(t.text or "" for t in i.iter(a + "t")) for i in E.fromstring(z.read("xl/sharedStrings.xml"))]; head = None
    for r in E.fromstring(z.read("xl/worksheets/sheet1.xml")).iter(a + "row"):
        cells = {re.match("[A-Z]+", c.get("r"))[0]: (words[int(c.find(a + "v").text)] if c.get("t") == "s" else c.find(a + "v").text) for c in r if c.find(a + "v") is not None}
        if head is None:
            head = cells; continue
        yield {head[k]: v for k, v in cells.items() if k in head}


# Square miles closed to all fishing, as NOAA printed them (fisheries.noaa.gov, "Size and Percent Coverage of Fishing Area Closures").
CLOSED = {f"2010{k:04d}": v for k, v in {502: 6817, 507: 10807, 511: 16027, 512: 17651, 514: 19377, 517: 24241, 518: 45728, 521: 48005, 525: 54096, 528: 60683, 531: 61854, 601: 75920, 602: 88522, 604: 78182, 605: 78603, 607: 78264, 616: 80806, 621: 86985,
    623: 78597, 628: 80228, 704: 81181, 712: 84101, 713: 83927, 722: 57539, 810: 52395, 827: 48114, 902: 43000, 903: 39885, 921: 31915, 1001: 26287, 1005: 23360, 1015: 16481, 1022: 9444, 1115: 1041}.items()}


def square_miles(p):
    q = np.roll(p, -1, 0); return abs((np.radians(q[:, 0] - p[:, 0]) * (2 + np.sin(np.radians(p[:, 1])) + np.sin(np.radians(q[:, 1])))).sum()) * 6371.0088**2 / 2 / 2.589988


def life():
    """kind 0 bird, 1 turtle, 2 dolphin or whale; oil: 1 seen on it, 0 looked and not seen, -1 the record does not say; alive: 1, 0, or -1."""
    import shapefile
    names, rows, lost, counts = [], [], C.Counter(), C.Counter(); name = lambda s: names.index(s) if s in names else names.append(s) or len(names) - 1      # noqa: E731
    for b in birds():
        counts["birds"] += 1; oil = b.get("Oiling", "N/D"); seen = 0 if oil.startswith("Not") else -1 if oil == "N/D" else 1; counts[f"birds, oil {seen}"] += 1; sp = b.get("Species", "Unknown").strip()
        try:
            la, lo, day = float(b["Latitude"]), float(b["Longitude"]), int(float(b["Date Collected"]))
        except (KeyError, ValueError):
            lost["birds without a place or a day"] += 1; continue
        sp = " ".join(reversed(sp.split("; "))).capitalize() if "; " in sp else "Bird, kind unknown" if sp == "Unknown" else sp; rows.append([(D.date(1899, 12, 30) + D.timedelta(day) - DAY0).days, la, lo, 0, name(sp), seen, -1])
    for kind, folder in ((1, "Turtles"), (2, "Marine_Mammals")):
        r = shapefile.Reader(glob.glob(str(DATA / "life" / folder / "*Cumulative.shp"))[0])
        for x in (q.as_dict() for q in r.records()):
            counts[folder] += 1; sp = LATIN.get(x["Species"], "turtle, kind unknown" if kind == 1 else "dolphin or whale, kind unknown"); alive = 1 if x["Alive"] == "Y" else 0; counts[f"{folder}, alive {alive}"] += 1; rows.append([(x["obsDate"] - DAY0).days, x["Latitude"], x["Longitude"], kind, name(sp[0].upper() + sp[1:]), -1, alive])
    rows.sort(key=lambda r: r[0]); shut = []; worst = 0
    for f in sorted(glob.glob(str(DATA / "life" / "2010*" / "*.shp")) + glob.glob(str(DATA / "life" / "2011*" / "*.shp"))):
        day = Path(f).parent.name; r = shapefile.Reader(f); rings = []
        if max(map(abs, r.bbox)) > 360:
            lost[f"closure of {day}: not in degrees"] += 1; continue
        # From August on a file holds the waters opened again as well, often without saying which is which: NOAA's printed table decides.
        said = [" ".join(str(v) for v in q) for q in r.records()]; size = [sum(square_miles(np.array(s.points)[i:j, :2]) for i, j in zip([*s.parts], [*s.parts[1:], len(s.points)])) for s in r.shapes()]; ok = [i for i, t in enumerate(said) if "Open" not in t and "Royal Red" not in t]; want = CLOSED.get(day)
        if want:
            ok = min((c for n in range(1, len(ok) + 1) for c in combinations(ok, n)), key=lambda c: abs(sum(size[i] for i in c) - want)); off = sum(size[i] for i in ok) / want - 1
            if abs(off) > 0.02:
                raise SystemExit(f"closure of {day}: {off:+.1%} off NOAA's table")
            worst = max(worst, abs(off))
        for s in (r.shape(i) for i in ok):
            p = np.array(s.points)[:, :2]; parts = [*s.parts, len(p)]
            for i, j in zip(parts, parts[1:]):
                q = thin(p[i:j], 0.02)
                if len(q) > 3 and np.ptp(q[:, 0]) * np.ptp(q[:, 1]) > 0.02:
                    rings.append(np.round(q[:, ::-1], 2).tolist())
        shut.append({"day": (D.date(int(day[:4]), int(day[4:6]), int(day[6:8])) - DAY0).days, "rings": rings})
    print(dict(counts), dict(lost), len(rows), "rows;", len(shut), "closures,", sum(len(r) for s in shut for r in s["rings"]), "corners; areas within", f"{worst:.2%} of NOAA's table")
    write("life.json", {"format": "pelagos-life", "version": 1, "day0": str(DAY0), "names": names, "found": {"columns": ["day", "lat x 1000", "lon x 1000", "kind", "name", "oil", "alive"], "rows": [[r[0], round(r[1] * 1000), round(r[2] * 1000), *r[3:]] for r in rows]},
        "shut": shut, "counts": {k: v for k, v in sorted(counts.items())}, "left_out": dict(lost), "sources": ["US Fish and Wildlife Service, DWH NRDA Collected Dead Birds", "NOAA, turtles and marine mammals found, cumulative to 19 October 2010 (NCEI)", "NOAA, waters closed to fishing, 2 May 2010 to 19 April 2011 (NCEI)"]})


def thin(p, tol):
    """Douglas-Peucker, for a closed ring too."""
    if len(p) < 5:
        return p
    keep = np.zeros(len(p), bool); keep[[0, -1]] = True; far = int(np.argmax(np.hypot(*(p - p[0]).T))); keep[far] = True; todo = [(0, far), (far, len(p) - 1)]
    while todo:
        a, b = todo.pop()
        if b - a < 2:
            continue
        d = p[b] - p[a]; q = p[a + 1:b] - p[a]; n = np.hypot(*d); e = np.abs(q[:, 0] * d[1] - q[:, 1] * d[0]) / n if n > 0 else np.hypot(*q.T); i = int(np.argmax(e))
        if e[i] > tol:
            keep[a + 1 + i] = True; todo += [(a, a + 1 + i), (a + 1 + i, b)]
    return p[keep]


# Spills that happened: name, year, where in words, latitude, longitude, tonnes, NOAA IncidentNews number. Tonnes: ITOPF, Oil Tanker Spill Statistics, table of major
# spills; they include what burned or stayed in the wreck. Places: NOAA IncidentNews. Two are corrected: Seven Stones Reef is where Torrey Canyon struck (IncidentNews has it 95 km
# further east), and Haven burned off Arenzano (IncidentNews gives a round 44.33 N, 9.00 E). Ixtoc I was a well, Wakashio a bulk carrier: neither is in ITOPF's table.
PAST = [
    ("Torrey Canyon", 1967, "off Cornwall", 50.05, -6.13, 119000, 6201), ("Sea Star", 1972, "in the Gulf of Oman", 25.30, 57.57, 115000, 6216), ("Jakob Maersk", 1975, "off Porto", 41.15, -8.83, 88000, 6221),
    ("Amoco Cadiz", 1978, "off Brittany", 48.58, -4.72, 223000, 6241), ("Ixtoc I", 1979, "in the Bay of Campeche", 19.41, -92.33, None, 6250), ("Exxon Valdez", 1989, "in Alaska", 60.84, -146.88, 37000, 6683),
    ("Haven", 1991, "off Genoa", 44.33, 8.75, 144000, 6801), ("Katina P", 1992, "off Mozambique", -25.58, 32.98, 66700, 6884), ("Prestige", 2002, "off Galicia", 42.32, -12.32, 63000, 7804),
    ("Hebei Spirit", 2007, "off Korea", 36.83, 126.04, None, 7733), ("Sanchi", 2018, "in the East China Sea", 31.53, 124.98, None, 9646), ("Wakashio", 2020, "on a reef of Mauritius", -20.44, 57.74, None, 10139),
]


def past():
    out = [{"name": n, "year": y, "where": w, "at": [la, lo], "tonnes": t, "url": f"https://incidentnews.noaa.gov/incident/{i}"} for n, y, w, la, lo, t, i in PAST]
    (OUT / "past.json").write_text(json.dumps({"format": "pelagos-past", "version": 1, "sources": ["Places: NOAA IncidentNews", "Tonnes: ITOPF, Oil Tanker Spill Statistics"], "spills": out}, indent=1) + "\n", "utf-8", newline="\n")


LANDS = dict(x.split("=") for x in """ALA=Åland|ARG=Argentina|ASM=American Samoa|ATA=Antarctica|AUS=Australia|BEL=Belgium|BMU=Bermuda|BRA=Brazil|CAN=Canada|CCK=Cocos Islands|CHL=Chile|CHN=China|COK=Cook Islands|CUB=Cuba|DEU=Germany|DNK=Denmark|ECU=Ecuador|ESP=Spain|FIN=Finland|FJI=Fiji|FRA=France|GBR=Great Britain|GEO=Georgia|GRC=Greece|GUM=Guam|HKG=Hong Kong|HRV=Croatia|IND=India|ISL=Iceland|ITA=Italy|JPN=Japan|KIR=Kiribati|KOR=Korea|LTU=Lithuania|MDV=Maldives|MHL=Marshall Islands|MLT=Malta|MUS=Mauritius|MYS=Malaysia|NLD=Netherlands|NOR=Norway|NZL=New Zealand|PAN=Panama|PHL=Philippines|PLW=Palau|PRI=Puerto Rico|PRT=Portugal|PYF=French Polynesia|RUS=Russia|SGP=Singapore|SJM=Svalbard|SWE=Sweden|THA=Thailand|TON=Tonga|TZA=Tanzania|UMI=US islands|URY=Uruguay|USA=USA|VIR=Virgin Islands|VUT=Vanuatu""".split("|"))


def gauges():
    """PSMSL's table of measured trends, relative to the ground: records of 30 years and more that reach 2015, known to 1 mm a year or better.

    curl -L https://psmsl.org/products/trends/trends.txt -o data/arrivals/trends/trends.txt
    """
    raw = (ROOT / "data" / "arrivals" / "trends" / "trends.txt").read_text("utf-8", errors="replace"); rows, read, short = [], 0, 0
    for line in raw.splitlines():
        m = re.match(r"\s*(\d+)\s+(?:\d+\s+)?(\d+)\s+(\d{4}) - (\d{4})\s+(-?[\d.]+) \+-\s*([\d.]+)\s+[\d.]+\s+\S+\s+\S+\s+\S+\s+(-?[\d.]+)\s+(-?[\d.]+) (\S+) (.*?)\s*$", line)
        if not m:
            continue
        read += 1; i, n, a, b, mm, pm, la, lo, land, name = m.groups()
        if int(n) < 30 or int(b) < 2015 or float(pm) > 1:
            short += 1; continue
        name = re.sub(r"\s+", " ", re.sub(r"\s+([A-Z]|II|III|2|3)$|, [A-Z]{2}$", "", name)).title().replace("'S", "'s"); rows.append([round(float(la), 2), round(float(lo), 2), float(mm), float(pm), int(a), int(b), int(n), name, LANDS[land]])
    rows.sort(key=lambda r: r[4]); date = re.search(r"Last update (.+)", raw)[1].strip()
    (OUT / "gauges.json").write_text(json.dumps({"format": "pelagos-gauges", "version": 1, "source": f"Permanent Service for Mean Sea Level (PSMSL), table of relative trends of {date}, https://psmsl.org/products/trends/", "kept": "30 years and more, reaching 2015, standard error at most 1 mm a year", "in_the_table": read, "left_out": short, "columns": ["lat", "lon", "mm a year", "standard error", "from", "to", "years with data", "name", "country"], "gauges": rows}, ensure_ascii=False, separators=(",", ":")) + "\n", "utf-8", newline="\n")
    print(read, "read,", len(rows), "kept,", sum(r[2] < 0 for r in rows), "falling")


if __name__ == "__main__":
    {"wave": wave, "life": life, "past": past, "gauges": gauges}[sys.argv[1]]()
