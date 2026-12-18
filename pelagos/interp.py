"""Vector-field interpolation in space and time.

These are the reference implementations of what the GPU does in web/: the
shaders sample the same bilinear, longitude-periodic interpolation and the
same linear blend between forecast steps, and the tests pin the behaviour.

Fields are arrays shaped (..., nlat, nlon). NaN marks missing values (land for
ocean currents); bilinear sampling returns NaN if any contributing corner is
NaN, rather than smearing land into the sea.
"""

from __future__ import annotations

import numpy as np

from .geo import RegularGrid


def bilinear(field: np.ndarray, grid: RegularGrid, lat, lon) -> np.ndarray:
    """Sample field (nlat, nlon) at points; longitude wraps if the grid is periodic."""
    field = np.asarray(field)
    row, col = grid.fractional_index(lat, lon)
    # Outside the grid's latitude coverage there is no data (e.g. HYCOM south of 80 S):
    # return NaN rather than extending the edge row.
    outside = (row < -1e-6) | (row > grid.nlat - 1 + 1e-6)
    row = np.clip(row, 0.0, grid.nlat - 1.0)
    r0 = np.clip(np.floor(row).astype(np.int64), 0, grid.nlat - 2)
    fr = row - r0
    if grid.periodic_lon:
        c0 = np.floor(col).astype(np.int64)
        fc = col - c0
        c0 = c0 % grid.nlon
        c1 = (c0 + 1) % grid.nlon
    else:
        span = abs(grid.dlon) * (grid.nlon - 1)
        lon_arr = np.asarray(lon, dtype=np.float64)
        dl = ((lon_arr - grid.lon0) % 360.0) if grid.dlon >= 0 else ((grid.lon0 - lon_arr) % 360.0)
        dl = np.where(dl > 0.5 * (360.0 + span), dl - 360.0, dl)
        col = dl / abs(grid.dlon)
        outside = outside | (col < -1e-6) | (col > grid.nlon - 1 + 1e-6)
        col = np.clip(col, 0.0, grid.nlon - 1.0)
        c0 = np.clip(np.floor(col).astype(np.int64), 0, grid.nlon - 2)
        fc = col - c0
        c1 = c0 + 1
    r1 = r0 + 1
    f00 = field[r0, c0]
    f01 = field[r0, c1]
    f10 = field[r1, c0]
    f11 = field[r1, c1]
    top = f00 * (1 - fc) + f01 * fc
    bot = f10 * (1 - fc) + f11 * fc
    return np.where(outside, np.nan, top * (1 - fr) + bot * fr)


def time_weights(times_h: np.ndarray, t_h: float) -> tuple[int, int, float]:
    """Bracketing step indices and blend weight for time t (hours).

    Clamps outside the covered range. times_h must be strictly increasing.
    """
    times_h = np.asarray(times_h, dtype=np.float64)
    if t_h <= times_h[0]:
        return 0, 0, 0.0
    if t_h >= times_h[-1]:
        n = len(times_h) - 1
        return n, n, 0.0
    i1 = int(np.searchsorted(times_h, t_h, side="right"))
    i0 = i1 - 1
    w = (t_h - times_h[i0]) / (times_h[i1] - times_h[i0])
    return i0, i1, float(w)


def lerp_in_time(steps: np.ndarray, times_h: np.ndarray, t_h: float) -> np.ndarray:
    """Linearly blend a (T, ...) stack of fields to time t_h (hours).

    Components are blended independently (u and v), which is what the shader
    does. Note this can shorten vectors whose direction rotates between steps;
    with 6-hourly data at 1 degree this is a small, documented visual effect.
    """
    i0, i1, w = time_weights(times_h, t_h)
    a = np.asarray(steps[i0])
    if i0 == i1:
        return a.copy()
    return a * (1.0 - w) + np.asarray(steps[i1]) * w
