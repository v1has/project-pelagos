"""Fetch what the three arrivals rest on: small public files, each with its size and checksum in data/arrivals/<group>/sources.json.

    python research/arrivals/fetch.py wave      # USGS source of 2011, DART pressure records (reduced to two days), arrival times
    python research/arrivals/fetch.py life      # what was found in 2010: birds, turtles, dolphins; waters closed to fishing
    python research/arrivals/fetch.py slicks    # outlines of other spills (CC BY-NC: for tests, not for the page)
"""

from __future__ import annotations

import hashlib
import io
import json
import re
import subprocess
import sys
import time
import urllib.request
import zipfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np

OUT = Path(__file__).resolve().parents[2] / "data" / "arrivals"
NCEI = "https://www.ncei.noaa.gov/data/oceans/DeepwaterHorizon/Fisheries_Monitoring"
NGDC = "https://www.ngdc.noaa.gov/hazard/data/DART/20110311_honshu"
FAULT = "https://earthquake.usgs.gov/product/finite-fault/usp000hvnu/us/1539808472261"


def get(url: str, tries: int = 3) -> bytes:
    if "zenodo" in url:                       # Zenodo turns Python away, and lets curl in
        return subprocess.run(["curl", "-sSfL", "-m", "300", url], capture_output=True, check=True).stdout
    for k in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"}), timeout=60) as r:
                return r.read()
        except Exception:
            if k == tries - 1:
                raise
            time.sleep(2)


def note(name: str, url: str, data: bytes) -> None:
    listed = OUT / name.split("/")[0] / "sources.json"; d = json.loads(listed.read_text()) if listed.exists() else {}
    d[name] = {"url": url, "bytes": len(data), "sha256": hashlib.sha256(data).hexdigest()}
    listed.write_text(json.dumps(d, indent=1, sort_keys=True))


def keep(pairs: list[tuple[str, str]]) -> None:
    todo = [(n, u) for n, u in pairs if not (OUT / n).exists()]
    with ThreadPoolExecutor(6) as pool:
        for (n, u), data in zip(todo, pool.map(lambda p: get(p[1]), todo)):
            (OUT / n).parent.mkdir(parents=True, exist_ok=True); (OUT / n).write_bytes(data); note(n, u, data)
    print(f"{len(todo)} fetched, {len(pairs) - len(todo)} here already")


def wave() -> None:
    keep([(f"wave/{n}", f"{FAULT}/{n}") for n in ("surface_deformation.disp", "basic_inversion.param", "complete_inversion.fsp", "properties.json")]
         + [("wave/dart.html", "https://www.ngdc.noaa.gov/hazard/dart/2011honshu_dart.html"), ("wave/modeldata.html", "https://nctr.pmel.noaa.gov/honshu20110311/honshu20110311-modeldata.html")])
    base = "https://www.ngdc.noaa.gov/hazel/hazard-service/api/v1/tsunamis/events/5413/runups?itemsPerPage=200&page="
    first = json.loads(get(base + "1")); pages = int(first["totalPages"])
    keep([(f"wave/runups_{p:02d}.json", base + str(p)) for p in range(1, pages + 1)])
    if (OUT / "wave" / "dart.npz").exists():
        return
    # 29 MB for twenty days of all stations; two days of each are kept and the rest is not.
    url = f"{NGDC}/data_20110301to20110320.zip"; raw = get(url); note("wave/dart.npz (made from)", url, raw); out = {}
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        for n in z.namelist():
            m = re.search(r"dart(\d{5})_.*\.txt$", n)
            if not m:
                continue
            rows = [r.split() for r in z.read(n).decode("ascii", "replace").splitlines()]
            a = np.array([[float(v) for v in r[:10]] for r in rows if len(r) >= 10 and re.match(r"^[\d.]+$", r[0])])
            if not len(a):
                print("nothing readable in", n); continue
            t = np.array([np.datetime64(f"{int(r[1]):04d}-{int(r[2]):02d}-{int(r[3]):02d}T{int(r[4]):02d}:{int(r[5]):02d}:{int(r[6]):02d}") for r in a])
            s = (t - np.datetime64("2011-03-11T05:46:24")) / np.timedelta64(1, "s"); k = (s > -86400) & (s < 2 * 86400)
            out[m[1]] = np.stack([s[k], a[k, 7], a[k, 8], a[k, 9]]).astype("f8")      # seconds after the earthquake, seen, tide, rest (metres of water)
            print(m[1], out[m[1]].shape[1])
    assert out, "no record could be read"
    np.savez_compressed(OUT / "wave" / "dart.npz", **out)


def life() -> None:
    page = get("https://www.ncei.noaa.gov/products/deepwater-horizon").decode("utf-8", "replace"); links = sorted(set(re.findall(r'href="([^"]+)"', page)))
    want = [u for u in links if u.endswith((".shp", ".dbf", ".shx", ".prj")) and ("Closure/" in u or "_Cumulative." in u)]
    keep([("life/birds.xlsx", "https://iris.fws.gov/APPS/ServCat/DownloadFile/171352?Reference=116265")] + [("life/" + "/".join(u.split("/")[-2:]), u) for u in want])


def slicks() -> None:
    keep([("slicks/imagine.zip", "https://zenodo.org/api/records/11354663/files/oil_spill_detections_imagine.zip/content")])


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True); {"wave": wave, "life": life, "slicks": slicks}[sys.argv[1]]()
