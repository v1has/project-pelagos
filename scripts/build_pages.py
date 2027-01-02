"""Write the pages that can be read without running the globe (docs/discovery.md).

    python scripts/build_pages.py [--check]

The globe requires JavaScript and WebGL2. These pages describe Pelagos, its findings and
its limits in plain HTML. The findings use the committed experiment scores.

Writes web/about/, web/findings/*/, web/places/, web/sitemap.xml and web/llms.txt, and the part of
web/index.html between the two "pages:" marks. --check only compares (tests/test_pages.py does the same).
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from html import escape
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "web"
SITE = "https://v1has.github.io/project-pelagos/"
REPO = "https://github.com/v1has/project-pelagos"
RAW = "https://raw.githubusercontent.com/v1has/project-pelagos/main/"
CSP = ("default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; "
       "object-src 'none'; base-uri 'none'; form-action 'none'")

ONE_LINE = ("Pelagos is a free, open-source observatory of wind and sea in the browser: a GraphCast wind forecast, "
            "HYCOM ocean currents, sea-surface height, the seafloor and the geoid on one interactive globe.")
LIMIT = ("The main wind and ocean datasets cover 1 to 11 January 2022. Pelagos presents historical research and "
         "educational scenarios. Its wind and ocean fields come from separate models.")


def load(path: str):
    return json.loads((ROOT / path).read_text(encoding="utf-8"))


def places() -> list[dict]:
    """The named places of the globe, from web/src/places.js."""
    out = []
    for line in (WEB / "src" / "places.js").read_text(encoding="utf-8").splitlines():
        m = re.match(r'\s*\{ id: "(\w+)", name: "([^"]+)", at: \[([-\d.]+), ([-\d.]+)\].*note: "([^"]+)" \},?$', line)
        if m:
            out.append({"id": m[1], "name": m[2], "lat": float(m[3]), "lon": float(m[4]), "note": m[5]})
    return out


# ---------------------------------------------------------------- words and numbers
def f1(x: float) -> str:
    return f"{x:.1f}".replace("-", "−")


def f2(x: float) -> str:
    return f"{x:.2f}".replace("-", "−")


def span(ci) -> str:
    return f"{f1(ci[0])} to {f1(ci[1])}"


def latlon(lat: float, lon: float) -> str:
    return f"{abs(lat):g}° {'N' if lat >= 0 else 'S'}, {abs(lon):g}° {'E' if lon >= 0 else 'W'}"


def table(head: list[str], rows: list[list[str]], caption: str) -> str:
    th = "".join(f'<th scope="col">{h}</th>' for h in head)
    body = "\n".join("<tr>" + "".join(f'<th scope="row">{c}</th>' if i == 0 else f"<td>{c}</td>" for i, c in enumerate(r)) + "</tr>" for r in rows)
    return f'<div class="wide"><table>\n<caption>{caption}</caption>\n<thead><tr>{th}</tr></thead>\n<tbody>\n{body}\n</tbody>\n</table></div>'


# ---------------------------------------------------------------- drawings: plain SVG, no script, colours in read.css
def lines_svg(xs, series, *, w=720, h=380, ymax, ystep, xticks, xname, yname, title) -> str:
    """series: [(css class, name, values, above)]. Names stand at the line ends; points carry their values as titles."""
    l, r, t, b = 56, 14, 44, 76
    X = lambda v: l + (w - l - r) * (v - xs[0]) / (xs[-1] - xs[0])  # noqa: E731
    Y = lambda v: h - b - (h - t - b) * v / ymax  # noqa: E731
    o = [f'<svg viewBox="0 0 {w} {h}" role="img" aria-label="{escape(title, quote=True)}">']
    v = 0
    while v <= ymax + 1e-9:
        o.append(f'<line class="grid" x1="{l}" x2="{w - r}" y1="{Y(v):.1f}" y2="{Y(v):.1f}"/><text x="{l - 8}" y="{Y(v) + 5:.1f}" text-anchor="end">{v:g}</text>')
        v += ystep
    for x, name in xticks:
        o.append(f'<text x="{X(x):.1f}" y="{h - b + 30}" text-anchor="middle">{name}</text>')
    o.append(f'<text x="0" y="22">{yname}</text><text x="{(l + w - r) / 2:.0f}" y="{h - 8}" text-anchor="middle">{xname}</text>')
    for cls, name, vals, above in series:
        pts = " ".join(f"{X(x):.1f},{Y(y):.1f}" for x, y in zip(xs, vals))
        o.append(f'<polyline class="{cls}" points="{pts}"/>')
        o += [f'<circle class="{cls}" cx="{X(x):.1f}" cy="{Y(y):.1f}" r="7"><title>{escape(name)}, {x:g} h: {y:.2f}</title></circle>' for x, y in zip(xs, vals)]
        o.append(f'<text class="name" x="{w - r}" y="{Y(vals[-1]) + (-18 if above else 84):.1f}" text-anchor="end">{escape(name)}</text>')
    return "\n".join(o + ["</svg>"])


def bars_svg(rows, *, w=720, unit, title) -> str:
    """rows: [(css class, name, value)], one bar each, value at its end."""
    r, step, th = 130, 66, 18
    h, top = step * len(rows), max(v for _, _, v in rows)
    o = [f'<svg viewBox="0 0 {w} {h}" role="img" aria-label="{escape(title, quote=True)}">']
    for i, (cls, name, v) in enumerate(rows):
        y, n = i * step, (w - r) * v / top
        o.append(f'<text class="name" x="10" y="{y + 28}">{escape(name)}</text><rect class="{cls}" x="0" y="{y + 38}" width="{n:.1f}" height="{th}"/>'
                 f'<text class="name" x="{n + 10:.1f}" y="{y + 55}">{v:.1f} {unit}</text>')
    o.append(f'<line class="base" x1="0.5" x2="0.5" y1="0" y2="{h}"/>')
    return "\n".join(o + ["</svg>"])


# ---------------------------------------------------------------- the frame of every page
def ld(*things: dict) -> str:
    # "</" must not end the script element early.
    text = json.dumps({"@context": "https://schema.org", "@graph": list(things)}, ensure_ascii=False, indent=1).replace("</", "<\\/")
    return f'<script type="application/ld+json">\n{text}\n</script>'


def head_tags(title: str, description: str, path: str, kind: str = "article") -> str:
    t, d = escape(title, quote=True), escape(description, quote=True)
    return "\n".join([
        f'<link rel="canonical" href="{SITE}{path}">',
        f'<meta property="og:type" content="{kind}">', '<meta property="og:site_name" content="Pelagos">',
        f'<meta property="og:title" content="{t}">', f'<meta property="og:description" content="{d}">',
        f'<meta property="og:url" content="{SITE}{path}">', f'<meta property="og:image" content="{SITE}assets/card.jpg">',
        '<meta property="og:image:width" content="1200">', '<meta property="og:image:height" content="630">',
        '<meta property="og:image:alt" content="The Gulf Stream on the Pelagos globe: the sea surface drawn as hills, with the current running along the slope">',
        '<meta name="twitter:card" content="summary_large_image">'])


PAGES = [("about/", "About"), ("findings/ocean-drift/", "Ocean drift"), ("findings/graphcast/", "GraphCast"), ("places/", "Places")]


def page(path: str, title: str, description: str, body: str, things: list[dict]) -> str:
    up = "../" * path.count("/")
    nav = "".join(f'<a href="{up}{p}"{" aria-current=page" if p == path else ""}>{n}</a>' for p, n in PAGES)
    crumb = {"@type": "BreadcrumbList", "itemListElement": [
        {"@type": "ListItem", "position": 1, "name": "Pelagos", "item": SITE},
        {"@type": "ListItem", "position": 2, "name": title, "item": SITE + path}]}
    return f"""<!DOCTYPE html>
