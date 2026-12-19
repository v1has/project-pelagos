"""How fast neighbouring water is pulled apart: the finite-time Lyapunov exponent (FTLE).

Water starts on a regular grid and rides the currents for a while. From where each point's
four neighbours end up, J is the local stretching of the map start -> end, and

    ftle = ln(largest singular value of J) / |duration|        (1/day)

Forward in time it belongs to the starting points: high where neighbours part. Run backward it
belongs to the end points: high where water that is now side by side came from far apart.

What it is not. High values are not walls that water cannot cross, and in a nearly
non-divergent flow nothing is collected on the backward threads: over 72 h in January 2022,
released dye does not end at higher backward values than it started
(docs/experiments/futures-audit.md). Shear alone raises the exponent too. Only the 0.24-degree
currents are seen; the motions below that size are missing and would stretch more.
"""

from __future__ import annotations

import numpy as np

from .geo import RegularGrid, latlon_to_xyz
from .release import release


def ftle(u, v, times_h, grid: RegularGrid, at: RegularGrid, t0_h: float, t1_h: float, dt_s: float = 1800.0):
    """FTLE (1/day) on the grid `at` for water released at t0_h and followed to t1_h.

    t1_h < t0_h follows it backward. NaN where the point or any neighbour meets land.
    """
    times_h = np.asarray(times_h, np.float64)
    if t1_h < t0_h:      # backward: the same film played in reverse, with the flow reversed
        u, v, times_h, t0_h, t1_h = -np.asarray(u)[::-1], -np.asarray(v)[::-1], -times_h[::-1], -t0_h, -t1_h
    lat, lon = np.meshgrid(at.lats, at.lons, indexing="ij")
    _, la, lo = release(u, v, times_h, grid, lat.ravel(), lon.ravel(), t0_h, t1_h, dt_s=dt_s, out_every_h=t1_h - t0_h)
    p = latlon_to_xyz(la[-1], lo[-1]).reshape(at.nlat, at.nlon, 3)
    days = (t1_h - t0_h) / 24.0
    out = np.full((at.nlat, at.nlon), np.nan)
    with np.errstate(invalid="ignore", divide="ignore"):
        ex = (np.roll(p, -1, 1) - np.roll(p, 1, 1))[1:-1] / (2 * np.radians(at.dlon) * np.cos(np.radians(at.lats[1:-1])))[:, None, None]
        ey = (p[2:] - p[:-2]) / (2 * np.radians(at.dlat))
        a, b, c = (ex * ex).sum(-1), (ex * ey).sum(-1), (ey * ey).sum(-1)
        top = 0.5 * (a + c) + np.sqrt(0.25 * (a - c) ** 2 + b * b)    # largest eigenvalue of J^T J
        out[1:-1] = np.where(np.isfinite(p[1:-1, :, 0]), 0.5 * np.log(top) / days, np.nan)
    if not at.periodic_lon:
        out[:, [0, -1]] = np.nan
    out[np.abs(at.lats) > 85] = np.nan       # neighbours almost meet at the pole
    return out
