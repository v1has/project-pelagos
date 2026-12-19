"""Flow diagnostics on regular lat-lon grids; the viewer's shader does the same arithmetic."""

from __future__ import annotations

import numpy as np

from .geo import EARTH_RADIUS_M, RegularGrid

OMEGA = 7.2921159e-5        # rad/s, Earth's rotation
EQUATOR_DEG = 5.0           # zeta/f is meaningless where f goes to zero


def relative_vorticity(u, v, grid: RegularGrid) -> np.ndarray:
    """Vertical relative vorticity (1/s) by centred differences over two grid cells:

        zeta = dv/dx - du/dy + u tan(lat) / a

    The last term is the sphere's metric term. NaN where any of the five points used is
    missing, on the first and last rows, and on the side columns of a regional grid.
    Positive is counter-clockwise in both hemispheres.
    """
    u, v = np.asarray(u, np.float64), np.asarray(v, np.float64)
    phi = np.radians(grid.lats)[:, None]
    out = np.full(u.shape, np.nan)
    dy = 2 * EARTH_RADIUS_M * np.radians(grid.dlat)
    with np.errstate(divide="ignore", invalid="ignore"):
        dx = 2 * EARTH_RADIUS_M * np.cos(phi) * np.radians(grid.dlon)
        dv = np.roll(v, -1, axis=1) - np.roll(v, 1, axis=1)
        z = dv[1:-1] / dx[1:-1] - (u[2:] - u[:-2]) / dy + u[1:-1] * np.tan(phi[1:-1]) / EARTH_RADIUS_M
    out[1:-1] = np.where(np.isfinite(v[1:-1]), z, np.nan)
    if not grid.periodic_lon:
        out[:, [0, -1]] = np.nan
    return out


def rossby_number(zeta, lats) -> np.ndarray:
    """zeta / f with f signed, so positive is cyclonic in both hemispheres; NaN within
    EQUATOR_DEG of the equator. lats broadcasts against the rows of zeta."""
    lats = np.asarray(lats, np.float64)[:, None]
    f = 2 * OMEGA * np.sin(np.radians(lats))
    with np.errstate(divide="ignore", invalid="ignore"):
        return np.where(np.abs(lats) >= EQUATOR_DEG, zeta / f, np.nan)


def geostrophic_velocity(eta, grid: RegularGrid, g: float = 9.81):
    """The current a sea-surface slope would balance against Earth's rotation, (u, v) in m/s:

        u = -(g / f) d(eta)/dy        v = (g / f) d(eta)/dx

    by centred differences over two grid cells. NaN where any of the four neighbours is
    missing and within EQUATOR_DEG of the equator. This is one part of the real current:
    wind-driven flow, friction and the curving of paths are not in it.
    """
    eta = np.asarray(eta, np.float64)
    lats = grid.lats[:, None]
    f = 2 * OMEGA * np.sin(np.radians(lats))
    dy = 2 * EARTH_RADIUS_M * np.radians(grid.dlat)
    u, v = np.full(eta.shape, np.nan), np.full(eta.shape, np.nan)
    with np.errstate(divide="ignore", invalid="ignore"):
        dx = 2 * EARTH_RADIUS_M * np.cos(np.radians(lats)) * np.radians(grid.dlon)
        u[1:-1] = -(g / f[1:-1]) * (eta[2:] - eta[:-2]) / dy
        v[1:-1] = (g / f[1:-1]) * (np.roll(eta, -1, 1) - np.roll(eta, 1, 1))[1:-1] / dx[1:-1]
    ok = np.isfinite(u) & np.isfinite(v) & np.isfinite(eta) & (np.abs(lats) >= EQUATOR_DEG)
    if not grid.periodic_lon:
        ok[:, [0, -1]] = False
    return np.where(ok, u, np.nan), np.where(ok, v, np.nan)
