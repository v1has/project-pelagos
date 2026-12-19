"""Download the public inputs of scripts/build_layers.py into data/layers_src/ (about 10 MB, not in Git).

    python scripts/fetch_layer_sources.py

  relief   SRTM15+ v2.7, 6 arc-minute, Gaussian-filtered by GMT (Tozer et al. 2019)
  geoid    EGM2008 undulation, 15 arc-minute (Pavlis et al. 2012)
  quakes   USGS M >= 4.5, the last 30 days at the time of the request
  ssh      HYCOM GOFS 3.1 surf_el at 2022-01-05 12 UTC (an analysis, tau 0), every 0.24 degrees

The site never contacts these servers: their answers are checked in as reviewed layer files.
"""

from __future__ import annotations

import sys
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from pelagos.ocean import dap2, hycom  # noqa: E402

OUT = ROOT / "data" / "layers_src"
GMT = "https://oceania.generic-mapping-tools.org/server/earth"
FILES = {
    "earth_relief_06m_g.grd": f"{GMT}/earth_relief/earth_relief_06m_g.grd",
    "earth_geoid_15m_g.grd": f"{GMT}/earth_geoid/earth_geoid_15m_g.grd",
    "usgs_4.5_month.geojson": "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_month.geojson",
}
LIMIT = 20 * 1024 * 1024
SSH = "https://tds.hycom.org/thredds/dodsC/GLBy0.08/expt_93.0/ssh"
SSH_TIME = np.datetime64("2022-01-05T12:00:00")


def get(name: str, url: str) -> None:
    p = OUT / name
    if p.exists():
        return
    with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "pelagos"}), timeout=120) as r:
        raw = r.read(LIMIT + 1)
    if len(raw) > LIMIT:
        raise SystemExit(f"{name}: larger than expected")
    part = p.with_suffix(".part")      # never leave half a file under the real name
    part.write_bytes(raw)
    part.replace(p)
    print(f"{name}: {len(raw) / 1e6:.1f} MB", flush=True)


def get_ssh(path: Path) -> None:
    if path.exists():
        return
    lo, hi = hycom.index_window(SSH_TIME, SSH_TIME)
    times, tau = hycom.fetch_time_axis(lo, hi)
    i = hycom.indices_for([SSH_TIME], times, offset=lo)[0]
    if tau[i - lo] != 0:
        raise SystemExit(f"expected an analysis, got tau {tau[i - lo]}")
    sub = hycom.Subset()

    def tile(t: hycom.Subset):
        url = f"{SSH}.dods?surf_el.surf_el[{i}]{t.hyperslab()}".replace("[", "%5B").replace("]", "%5D")
        return dap2.parse_dods(dap2.fetch(url, timeout=180, attempts=8))["surf_el"][0]

    with ThreadPoolExecutor(6) as pool:
        raw = np.concatenate(list(pool.map(tile, hycom.row_tiles(sub, 60))))
    np.savez_compressed(path, mm=raw.astype(np.int16), time=str(SSH_TIME), tau=0.0, grid=np.array(
        [sub.grid.lat0, sub.grid.dlat, sub.grid.nlat, sub.grid.lon0, sub.grid.dlon, sub.grid.nlon]))
    print(f"{path.name}: {raw.shape}", flush=True)


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    for k, v in FILES.items():
        get(k, v)
    get_ssh(OUT / "hycom_ssh_2022-01-05T12.npz")
