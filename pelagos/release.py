"""Release experiments: trajectories through time-varying fields, and their distances.

Three different distances come out of these tools and must never be mixed up:

* separation        between two model tracks released together (e.g. evolving against
                    frozen currents, or forecast against reanalysis winds). No observation
                    is involved, so it is a sensitivity, not an error.
* observed error    between a model track and a real drifter released together.
* neighbour spread  of model tracks released a known distance apart. It shows sensitivity
                    to the start position. It is not a calibrated uncertainty.

Tracks follow the horizontal velocity at one level. They have no vertical motion, no
diffusion and no waves or wind slip. A "10 m wind" track is a tracer of the near-surface
wind field, not the path of an air parcel.

Integration is classical RK4 on unit vectors (renormalised at each stage), with bilinear
sampling in space and linear blending in time, as everywhere else in Pelagos. The viewer
runs the same scheme (web/src/release.js), checked against fixtures from this module.
"""

from __future__ import annotations

import numpy as np

from .advect import _velocity3
from .geo import EARTH_RADIUS_M, RegularGrid, great_circle_distance_m, latlon_to_xyz, xyz_to_latlon
from .interp import time_weights


def _unit(p):
    return p / np.linalg.norm(p, axis=-1, keepdims=True)


def release(u, v, times_h, grid: RegularGrid, lat, lon, t0_h: float, t1_h: float, *,
            frozen: bool = False, dt_s: float = 900.0, out_every_h: float = 1.0):
    """Tracks of points released at t0_h in fields u, v shaped (time, nlat, nlon).

    frozen=True holds the field at its state at t0_h. Returns (hours, lat, lon); lat and
    lon are (n_out, n_points), NaN once a track touches missing data (land, or outside a
    regional grid).
    """
    times_h = np.asarray(times_h, np.float64)
    if not times_h[0] - 1e-9 <= t0_h < t1_h <= times_h[-1] + 1e-9:
        raise ValueError(f"release {t0_h}..{t1_h} h is outside the field's {times_h[0]}..{times_h[-1]} h")
    per_out = out_every_h * 3600.0 / dt_s
    n_out = (t1_h - t0_h) / out_every_h
    if abs(per_out - round(per_out)) > 1e-9 or abs(n_out - round(n_out)) > 1e-9:
        raise ValueError("dt_s must divide out_every_h, which must divide the duration")

    def rhs(p, t_h):
        i0, i1, w = time_weights(times_h, t0_h if frozen else t_h)
        vel = _velocity3(u[i0], v[i0], grid, p)
        if i0 != i1 and w > 0:
            vel = vel * (1 - w) + _velocity3(u[i1], v[i1], grid, p) * w
        return vel / EARTH_RADIUS_M

    p = latlon_to_xyz(np.atleast_1d(lat), np.atleast_1d(lon))
    h = dt_s / 3600.0
    out = [p]
    with np.errstate(invalid="ignore"):          # stopped tracks are NaN from then on
        p = np.where(np.isfinite(rhs(p, t0_h)), p, np.nan)
        out[0] = p
        for k in range(int(round(n_out))):
            for j in range(int(round(per_out))):
                t = t0_h + k * out_every_h + j * h
                a = rhs(p, t)
                b = rhs(_unit(p + a * dt_s / 2), t + h / 2)
                c = rhs(_unit(p + b * dt_s / 2), t + h / 2)
                d = rhs(_unit(p + c * dt_s), t + h)
                p = _unit(p + (a + 2 * b + 2 * c + d) * dt_s / 6)
            out.append(p)
        lats, lons = xyz_to_latlon(np.stack(out))
    return t0_h + out_every_h * np.arange(len(out)), lats, lons


def distance_km(lat1, lon1, lat2, lon2):
    return great_circle_distance_m(lat1, lon1, lat2, lon2) / 1000.0


def ring(lat: float, lon: float, radius_km: float, n: int = 8):
    """n points at radius_km from (lat, lon), clockwise from north."""
    a = radius_km * 1000.0 / EARTH_RADIUS_M
    b = 2 * np.pi * np.arange(n) / n
    phi = np.radians(lat)
    la = np.arcsin(np.sin(phi) * np.cos(a) + np.cos(phi) * np.sin(a) * np.cos(b))
    lo = np.radians(lon) + np.arctan2(np.sin(b) * np.sin(a) * np.cos(phi), np.cos(a) - np.sin(phi) * np.sin(la))
    return np.degrees(la), (np.degrees(lo) + 180.0) % 360.0 - 180.0