<!-- written by scripts/build_pages.py; change it there -->
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="{CSP}">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="text-scale" content="scale">
<title>{escape(title)} · Pelagos</title>
<meta name="description" content="{escape(description, quote=True)}">
{head_tags(title, description, path)}
<link rel="preload" href="{up}fonts/geologica-latin.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="{up}src/read.css">
{ld(*things, crumb)}
</head>
<body>
<header><a class="home" href="{up}">Pelagos</a><nav aria-label="Pages">{nav}</nav></header>
<main>
{body.strip()}
</main>
<footer>
<p><a class="go" href="{up}">Open the globe</a></p>
<p>{LIMIT}</p>
<p><a href="{REPO}">Source code</a> is available under the MIT licence. See <a href="{REPO}/blob/main/ATTRIBUTION.md">data sources and terms</a>.</p>
</footer>
</body>
</html>
"""


# ---------------------------------------------------------------- schema.org
def app() -> dict:
    return {"@type": "WebApplication", "@id": SITE + "#app", "name": "Pelagos", "url": SITE, "description": ONE_LINE + " " + LIMIT,
            "applicationCategory": "EducationalApplication", "operatingSystem": "Any with a WebGL2 browser", "isAccessibleForFree": True,
            "offers": {"@type": "Offer", "price": "0", "priceCurrency": "USD"}, "license": f"{REPO}/blob/main/LICENSE",
            "image": SITE + "assets/card.jpg", "sameAs": [REPO],
            "about": ["ocean currents", "wind forecasts", "GraphCast", "sea surface height", "bathymetry", "geoid"]}


def code() -> dict:
    return {"@type": "SoftwareSourceCode", "name": "project-pelagos", "codeRepository": REPO, "programmingLanguage": ["Python", "JavaScript", "GLSL"],
            "license": f"{REPO}/blob/main/LICENSE"}


def dataset(name, description, path, files, variables, place, based) -> dict:
    return {"@type": "Dataset", "name": name, "description": description, "url": SITE + path, "isAccessibleForFree": True,
            "temporalCoverage": "2022-01-01T06:00Z/2022-01-11T06:00Z", "spatialCoverage": {"@type": "Place", "name": place},
            "variableMeasured": variables, "isBasedOn": based,
            "distribution": [{"@type": "DataDownload", "encodingFormat": "application/json", "contentUrl": RAW + f} for f in files]}


def article(title, description, path) -> dict:
    return {"@type": "TechArticle", "headline": title, "description": description, "url": SITE + path,
            "image": SITE + "assets/card.jpg", "about": {"@id": SITE + "#app"}}


# ---------------------------------------------------------------- the pages
def drift(d15: dict, d0: dict) -> tuple[str, str, str, str, list[dict]]:
    path, title = "findings/ocean-drift/", "Can an ocean model tell where a drifting buoy will go?"
    k, z, n = d15["leads"]["72"], d0["leads"]["72"], d15["drifters"]
    gain, stay = k["frozen_minus_evolving_km"], k["stay_minus_evolving_km"]
    short = (f"Against {n} real NOAA drifters, currents from the HYCOM model that change with time beat currents frozen at release by a median "
             f"{f1(gain['median'])} km after three days (95% interval {span(gain['ci95'])}). They are not clearly better than assuming that the buoy stays put.")
    rows = [[f"{h} h", str(c["cases"]), *(f1(c["median_km"][m]) for m in ("evolving", "frozen", "stay")),
             f"{f1(c['frozen_minus_evolving_km']['median'])} ({span(c['frozen_minus_evolving_km']['ci95'])})",
             f"{f1(c['stay_minus_evolving_km']['median'])} ({span(c['stay_minus_evolving_km']['ci95'])})"] for h, c in d15["leads"].items()]
    m = k["median_km"]
    body = f"""
