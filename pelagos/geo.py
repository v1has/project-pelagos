"""Coordinate conversion and regular-grid indexing.

Conventions (shared with the WebGL code in web/, which mirrors these functions):
  * latitude in degrees, +90 north; longitude in degrees east.
  * Unit-sphere Cartesian frame: +x through (0N, 0E), +y through the north
    pole, +z through (0N, 90W). This is the right-handed, y-up frame used by
    the renderer, so a camera on +z looks at the Americas.
  * Regular grids are described by (lat0, dlat, nlat, lon0, dlon, nlon). dlat
    may be negative (GraphCast data runs south to north, HYCOM too; images run
    north to south).
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

EARTH_RADIUS_M = 6_371_000.0


def wrap_lon(lon):
    """Wrap longitude into [-180, 180)."""
    return (np.asarray(lon, dtype=np.float64) + 180.0) % 360.0 - 180.0


def wrap_lon360(lon):
    """Wrap longitude into [0, 360)."""
    return np.asarray(lon, dtype=np.float64) % 360.0


def latlon_to_xyz(lat, lon):
    """Geographic degrees -> unit vectors, shape (..., 3)."""
    phi = np.radians(np.asarray(lat, dtype=np.float64))
    lam = np.radians(np.asarray(lon, dtype=np.float64))
    cphi = np.cos(phi)
    return np.stack([cphi * np.cos(lam), np.sin(phi), -cphi * np.sin(lam)], axis=-1)


def xyz_to_latlon(xyz):
    """Vectors (any length > 0), shape (..., 3) -> (lat, lon) in degrees."""
    xyz = np.asarray(xyz, dtype=np.float64)
    x, y, z = xyz[..., 0], xyz[..., 1], xyz[..., 2]
    r = np.sqrt(x * x + y * y + z * z)
    lat = np.degrees(np.arcsin(np.clip(y / r, -1.0, 1.0)))
    lon = np.degrees(np.arctan2(-z, x))
    return lat, wrap_lon(lon)


def great_circle_distance_m(lat1, lon1, lat2, lon2, radius=EARTH_RADIUS_M):
    """Haversine distance in metres."""
    p1, p2 = np.radians(lat1), np.radians(lat2)
    dp = p2 - p1
    dl = np.radians(np.asarray(lon2) - np.asarray(lon1))
    a = np.sin(dp / 2) ** 2 + np.cos(p1) * np.cos(p2) * np.sin(dl / 2) ** 2
    return 2 * radius * np.arcsin(np.sqrt(np.clip(a, 0.0, 1.0)))


@dataclass(frozen=True)
class RegularGrid:
    """A regular latitude-longitude grid, global in longitude."""

    lat0: float
    dlat: float
    nlat: int
    lon0: float
    dlon: float
    nlon: int

    @property
    def lats(self) -> np.ndarray:
        return self.lat0 + self.dlat * np.arange(self.nlat)

    @property
    def lons(self) -> np.ndarray:
        return self.lon0 + self.dlon * np.arange(self.nlon)

    @property
    def periodic_lon(self) -> bool:
        return bool(np.isclose(abs(self.dlon) * self.nlon, 360.0))

    def fractional_index(self, lat, lon):
        """Continuous (row, col) of a point; col wraps for periodic grids."""
        row = (np.asarray(lat, dtype=np.float64) - self.lat0) / self.dlat
        dl = wrap_lon360(np.asarray(lon, dtype=np.float64) - self.lon0)
        col = dl / self.dlon
        return row, col

    def to_dict(self) -> dict:
        return {
            "lat0": float(self.lat0), "dlat": float(self.dlat), "nlat": int(self.nlat),
            "lon0": float(self.lon0), "dlon": float(self.dlon), "nlon": int(self.nlon),
        }

    @classmethod
    def from_dict(cls, d: dict) -> "RegularGrid":
        return cls(float(d["lat0"]), float(d["dlat"]), int(d["nlat"]),
                   float(d["lon0"]), float(d["dlon"]), int(d["nlon"]))

    @classmethod
    def from_coords(cls, lats, lons) -> "RegularGrid":
        lats = np.asarray(lats, dtype=np.float64)
        lons = np.asarray(lons, dtype=np.float64)
        dlat = float(lats[1] - lats[0])
        dlon = float(lons[1] - lons[0])
        if not (np.allclose(np.diff(lats), dlat) and np.allclose(np.diff(lons), dlon)):
            raise ValueError("coordinates are not regularly spaced")
        return cls(float(lats[0]), dlat, len(lats), float(lons[0]), dlon, len(lons))


def local_velocity_to_xyz(lat, lon, u, v):
    """East/north velocity components at a point -> tangent vector in xyz frame."""
    phi = np.radians(np.asarray(lat, dtype=np.float64))
    lam = np.radians(np.asarray(lon, dtype=np.float64))
    east = np.stack([-np.sin(lam), np.zeros_like(lam), -np.cos(lam)], axis=-1)
    north = np.stack([-np.sin(phi) * np.cos(lam), np.cos(phi), np.sin(phi) * np.sin(lam)], axis=-1)
    return np.asarray(u)[..., None] * east + np.asarray(v)[..., None] * north
