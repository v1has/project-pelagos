"""Reference particle advection on the sphere.

The browser advects particles on the GPU; this CPU version is the ground truth
the tests check against, and the cinematic exporter can use it for
deterministic particle seeds.

Particles move with velocity (u east, v north) in m/s. Displacement is
converted to degrees with the local metric:
    dlat = v * dt / R            (radians)
    dlon = u * dt / (R cos(lat)) (radians)
which is accurate for small steps; near the poles the longitude metric blows
up, so latitude is clamped and particles there are respawned by the renderer.
"""

from __future__ import annotations

import numpy as np

from .geo import EARTH_RADIUS_M, RegularGrid, wrap_lon
from .interp import bilinear

MAX_ABS_LAT = 89.5


def _velocity(u_field, v_field, grid, lat, lon):
    return bilinear(u_field, grid, lat, lon), bilinear(v_field, grid, lat, lon)


def _displace(lat, lon, u, v, dt_s):
    lat_r = np.radians(lat)
    dlat = np.degrees(v * dt_s / EARTH_RADIUS_M)
    coslat = np.maximum(np.cos(lat_r), np.cos(np.radians(MAX_ABS_LAT)))
    dlon = np.degrees(u * dt_s / (EARTH_RADIUS_M * coslat))
    return np.clip(lat + dlat, -MAX_ABS_LAT, MAX_ABS_LAT), wrap_lon(lon + dlon)


def step_euler(lat, lon, u_field, v_field, grid: RegularGrid, dt_s: float):
    u, v = _velocity(u_field, v_field, grid, lat, lon)
    return _displace(lat, lon, u, v, dt_s)


def step_rk2(lat, lon, u_field, v_field, grid: RegularGrid, dt_s: float):
    """Midpoint (RK2) step; the GPU uses the same scheme."""
    u1, v1 = _velocity(u_field, v_field, grid, lat, lon)
    mlat, mlon = _displace(lat, lon, u1, v1, dt_s / 2)
    u2, v2 = _velocity(u_field, v_field, grid, mlat, mlon)
    return _displace(lat, lon, u2, v2, dt_s)


def advect(lat, lon, u_field, v_field, grid: RegularGrid, dt_s: float, n_steps: int,
           scheme: str = "rk2"):
    """Integrate n_steps; returns trajectories shaped (n_steps + 1, n_particles)."""
    step = {"rk2": step_rk2, "euler": step_euler}[scheme]
    lat = np.asarray(lat, dtype=np.float64).copy()
    lon = np.asarray(lon, dtype=np.float64).copy()
    lats, lons = [lat], [lon]
    for _ in range(n_steps):
        lat, lon = step(lat, lon, u_field, v_field, grid, dt_s)
        lats.append(lat)
        lons.append(lon)
    return np.stack(lats), np.stack(lons)