<h1>{title}</h1>
<p class="answer">Partly. {short}</p>
<figure>
{bars_svg([("one", "changing currents", m["evolving"]), ("two", "assuming no motion", m["stay"]), ("two", "currents frozen at release", m["frozen"])], unit="km", title="Median distance from the real drifter after 72 hours, in kilometres")}
<figcaption>Median distance between the predicted and the real position after 72 hours. {n} drifters, {k["cases"]} cases, currents at 15 m depth.</figcaption>
</figure>
<h2>What was compared</h2>
<p>A virtual particle was let go where a real drifter was, and followed for three days in three ways: in currents that keep changing, in currents held at their state at release, and not moving at all. The one that ends closest to the real drifter is the best prediction. The plan, with its main number, was <a href="{REPO}/blob/main/docs/experiments/drifters-plan.md">written down before any track was compared</a>.</p>
{table(["Time", "Cases", "Changing", "Frozen", "No motion", "Gain over frozen (95%)", "Gain over no motion (95%)"], rows, "Median distance from the drifter in km, North Atlantic, 1 to 11 January 2022, 15 m depth")}
<p class="note">A gain is the median over cases of the difference in error, so it is not the difference of the medians. Changing currents win against frozen ones in {k["evolving_beats_frozen"]:.0%} of cases at 72 h, and against no motion in {k["evolving_beats_stay"]:.0%}.</p>
<h2>What follows from it</h2>
<ul>
<li><strong>Letting the currents change helps.</strong> The interval at 72 hours excludes zero.</li>
<li><strong>Beating “it stays put” is harder.</strong> The gain is {f1(stay["median"])} km, with an interval of {span(stay["ci95"])}, which includes zero.</li>
<li><strong>Depth matters.</strong> These drifters hang from a drogue at 15 m. Compared with currents at the surface, the error after 72 hours grows from {f1(m["evolving"])} to {f1(z["median_km"]["evolving"])} km.</li>
<li><strong>Neighbouring particles are not an error bar.</strong> How far particles released nearby spread says little about how wrong the prediction is.</li>
</ul>
<h2>Limits</h2>
<ul>
<li>One window of ten days, one winter, one ocean basin.</li>
<li>HYCOM takes in ocean observations, so this is a hindcast with analysed currents. It does not measure how good a forecast is.</li>
<li>The currents are samples every 0.24° of a 0.08° model, which weakens eddies.</li>
<li>Drifters slip slightly with the wind, even with a drogue.</li>
</ul>
<h2>Sources and data</h2>
<ul>
<li>Currents: HYCOM GOFS 3.1 (GLBy0.08, experiment 93.0), <a href="https://www.hycom.org">hycom.org</a>.</li>
<li>Drifters: NOAA Global Drifter Program, 6-hourly positions, <a href="https://doi.org/10.25921/7ntx-z961">doi:10.25921/7ntx-z961</a>.</li>
<li>Full method, checks and follow-ups: <a href="{REPO}/blob/main/docs/experiments/drifters-results.md">results document</a>. Numbers as JSON: <a href="{RAW}docs/experiments/drifters-results-15m.json">15 m</a>, <a href="{RAW}docs/experiments/drifters-results-0m.json">surface</a>.</li>
</ul>
<p><a class="go" href="../../?lab=ocean">Let a particle go yourself</a></p>
"""
    things = [article(title, short, path), dataset(
        "HYCOM particle tracks against NOAA drifters, January 2022", short, path,
        ["docs/experiments/drifters-results-15m.json", "docs/experiments/drifters-results-0m.json"],
        ["distance between predicted and observed drifter position (km)"], "North Atlantic",
        ["https://www.hycom.org", "https://doi.org/10.25921/7ntx-z961"])]
    return path, title, short, body, things


def graphcast(s: dict) -> tuple[str, str, str, str, list[dict]]:
    path, title = "findings/graphcast/", "How accurate is GraphCast_small over ten days?"
    at = {h: i for i, h in enumerate(s["lead_hours"])}
    v, p, k = s["vector_rmse"], s["persistence_vector_rmse"], s["skill_vs_persistence"]
    reg = s["regional_vector_rmse"]
    short = (f"In one ten-day forecast from 1 January 2022, 06 UTC, the error of the 10 m wind (vector RMSE against ERA5) grew from {f2(v[0])} m/s "
             f"at 6 hours to {f2(v[-1])} m/s at 10 days. GraphCast_small stayed ahead of persistence at all {len(v)} steps, with a skill of "
             f"{f2(k[at[24]])} on day 1 and {f2(k[-1])} on day 10. This is a single case, not a benchmark.")
    days = [6, *range(24, 241, 24)]
    rows = [[f"{h} h", f2(v[at[h]]), f2(p[at[h]]), f2(k[at[h]]), f2(s["speed_mae"][at[h]]), f2(reg["tropics_20S_20N"][at[h]]),
             f2(reg["nh_extratropics_20N_90N"][at[h]]), f2(reg["sh_extratropics_90S_20S"][at[h]])] for h in days]
    body = f"""
