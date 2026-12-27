"""Fetch what the event studies need, into data/events/ (ignored by Git). Public data, no account.

    python research/events/fetch.py scat       # NOAA NCEI accession 0163818: shoreline oiling of 2010-2014
    python research/events/fetch.py norse      # NORSE2015, doi:10.18710/OXBB8M, CC0: four slicks, 10 June 2015
    python research/events/fetch.py north-sea  # HYCOM GOFS 3.1 reanalysis (1/12 deg, 3 h, no tides) and ERA5 wind, 10-16 June 2015
    python research/events/fetch.py tsunami    # NCEI/WDS runups of 2004 and 2011 with arrival times; SRTM15+ at 6 arc-minutes
"""

from __future__ import annotations

import io
import json
import subprocess
import sys
import time
import zipfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]; sys.path[:0] = [str(ROOT), str(ROOT / "scripts")]
OUT = ROOT / "data" / "events"
SCAT = "https://www.nodc.noaa.gov/archive/arc0110/0163818/1.1/data/0-data"
LAYERS = {"18611": "SCAT_Max_OilZones_Louisiana_2014_09_30Sorted", "18612": "SCAT_Shoreline_All_Surveys_Louisiana_2014_09_30", "18613": "SCAT_AllZones_Mobile_2014_0927Sorted", "18614": "EasternStates_MAX_OilZones_20140927_Sorted"}
HAZEL = "https://www.ngdc.noaa.gov/hazel/hazard-service/api/v1/tsunamis/events"
HYCOM = "https://tds.hycom.org/thredds/dodsC/GLBv0.08/expt_53.X/data/2015"
RELIEF = "https://oceania.generic-mapping-tools.org/server/earth/earth_relief/earth_relief_06m_g.grd"


def curl(url, to):
    to.parent.mkdir(parents=True, exist_ok=True)
    if not to.exists():
        subprocess.run(["curl", "-sfL", "--retry", "5", "--retry-all-errors", "-m", "300", "-o", f"{to}.part", url], check=True); Path(f"{to}.part").rename(to)
    return to


def scat():
    jobs = [(f"{SCAT}/{k}/data/{n}.{e}", OUT / "scat" / f"{n}.{e}") for k, n in LAYERS.items() for e in ("shp", "dbf", "shx", "prj")]
    with ThreadPoolExecutor(6) as pool:
        list(pool.map(lambda j: curl(*j), jobs))


def norse():
    z = zipfile.ZipFile(curl("https://dataverse.no/api/access/dataset/:persistentId/?persistentId=doi:10.18710/OXBB8M", OUT / "norse2015.zip")); to = OUT / "norse"; to.mkdir(exist_ok=True)
    for n in z.namelist():
        if n.endswith(".zip"):
            y = zipfile.ZipFile(io.BytesIO(z.read(n))); [(to / Path(i).name).write_bytes(y.read(i)) for i in y.namelist() if Path(i).suffix in (".shp", ".dbf", ".shx", ".prj", ".csv")]
        elif Path(n).suffix in (".csv", ".txt"):
            (to / Path(n).name).write_bytes(z.read(n))


def north_sea():
    import numcodecs
    from fetch_drift_sources import ERA5, fetch
    from pelagos.ocean import dap2
    q = lambda s: HYCOM + s.replace("[", "%5B").replace("]", "%5D")      # noqa: E731
    f = OUT / "hycom_2015.npz"; get = lambda s: dap2.parse_dods(dap2.fetch(q(s), attempts=8, timeout=240))      # noqa: E731
    if not f.exists():
        ax = get(".dods?time[0:1:2860],lat[0:1:3250],lon[0:1:4499]"); t = np.datetime64("2000-01-01", "s") + (ax["time"] * 3600).round().astype("m8[s]"); lon = (ax["lon"] + 180) % 360 - 180
        k = np.flatnonzero((t >= np.datetime64("2015-06-10")) & (t <= np.datetime64("2015-06-17"))); r = np.flatnonzero((ax["lat"] >= 57.5) & (ax["lat"] <= 62)); c = np.flatnonzero((lon >= 0) & (lon <= 6.5))
        def one(i):
            s = f"[{i}][0][{r[0]}:1:{r[-1]}][{c[0]}:1:{c[-1]}]"; a = get(f".dods?water_u.water_u{s},water_v.water_v{s}"); return a["water_u"][0, 0], a["water_v"][0, 0]
        with ThreadPoolExecutor(6) as pool:
            a = np.array(list(pool.map(one, k)), float)
        a[a < -29000] = np.nan; np.savez_compressed(f, time=t[k], lat=ax["lat"][r], lon=lon[c], u=a[:, 0] / 1000, v=a[:, 1] / 1000); print(f.name, a.shape)
    f = OUT / "era5_2015.npz"
    if not f.exists():
        lat, lon = 90 - 0.25 * np.arange(721), 0.25 * np.arange(1440); r = np.flatnonzero((lat >= 57) & (lat <= 62.5))[::-1]; c = np.flatnonzero(lon <= 7); t = np.arange(np.datetime64("2015-06-10T00", "s"), np.datetime64("2015-06-17T00", "s"), np.timedelta64(1, "h")); got = {}
        for v, name in (("u", "10m_u_component_of_wind"), ("v", "10m_v_component_of_wind")):
            codec = numcodecs.get_codec(json.loads(fetch(f"{ERA5}/{name}/.zarray", max_bytes=1 << 20))["compressor"])
            one = lambda x: np.frombuffer(codec.decode(fetch(f"{ERA5}/{name}/{int((x - np.datetime64('1900-01-01T00', 's')) / np.timedelta64(1, 'h'))}.0.0", max_bytes=16 << 20)), "<f4").reshape(721, 1440)[np.ix_(r, c)].copy()      # noqa: E731, B023
            with ThreadPoolExecutor(8) as pool:
                got[v] = np.stack(list(pool.map(one, t)))
        np.savez_compressed(f, time=t, lat=lat[r], lon=lon[c], **got); print(f.name, got["u"].shape)


def tsunami():
    curl(RELIEF, OUT / "relief06.nc")
    for e in (5413, 2439):
        one = lambda p: json.loads(curl(f"{HAZEL}/{e}/runups?itemsPerPage=200&page={p}", OUT / "runups" / f"{e}_{p}.json").read_text())      # noqa: E731, B023
        first = one(1); [one(p) for p in range(2, first["totalPages"] + 1)]


if __name__ == "__main__":
    for x in sys.argv[1:]:
        t0 = time.time(); {"scat": scat, "norse": norse, "north-sea": north_sea, "tsunami": tsunami}[x](); print(f"{x}: {time.time() - t0:.0f} s", flush=True)
