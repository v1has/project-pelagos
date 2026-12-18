"""Reference particle advection on the sphere.

The browser advects particles on the GPU; this CPU version is the ground truth
the tests check against, and the cinematic exporter can use it for
deterministic particle seeds.

Particles move with velocity (u east, v north) in m/s. A step moves along the
great circle through the particle in the direction of the local velocity, by
the arc length |V| dt (exact for a velocity that is constant along the arc).
Working with 3D unit vectors keeps this valid at every latitude, including
across the poles; there is no latitude clamp and no 1/cos(lat) metric.

RK2 (midpoint): the midpoint velocity is parallel-transported back to the
start point along the great circle, then the full step is taken from there.

Masked cells (NaN velocity, e.g. land for currents): a particle whose start,
midpoint or end position samples as missing is stopped (its position becomes
NaN from then on). The renderer respawns such particles instead.
"""

from __future__ import annotations

import numpy as np

from .geo import EARTH_RADIUS_M, RegularGrid, latlon_to_xyz, xyz_to_latlon
from .interp import bilinear


def local_basis(lat, lon):
    """Unit east and north vectors (..., 3) in the latlon_to_xyz frame."""
    phi = np.radians(np.asarray(lat, dtype=np.float64))
    lam = np.radians(np.asarray(lon, dtype=np.float64))
    east = np.stack([-np.sin(lam), np.zeros_like(lam), -np.cos(lam)], axis=-1)
    north = np.stack([-np.sin(phi) * np.cos(lam), np.cos(phi), np.sin(phi) * np.sin(lam)], axis=-1)
    return east, north


def _velocity3(u_field, v_field, grid, p):
    """3D tangent velocity (m/s) at unit vectors p; NaN where the field is missing."""
    lat, lon = xyz_to_latlon(p)
    u = bilinear(u_field, grid, lat, lon)
    v = bilinear(v_field, grid, lat, lon)
    e, n = local_basis(lat, lon)
    return u[..., None] * e + v[..., None] * n


def _move(p, vel, dt_s):
    """Great-circle move from unit vectors p along tangent velocity vel for dt_s."""
    speed = np.linalg.norm(vel, axis=-1, keepdims=True)
    ang = speed * dt_s / EARTH_RADIUS_M
    direction = np.divide(vel, speed, out=np.zeros_like(vel), where=speed > 0)
    q = np.cos(ang) * p + np.sin(ang) * direction
    return q / np.linalg.norm(q, axis=-1, keepdims=True)


def _transport(vel, a, b):
    """Parallel-transport tangent vectors vel at a to b along the great circle a -> b.

    Rotation about k = a x b taking a to b (Rodrigues, unnormalised k):
    R v = c v + k x v + (k . v) k / (1 + c), c = a . b. Exact length-preserving.
    """
    k = np.cross(a, b)
    c = np.sum(a * b, axis=-1, keepdims=True)
    return c * vel + np.cross(k, vel) + np.sum(k * vel, axis=-1, keepdims=True) * k / (1.0 + c)


def _finish(q, u_field, v_field, grid):
    lat, lon = xyz_to_latlon(q)
    ok = np.isfinite(bilinear(u_field, grid, lat, lon)) & np.isfinite(bilinear(v_field, grid, lat, lon))
    return np.where(ok, lat, np.nan), np.where(ok, lon, np.nan)


def step_euler(lat, lon, u_field, v_field, grid: RegularGrid, dt_s: float):
    p = latlon_to_xyz(lat, lon)
    return _finish(_move(p, _velocity3(u_field, v_field, grid, p), dt_s), u_field, v_field, grid)


def step_rk2(lat, lon, u_field, v_field, grid: RegularGrid, dt_s: float):
    """Midpoint (RK2) step on the sphere; the GPU uses the same scheme."""
    p = latlon_to_xyz(lat, lon)
    v1 = _velocity3(u_field, v_field, grid, p)
    pm = _move(p, v1, dt_s / 2)
    v2 = _transport(_velocity3(u_field, v_field, grid, pm), pm, p)
    return _finish(_move(p, v2, dt_s), u_field, v_field, grid)


def advect(lat, lon, u_field, v_field, grid: RegularGrid, dt_s: float, n_steps: int,
           scheme: str = "rk2"):
    """Integrate n_steps; returns trajectories shaped (n_steps + 1, n_particles).

    Stopped particles (see module docstring) are NaN from the step they stop on.
    """
    step = {"rk2": step_rk2, "euler": step_euler}[scheme]
    lat = np.asarray(lat, dtype=np.float64).copy()
    lon = np.asarray(lon, dtype=np.float64).copy()
    lats, lons = [lat], [lon]
    for _ in range(n_steps):
        lat, lon = step(lat, lon, u_field, v_field, grid, dt_s)
        lats.append(lat)
        lons.append(lon)
    return np.stack(lats), np.stack(lons)