<h1>{title}</h1>
<p class="answer">{short}</p>
<figure>
{lines_svg(s["lead_hours"], [("one", "GraphCast_small", v, False), ("two", "persistence", p, True)], ymax=10, ystep=2, xticks=[(24 * d, d) for d in range(1, 11)], xname="days ahead", yname="m/s", title="Error of the 10 m wind by lead time, for GraphCast_small and for persistence")}
<figcaption>Vector RMSE of the 10 m wind against ERA5, weighted by area, every 6 hours. Persistence assumes that the wind stays as it was at the start.</figcaption>
</figure>
{table(["Lead", "GraphCast_small", "Persistence", "Skill", "Speed error (MAE)", "Tropics", "North of 20° N", "South of 20° S"], rows, "Error of the 10 m wind in m/s. Skill is 1 − error / persistence error. The last three columns are GraphCast_small by region")}
<h2>What was run</h2>
<p>GraphCast_small is the 1° version of GraphCast, a machine-learning weather model by Google DeepMind. Pelagos ran the published weights for 40 steps of 6 hours on an ordinary 4-core CPU of GitHub Actions. That took 22 minutes and 5.9 GB of memory. The scores were computed twice, by the runner and again from the exported fields, and agree to within 0.0001 m/s.</p>
<h2>What it shows</h2>
<ul>
<li><strong>Error grows fastest in the storm tracks.</strong> By day 10 it is {f1(reg["sh_extratropics_90S_20S"][-1])} m/s south of 20° S and {f1(reg["tropics_20S_20N"][-1])} m/s in the tropics.</li>
<li><strong>The wind weakens with lead time.</strong> The mean speed is {f2(abs(s["speed_bias"][0]))} m/s too low at 6 hours and {f2(abs(s["speed_bias"][-1]))} m/s too low at 10 days. One case does not establish this as a rule.</li>
</ul>
<h2>Limits</h2>
<ul>
<li>One start date. A score that can be compared with others needs many, over all seasons.</li>
<li>The reference is ERA5, the reanalysis the model was trained to imitate on other years. It is not a set of independent observations.</li>
<li>Not an official Google product, and not a replacement for the forecasts and warnings of a weather service.</li>
</ul>
<h2>Sources and data</h2>
<ul>
<li>Model: Lam and others (2023), Science 382, 1416 to 1421, <a href="https://doi.org/10.1126/science.adi2336">doi:10.1126/science.adi2336</a>.</li>
<li>Reference: ERA5, Hersbach and others (2020). Contains modified Copernicus Climate Change Service information.</li>
<li>Full report with error maps: <a href="{REPO}/blob/main/docs/milestones/m2-forecast.md">milestone 2</a>. All 40 steps as JSON: <a href="{RAW}docs/milestones/m2-scores.json">scores</a>.</li>
<li>Run it yourself: <a href="https://colab.research.google.com/github/v1has/project-pelagos/blob/main/notebooks/graphcast_small_reproduction.ipynb">Colab notebook</a>.</li>
</ul>
<p><a class="go" href="../../?place=storms">See the forecast go wrong over the North Atlantic</a></p>
"""
    things = [article(title, short, path), dataset(
        "Verification of a 10-day GraphCast_small wind forecast, 1 January 2022", short, path, ["docs/milestones/m2-scores.json"],
        ["10 m wind vector RMSE (m/s)", "10 m wind speed MAE (m/s)", "skill against persistence"], "Global",
        ["https://doi.org/10.1126/science.adi2336", "https://doi.org/10.1002/qj.3803"])]
    return path, title, short, body, things


def about(drift_short: str, gc_short: str) -> tuple[str, str, str, str, list[dict]]:
    path, title = "about/", "About Pelagos"
    qa = [
        ("What browser do I need?", "The interactive globe requires JavaScript and WebGL2. The research pages work in a standard browser without either."),
        ("Can I reproduce the results?", "The findings link to the experiment plans, results, source code and a Colab notebook."),
    ]
    src = [
        ["Wind at 10 m", "GraphCast_small, run by Pelagos; ERA5 as reference", "prediction; reanalysis", "1 to 11 January 2022"],
        ["Surface currents", "HYCOM GOFS 3.1", "model analysis and short forecasts", "1 to 11 January 2022"],
        ["Where wind drives the sea", "ERA5 wind with HYCOM currents", "computed by Pelagos", "mean of those ten days"],
        ["Where water parts", "HYCOM currents", "computed by Pelagos (Lyapunov exponent, 72 h)", "3 to 6 January 2022"],
        ["Height of the sea", "HYCOM GOFS 3.1", "model analysis", "5 January 2022, 12 UTC"],
        ["Seafloor", "SRTM15+ v2.7", "soundings and satellite gravity", "no date"],
        ["Shape of level (geoid)", "EGM2008", "gravity model", "no date"],
        ["Drifting buoys", "NOAA Global Drifter Program", "measured", "January 2022"],
        ["Earthquakes", "USGS, magnitude 4.5 and above", "measured", "one month"],
    ]
    body = f"""
