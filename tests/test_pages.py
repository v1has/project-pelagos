"""The pages for reading: up to date with the results, readable without scripts, and with links that lead somewhere."""

import json
import re
import sys
import xml.etree.ElementTree as ET
from html.parser import HTMLParser
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "web"
sys.path.insert(0, str(ROOT / "scripts"))

import build_pages as bp  # noqa: E402

FILES = [f"{p}index.html" for p, _ in bp.PAGES]
ALL = ["index.html", *FILES]


class Reader(HTMLParser):
    """What a crawler that runs no JavaScript gets."""

    def __init__(self, text):
        super().__init__()
        self.text, self.links, self.ids, self.meta, self.ld, self.h1, self.skip, self.inline = [], [], set(), {}, [], 0, None, []
        self.feed(text)

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        self.ids |= {a["id"]} if "id" in a else set()
        self.h1 += tag == "h1"
        if tag in ("a", "link", "img") and (a.get("href") or a.get("src")):
            self.links.append(a.get("href") or a["src"])
        if tag == "meta":
            self.meta[a.get("name") or a.get("property") or a.get("http-equiv")] = a.get("content")
        if tag in ("script", "style"):
            self.skip = "ld" if a.get("type") == "application/ld+json" else tag
            if tag == "style" or (self.skip != "ld" and "src" not in a):
                self.inline.append(tag)
        self.inline += [k for k in a if k == "style" or k.startswith("on")]

    def handle_endtag(self, tag):
        if tag in ("script", "style"):
            self.skip = None

    def handle_data(self, data):
        if self.skip == "ld":
            self.ld.append(data)
        elif not self.skip:
            self.text.append(data)


def read(name):
    return Reader((WEB / name).read_text(encoding="utf-8"))


def test_files_are_what_the_script_writes():
    for name, text in bp.build().items():
        assert (WEB / name).read_text(encoding="utf-8") == text, f"{name}: run python scripts/build_pages.py"


def test_every_named_place_is_listed():
    ids = re.findall(r'^\s*\{ id: "(\w+)", name:', (WEB / "src" / "places.js").read_text(encoding="utf-8"), re.M)
    assert ids == [p["id"] for p in bp.places()] and set(ids) <= read("places/index.html").ids


def test_findings_are_in_the_text_without_scripts():
    want = {"index.html": ["171 real NOAA drifters", "8.6 km", "6.7 to 10.6", "6.26 m/s", "historical research"],
            "findings/ocean-drift/index.html": ["8.6 (6.7 to 10.6)", "2.3 (−0.9 to 5.2)", "29.7", "42.0", "31.1"],
            "findings/graphcast/index.html": ["0.92", "6.26", "0.78", "0.27", "single case, not a benchmark"]}
    for name, words in want.items():
        text = " ".join(" ".join(read(name).text).split())
        assert not [w for w in words if w not in text], name


def test_scores_file_matches_the_published_table():
    s = json.loads((ROOT / "docs/milestones/m2-scores.json").read_text(encoding="utf-8"))
    rows = re.findall(r"^\| (\d+) \| [\d.]+ \| [\d.]+ \| ([\d.]+) \| ([\d.]+) \| ([\d.]+) \| ([\d.]+) \|$",
                      (ROOT / "docs/milestones/m2-forecast.md").read_text(encoding="utf-8"), re.M)
    assert len(rows) == 11
    for h, *vals in rows:
        i = s["lead_hours"].index(int(h))
        got = [s[k][i] for k in ("vector_rmse", "speed_mae", "persistence_vector_rmse", "skill_vs_persistence")]
        assert got == pytest.approx([float(v) for v in vals], abs=0.00501), h


@pytest.mark.parametrize("name", ALL)
def test_tags(name):
    r, path = read(name), name.removesuffix("index.html")
    assert r.h1 == (2 if name == "index.html" else 1) and 50 <= len(r.meta["description"]) <= 400
    assert r.meta["og:url"] == bp.SITE + path and bp.SITE + path in r.links
    assert r.meta["og:image"] == bp.SITE + "assets/card.jpg" and (WEB / "assets/card.jpg").stat().st_size < 300_000
    kinds = {t["@type"] for block in r.ld for t in json.loads(block)["@graph"]}
    assert kinds & {"WebApplication", "TechArticle", "ItemList"}
    assert not r.inline       # the content security policy would block it
    assert "'unsafe" not in r.meta["Content-Security-Policy"]


@pytest.mark.parametrize("name", ALL)
def test_links_inside_the_site_exist(name):
    here = (WEB / name).parent
    for link in read(name).links:
        if link.startswith(bp.SITE):
            f = WEB / link.removeprefix(bp.SITE).split("?")[0]
        elif re.match(r"https?:|data:", link):
            continue
        else:
            f = here / link.split("?")[0].split("#")[0]
        assert (f / "index.html" if f.is_dir() else f).is_file(), link


def test_links_into_the_repository_exist():
    text = "".join(bp.build().values())
    for base in (bp.RAW, bp.REPO + "/blob/main/", "https://colab.research.google.com/github/v1has/project-pelagos/blob/main/"):
        found = set(re.findall(re.escape(base) + r'([^"\s)<]+)', text))
        assert found and not [f for f in found if not (ROOT / f).is_file()]


def test_sitemap_and_llms_txt():
    ns = {"s": "http://www.sitemaps.org/schemas/sitemap/0.9"}
    urls = [u.text for u in ET.parse(WEB / "sitemap.xml").findall(".//s:loc", ns)]
    assert urls == [bp.SITE + n.removesuffix("index.html") for n in ALL]
    text = (WEB / "llms.txt").read_text(encoding="utf-8")
    assert text.startswith("# Pelagos\n\n> ") and all(u in text for u in urls)
