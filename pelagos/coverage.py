"""Where the ocean model has no data although the map shows water.

An empty sea on the globe can mean calm water, land in the model, data that failed to load, or
water the model does not contain at all. HYCOM GOFS 3.1 has no Caspian Sea, and none of the sea
under the Antarctic ice shelves: every variable there is the fill value at full resolution
(docs/experiments/coverage.md). The viewer marks these places instead of leaving them black.
"""

from __future__ import annotations

import struct
from pathlib import Path

import numpy as np

from .geo import RegularGrid


def map_water(basemap: Path, grid: RegularGrid) -> np.ndarray:
    """True where the viewer's base map (web/assets/basemap.bin, Natural Earth) shows water."""
    b = Path(basemap).read_bytes()
    if b[:4] != b"PBM1":
        raise ValueError("not a Pelagos base map")
    n_lines, n_pts, n_rings, n_ring_pts = struct.unpack_from("<4I", b, 4)
    at = 20 + 4 * (n_lines + 1) + 4 * n_pts
    start = np.frombuffer(b, "<u4", n_rings + 1, at)
    xy = np.frombuffer(b, "<i2", 2 * n_ring_pts, at + 4 * (n_rings + 1)).reshape(-1, 2) / 100
    lon = (grid.lons + 180) % 360 - 180
    land = np.zeros((grid.nlat, grid.nlon), bool)
    for k in range(n_rings):                   # even-odd rule, as the browser's canvas fill
        x0, y0 = xy[start[k]:start[k + 1]].T
        x1, y1 = np.roll(x0, -1), np.roll(y0, -1)
        for r in np.flatnonzero((grid.lats >= y0.min()) & (grid.lats <= y0.max())):
            c = (y0 > grid.lats[r]) != (y1 > grid.lats[r])
            if c.any():
                cross = x0[c] + (grid.lats[r] - y0[c]) * (x1[c] - x0[c]) / (y1[c] - y0[c])
                land[r] ^= ((lon[:, None] < cross[None]).sum(1) % 2).astype(bool)
    return ~land


def beside(a: np.ndarray) -> np.ndarray:
    """Cells that are True or touch a True cell; longitude wraps."""
    out = np.zeros_like(a)
    for dr in (-1, 0, 1):
        for dc in (-1, 0, 1):
            s = np.roll(a, (dr, dc), (0, 1))
            if dr == 1:
                s[0] = False
            elif dr == -1:
                s[-1] = False
            out |= s
    return out


def gaps(water: np.ndarray, has_data: np.ndarray) -> np.ndarray:
    """Map water more than one cell away from any data: not just two coastlines that differ a little."""
    if water.shape != has_data.shape:
        raise ValueError("map and data must share a grid")
    return water & ~beside(has_data)