<h1>{title}</h1>
<p class="answer">{ONE_LINE}</p>
<p>{LIMIT}</p>
<h2>What one can do with it</h2>
<ul>
<li>Combine any colour, shape and movement on the globe, from the wind down to the shape of gravity.</li>
<li>Pour dye into the sea and watch the currents pull it apart.</li>
<li>Let particles go and compare them with <a href="../findings/ocean-drift/">real drifting buoys</a>.</li>
<li>Cut the Earth along any line and see the seafloor beneath it, and copy the profile as CSV.</li>
<li>Compare <a href="../findings/graphcast/">a ten-day AI wind forecast</a> with what the reference says happened.</li>
<li>Visit <a href="../places/">named places</a> such as the Gulf Stream or the Mariana Trench, or take the <a href="../?shore=travel">eight-stop tour</a>.</li>
</ul>
<p>The <a href="../?shore=water">guided story</a> includes the <a href="../?shore=oil">2010 Deepwater Horizon oil spill</a>, ocean plastic, the 2011 Tōhoku tsunami and sea-level scenarios. The oil-spill chapter separates the observations and NOAA forecast from the model reconstructions.</p>
<h2>What it found</h2>
<p><strong><a href="../findings/ocean-drift/">Can an ocean model tell where a drifting buoy will go?</a></strong> {drift_short}</p>
<p><strong><a href="../findings/graphcast/">How accurate is GraphCast_small over ten days?</a></strong> {gc_short}</p>
<h2>Where the data come from</h2>
{table(["What is shown", "Source", "Kind", "Time"], src, "Only the drifting buoys and the earthquakes are measured directly")}
<p>What each view can and cannot say is written down in <a href="{REPO}/blob/main/docs/instruments.md">a document of its own</a>.</p>
<h2>Questions</h2>
{"".join(f"<h3>{q}</h3>{chr(10)}<p>{a}</p>{chr(10)}" for q, a in qa)}
<h2>How to refer to it</h2>
<p>Pelagos, an observatory of wind and sea (v0.1, December 2026). {SITE} · code: {REPO}</p>
"""
    return path, title, ONE_LINE, body, [app(), code()]


def placelist() -> tuple[str, str, str, str, list[dict]]:
    path, title = "places/", "Places in the sea worth knowing"
    ps = places()
    names = [p["name"] for p in ps]
    short = f"{len(ps)} places of the ocean, what is special about each, and a link that opens it on the globe: {', '.join(names[:5])} and others."
    items = "\n".join(f"""<section id="{p['id']}"><h2>{p['name']}</h2>
