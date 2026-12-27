"""Independent sources for the audit of the oil comparison (docs/experiments/audit-plan.md). Public, no account. Into data/audit/ (ignored by Git).

    python research/audit/fetch.py images      # NOAA/NESDIS outlines of single satellite images, May to July 2010
    python research/audit/fetch.py buoys       # NDBC wind, 2010
    python research/audit/fetch.py drifters    # NOAA drifters in the Gulf, 6-hourly, May to July 2010
    python research/audit/fetch.py hycom       # the same HYCOM steps as used, through another door: NetCDF subset service
    python research/audit/fetch.py cover       # NCEI 0163807: daily integrated oil cover, a second reading of the images
    python research/audit/fetch.py maps 72     # NOAA OR&R's own forecast maps of 2010 (PDF, 0.3 GB; also 24, 48)
"""

from __future__ import annotations

import re
import sys
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]; OUT = ROOT / "data" / "audit"
MPSR = "https://satepsanone.nesdis.noaa.gov/pub/OMS/disasters/DeepwaterHorizon/mpsr/2010/"
COVER = "https://www.nodc.noaa.gov/archive/arc0110/0163807/1.1/data/0-data/DailyIntegratedOilCover/"


def get(url, tries=4, timeout=120):
    for k in range(tries):
        try:
            return urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "research-script"}), timeout=timeout).read()
        except Exception as e:      # noqa: BLE001
            last = e
    raise last


def links(url):
    return [urllib.parse.urljoin(url, x) for x in re.findall(r'href="([^"?]+)"', get(url).decode(errors="replace")) if not x.startswith("/")]


def listed(url):
    try:
        return links(url)
    except Exception as e:      # noqa: BLE001
        print("no list:", url.split("/")[-2], e); return []


def keep(job):
    url, f = job
    if not f.exists():
        f.parent.mkdir(parents=True, exist_ok=True); b = get(url); f.with_suffix(f.suffix + ".part").write_bytes(b); f.with_suffix(f.suffix + ".part").rename(f)
    return f


def images():
    days = [u for u in links(MPSR) if re.search(r"/2010\d{4}", u)]
    with ThreadPoolExecutor(8) as p:
        files = [u for l in p.map(listed, [u for u in days if u.endswith("/")]) for u in l if u.lower().endswith(".zip")]
        got = list(p.map(keep, [(u, OUT / "images" / urllib.parse.unquote(u.split("/")[-2]) / urllib.parse.unquote(u.split("/")[-1])) for u in files]))
    print(len(days), "days", len(got), "files")


def buoys():
    for b in ("42040", "42039", "42036", "42001", "42002", "42003", "42019", "42012"):
        try:
            keep((f"https://www.ndbc.noaa.gov/data/historical/stdmet/{b}h2010.txt.gz", OUT / "ndbc" / f"{b}.txt.gz")); print(b)
        except Exception as e:      # noqa: BLE001
            print(b, "not there:", e)


def drifters():
    q = "ID,time,latitude,longitude,ve,vn,drogue_lost_date"; c = ("time>=2010-05-17T00:00:00Z", "time<=2010-07-16T00:00:00Z", "latitude>=24", "latitude<=30.5", "longitude>=-96", "longitude<=-82")
    enc = lambda s: re.sub(r"^(\w+)(>=|<=)(.*)$", lambda m: m[1] + m[2].replace(">", "%3E").replace("<", "%3C") + urllib.parse.quote(m[3]), s)      # noqa: E731
    keep(("https://erddap.aoml.noaa.gov/gdp/erddap/tabledap/drifter_6hour_qc.csv?" + urllib.parse.quote(q) + "&" + "&".join(map(enc, c)), OUT / "gdp_gulf_2010.csv"))


def hycom():
    base = "https://tds.hycom.org/thredds/ncss/grid/GOMu0.04/expt_50.1/data/netcdf/2010"
    for t in ("2010-05-17T18", "2010-05-30T03", "2010-06-12T12", "2010-06-25T21", "2010-07-08T06"):
        q = urllib.parse.urlencode([("var", "water_u"), ("var", "water_v"), ("north", 31), ("west", -94), ("east", -83), ("south", 25), ("vertCoord", 0), ("time", t + ":00:00Z"), ("accept", "netcdf")])
        print(keep((f"{base}?{q}", OUT / "ncss" / f"{t}.nc")))


def cover():
    days = [u for m in ("May2010/", "June2010/", "July2010/") for u in links(COVER + m) if u.endswith("/")]
    with ThreadPoolExecutor(8) as p:
        files = [u for l in p.map(listed, days) for u in l if not u.endswith("/") and re.search(r"\.(shp|dbf|prj|shx)$", u)]
        got = list(p.map(keep, [(u, OUT / "cover" / u.split("/")[-2] / urllib.parse.unquote(u.split("/")[-1])) for u in files]))
    print(len(days), "days", len(got), "files")


def maps(h):
    f = keep((f"https://response.restoration.noaa.gov/sites/default/files/Nearshore_Maps_{h}-hr.zip", OUT / "maps" / f"{h}.zip")); print(f, f.stat().st_size)


if __name__ == "__main__":
    globals()[sys.argv[1]](*sys.argv[2:])
