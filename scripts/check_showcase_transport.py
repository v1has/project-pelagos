"""Front experiment and locked in-sample January buoy check. Run from repo root."""
import argparse
import json
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from pelagos.drift import AFLOAT, DEG_M, DOUBT, THINGS, Film, Thing, drift, rank_in
from pelagos.films import web_film
from pelagos.geo import RegularGrid


def front(wide, steps):
    grid = RegularGrid(22 if wide else 28, .1, 161 if wide else 41,
                       -82 if wide else -72, .1, 241 if wide else 41)
    u = np.broadcast_to((.6 + .55 * np.tanh((grid.lats - 30) / .5))[:, None], (grid.nlat, grid.nlon))
    film = Film([0, 200], grid, np.stack([u, u]), np.zeros((2, *u.shape)))
    run = drift(np.full(10000, 30.), np.full(10000, -70.), 0, 72, film, None,
                Thing("front", walk=0), doubt=DOUBT, seed=99, steps_per_hour=steps)
    y = (run.lat[-1] - 30) * DEG_M / 1000
    dt = 3600 / steps
    n = 72 * steps
    lag = np.arange(1, n)
    variance = (.1**2 + (.45 * .6)**2) * (dt / 1000)**2 * (
        n + 2 * np.sum((n - lag) * np.exp(-lag / (24 * steps))))
    return dict(wide=wide, steps=steps, exits=int((run.fate != AFLOAT).sum()), mean_km=y.mean(),
                se_km=y.std(ddof=1)/np.sqrt(y.size), sd_km=y.std(ddof=1), release_scale_sd_km=np.sqrt(variance))


def january():
    data = json.loads((ROOT / "docs/experiments/adrift-tracks.json").read_bytes())
    tracks = np.cumsum(np.array(data["buoys"]), axis=2) * data["unit_deg"]
    origin = np.datetime64("2022-01-01T06", "s")
    site = ROOT / "runs/site/artifacts"
    cur = web_film(site, "hycom", "external", origin)
    wind = web_film(site, "graphcast", "reference", origin, cells=0)
    ranks = []
    for i in range(0, len(tracks), 4):
        lat, lon = tracks[i, :, 13]
        run = drift(np.full(150, lat), np.full(150, lon), 78, 72, cur, wind, THINGS["buoy"], doubt=DOUBT, seed=i+1)
        wet = run.fate == AFLOAT
        if wet.sum() >= 20:
            ranks.append(rank_in(run.lat[-1, wet], run.lon[-1, wet], tracks[i, :, 25]))
    return dict(sampled=len(tracks[::4]), evaluated=len(ranks), inside90=int((np.array(ranks)<.9).sum()))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--buoys", action="store_true")
    if parser.parse_args().buoys:
        print(json.dumps(january()))
    else:
        print(json.dumps([front(False, 1), front(True, 1), front(True, 4)], indent=2))