<p>{p['note']}</p>
<p class="note">{latlon(p['lat'], p['lon'])} · <a href="../?place={p['id']}">open {p['name']} on the globe</a></p></section>""" for p in ps)
    body = f"""
<h1>{title}</h1>
<p class="answer">{len(ps)} places on the globe of Pelagos, each with what is special about it. The link opens the view that shows it best.</p>
{items}
"""
    things = [{"@type": "ItemList", "name": title, "numberOfItems": len(ps), "itemListElement": [
        {"@type": "ListItem", "position": i + 1, "item": {"@type": "Place", "name": p["name"], "description": p["note"], "url": f"{SITE}?place={p['id']}",
                                                         "geo": {"@type": "GeoCoordinates", "latitude": p["lat"], "longitude": p["lon"]}}} for i, p in enumerate(ps)]}]
    return path, title, short, body, things


# ---------------------------------------------------------------- the front page and the two lists
def front_head() -> str:
    return head_tags("Pelagos, an observatory of wind and sea", ONE_LINE, "", "website") + "\n" + ld(app())


def front_body(ds: str, gs: str) -> str:
    """Stands in index.html. A visitor sees it when the globe cannot start; a crawler without JavaScript always reads it."""
    return f"""<main id="about">
<h1>Pelagos, an observatory of wind and sea</h1>
<p>{ONE_LINE}</p>
<p>{LIMIT}</p>
<h2><a href="findings/ocean-drift/">Can an ocean model tell where a drifting buoy will go?</a></h2>
<p>{ds}</p>
<h2><a href="findings/graphcast/">How accurate is GraphCast_small over ten days?</a></h2>
<p>{gs}</p>
<p><a href="about/">What Pelagos is, its data and its limits</a> · <a href="places/">Places in the sea worth knowing</a> · <a href="{REPO}">Code</a></p>
</main>"""


def sitemap() -> str:
    urls = ["", *(p for p, _ in PAGES)]
    return ('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
            + "".join(f"<url><loc>{SITE}{u}</loc></url>\n" for u in urls) + "</urlset>\n")


def llms(ds: str, gs: str) -> str:
    b = f"{RAW}docs/"
    return f"""# Pelagos

> {ONE_LINE}

{LIMIT} The globe needs WebGL2 and JavaScript; the pages below are plain HTML and say the same in words.

## Findings

- [Can an ocean model tell where a drifting buoy will go?]({SITE}findings/ocean-drift/): {ds}
- [How accurate is GraphCast_small over ten days?]({SITE}findings/graphcast/): {gs}

## Pages

- [What Pelagos is]({SITE}about/): what one can do with it, sources, questions, how to refer to it
- [Places in the sea worth knowing]({SITE}places/): {len(places())} named places with coordinates and a link to each on the globe
- [The globe]({SITE}): interactive. `?place=gulf` opens a place, `?shore=travel` starts the eight-stop tour, `?shore=water` begins the story, and `?lab=ocean` opens the release lab.

## Documents

- [What each view shows, and what it cannot]({b}instruments.md)
- [Drifter experiment, results]({b}experiments/drifters-results.md)
- [Drifter experiment, plan fixed beforehand]({b}experiments/drifters-plan.md)
- [Ten-day GraphCast_small forecast, verification]({b}milestones/m2-forecast.md)
- [Architecture]({b}architecture.md)
- [Data format]({b}data-format.md)

## Data

- [Drifter results, 15 m, JSON]({b}experiments/drifters-results-15m.json)
- [Drifter results, surface, JSON]({b}experiments/drifters-results-0m.json)
- [Forecast scores at all 40 steps, JSON]({b}milestones/m2-scores.json)

## Optional

- [Source code, MIT licence]({REPO})
- [Attribution and terms of the data]({RAW}ATTRIBUTION.md)
"""


def between(text: str, name: str, new: str) -> str:
    a, b = f"<!-- pages:{name} (scripts/build_pages.py) -->", f"<!-- /pages:{name} -->"
    if text.count(a) != 1 or text.count(b) != 1:
        raise SystemExit(f"web/index.html needs one pair of marks for {name}")
    return text[:text.index(a) + len(a)] + "\n" + new + "\n" + text[text.index(b):]


def build() -> dict[str, str]:
    """{path under web/: text} of everything this script is responsible for."""
    d = drift(load("docs/experiments/drifters-results-15m.json"), load("docs/experiments/drifters-results-0m.json"))
    g = graphcast(load("docs/milestones/m2-scores.json"))
    out = {f"{p[0]}index.html": page(*p) for p in (about(d[2], g[2]), d, g, placelist())}
    front = (WEB / "index.html").read_text(encoding="utf-8")
    front = between(between(front, "head", front_head()), "body", front_body(d[2], g[2]))
    return {**out, "index.html": front, "sitemap.xml": sitemap(), "llms.txt": llms(d[2], g[2])}


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--check", action="store_true", help="write nothing; exit 1 if a file is out of date")
    check, old = ap.parse_args().check, 0
    for name, text in build().items():
        f = WEB / name
        if f.is_file() and f.read_text(encoding="utf-8") == text:
            continue
        old += 1
        print(("out of date: " if check else "wrote ") + name)
        if not check:
            f.parent.mkdir(parents=True, exist_ok=True)
            f.write_text(text, encoding="utf-8", newline="\n")
    return 1 if check and old else 0


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    raise SystemExit(main())
