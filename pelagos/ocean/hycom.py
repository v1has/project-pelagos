"""HYCOM GOFS 3.1 surface currents (GLBy0.08/expt_93.0) over public OPeNDAP.

What the data is (verified against the server on 2026-12-18):

* Global HYCOM + NCODA data-assimilative system run by the US Navy (FNMOC); "Approved
  for public release. Distribution unlimited."; no account needed.
* `water_u`, `water_v`: eastward/northward sea-water velocity, m/s, Int16 with
  scale_factor 0.001 and _FillValue -30000 (land); instantaneous fields; depth 0 m is
  the surface level.
* Grid: latitude -80 to 90 at 0.04 deg (4251), longitude 0 to 359.92 at 0.08 deg (4500).
* Time: 3-hourly, 2018-12-04T12 to 2024-09-05T09, 16 809 steps, 5 known gaps (none in
  2022). `tau` = hours since the analysis: each day has a 12 UTC analysis (tau 0) and
  3-21 h model steps until the next one. So most 3-hourly fields are short-range model
  states initialised from the latest analysis, not analyses themselves; every exported
  step records its tau.

Spatial reduction is server-side striding (point sampling). It keeps the transfer small
but aliases sub-grid eddies; it is adequate for visualization. Research use (M6) must
coarse-grain by block averaging from full resolution instead.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

from ..geo import RegularGrid
from . import dap2

URL = "https://tds.hycom.org/thredds/dodsC/GLBy0.08/expt_93.0/uv3z"
TIME_ORIGIN = np.datetime64("2000-01-01T00:00:00", "s")
SCALE = 0.001
FILL = -30000
# Depth levels (m) as served, read from the dataset's own axis on 2026-12-18. 15 m is the
# drogue depth of Global Drifter Program drifters.
DEPTHS = (0, 2, 4, 6, 8, 10, 12, 15, 20, 25, 30, 35, 40, 45, 50, 60, 70, 80, 90, 100, 125, 150, 200, 250, 300, 350,
          400, 500, 600, 700, 800, 900, 1000, 1250, 1500, 2000, 2500, 3000, 4000, 5000)
NATIVE = RegularGrid(lat0=-80.0, dlat=0.04, nlat=4251, lon0=0.0, dlon=0.08, nlon=4500)
NTIME = 16809
SOURCE = "HYCOM GOFS 3.1 (GLBy0.08/expt_93.0), FNMOC/NRL, via tds.hycom.org OPeNDAP"


def _check_int(name: str, value: int, lo: int, hi: int) -> int:
    if not isinstance(value, (int, np.integer)) or not lo <= int(value) <= hi:
        raise ValueError(f"{name}={value!r} outside [{lo}, {hi}]")
    return int(value)


@dataclass(frozen=True)
class Subset:
    """A strided window of the native grid. All fields are validated integers."""

    lat_stride: int = 6     # 0.24 deg
    lon_stride: int = 3     # 0.24 deg
    lat_start: int = 0
    lat_stop: int = NATIVE.nlat - 1
    lon_start: int = 0
    lon_stop: int = NATIVE.nlon - 1

    def __post_init__(self):
        _check_int("lat_stride", self.lat_stride, 1, 500)
        _check_int("lon_stride", self.lon_stride, 1, 500)
        _check_int("lat_start", self.lat_start, 0, NATIVE.nlat - 1)
        _check_int("lat_stop", self.lat_stop, self.lat_start, NATIVE.nlat - 1)
        _check_int("lon_start", self.lon_start, 0, NATIVE.nlon - 1)
        _check_int("lon_stop", self.lon_stop, self.lon_start, NATIVE.nlon - 1)

    @classmethod
    def region(cls, south: float, north: float, west: float, east: float, lat_stride: int = 6, lon_stride: int = 3):
        """Smallest strided window covering a box; the box may not cross 0 E (the grid's edge)."""
        w, e = west % 360.0, east % 360.0
        if not (-80.0 <= south < north <= 90.0 and w < e):
            raise ValueError("region needs south < north and must not cross 0 E")
        i0, j0 = int(np.floor((south + 80.0) / NATIVE.dlat + 1e-9)), int(np.floor(w / NATIVE.dlon + 1e-9))
        ni = int(np.ceil(((north + 80.0) / NATIVE.dlat - i0) / lat_stride - 1e-9))
        nj = int(np.ceil((e / NATIVE.dlon - j0) / lon_stride - 1e-9))
        return cls(lat_stride, lon_stride, i0, min(i0 + ni * lat_stride, NATIVE.nlat - 1),
                   j0, min(j0 + nj * lon_stride, NATIVE.nlon - 1))

    @property
    def lat_idx(self) -> np.ndarray:
        return np.arange(self.lat_start, self.lat_stop + 1, self.lat_stride)

    @property
    def lon_idx(self) -> np.ndarray:
        return np.arange(self.lon_start, self.lon_stop + 1, self.lon_stride)

    @property
    def grid(self) -> RegularGrid:
        return RegularGrid(NATIVE.lat0 + self.lat_start * NATIVE.dlat,
                           NATIVE.dlat * self.lat_stride, len(self.lat_idx),
                           NATIVE.lon0 + self.lon_start * NATIVE.dlon,
                           NATIVE.dlon * self.lon_stride, len(self.lon_idx))

    def hyperslab(self) -> str:
        return (f"[{self.lat_start}:{self.lat_stride}:{self.lat_stop}]"
                f"[{self.lon_start}:{self.lon_stride}:{self.lon_stop}]")


def uv_query(time_index: int, subset: Subset, depth_index: int = 0) -> str:
    """Constraint expression for u and v at one time and depth; built only from integers."""
    t = _check_int("time_index", time_index, 0, NTIME - 1)
    d = _check_int("depth_index", depth_index, 0, 39)
    slab = f"[{t}][{d}]" + subset.hyperslab()
    expr = f"water_u.water_u{slab},water_v.water_v{slab}"
    return URL + ".dods?" + expr.replace("[", "%5B").replace("]", "%5D")


def time_query(start: int, stop: int) -> str:
    start = _check_int("start", start, 0, NTIME - 1)
    stop = _check_int("stop", stop, start, NTIME - 1)
    return URL + f".dods?time%5B{start}:1:{stop}%5D,tau%5B{start}:1:{stop}%5D"


def decode_velocity(raw: np.ndarray) -> np.ndarray:
    """Int16 counts -> float32 m/s, land (fill) -> NaN."""
    raw = np.asarray(raw)
    out = raw.astype(np.float32) * np.float32(SCALE)
    out[raw == FILL] = np.nan
    return out


def decode_times(hours: np.ndarray) -> np.ndarray:
    return TIME_ORIGIN + (np.asarray(hours, np.float64) * 3600).round().astype("timedelta64[s]")


def fetch_time_axis(start: int = 0, stop: int = NTIME - 1) -> tuple[np.ndarray, np.ndarray]:
    arrays = dap2.parse_dods(dap2.fetch(time_query(start, stop)))
    return decode_times(arrays["time"]), arrays["tau"].astype(np.float64)


def row_tiles(subset: Subset, rows_per_tile: int) -> list[Subset]:
    """Split a subset into latitude bands of at most rows_per_tile output rows.

    The bands keep the same strides, cover every output row exactly once, and are
    returned south to north so they can be concatenated directly.
    """
    _check_int("rows_per_tile", rows_per_tile, 1, NATIVE.nlat)
    idx = subset.lat_idx
    out = []
    for k in range(0, len(idx), rows_per_tile):
        band = idx[k:k + rows_per_tile]
        out.append(Subset(subset.lat_stride, subset.lon_stride, int(band[0]), int(band[-1]),
                          subset.lon_start, subset.lon_stop))
    return out


def _fetch_tile(time_index: int, tile: Subset, verbose: bool, depth_index: int = 0):
    arrays = dap2.parse_dods(dap2.fetch(uv_query(time_index, tile, depth_index), timeout=180,
                                        attempts=8, verbose=verbose))
    return arrays["water_u"][0, 0], arrays["water_v"][0, 0]


def fetch_uv(time_index: int, subset: Subset, verbose: bool = False,
             rows_per_tile: int = 48, workers: int = 8, depth_index: int = 0):
    """(u, v) at DEPTHS[depth_index] in m/s on subset.grid, each (nlat, nlon), NaN on land.

    tds.hycom.org answers quickly but sends slowly per connection (measured 3-30 KB/s
    on 2026-12-18; a whole 8.5 MB global field timed out even from Colab), while
    parallel connections add up. So the field is fetched as latitude bands over a
    few concurrent connections, each band retried on its own.
    """
    from concurrent.futures import ThreadPoolExecutor

    _check_int("workers", workers, 1, 16)
    tiles = row_tiles(subset, rows_per_tile)
    with ThreadPoolExecutor(max_workers=workers) as pool:
        parts = list(pool.map(lambda t: _fetch_tile(time_index, t, verbose, depth_index), tiles))
    u = decode_velocity(np.concatenate([p[0] for p in parts], axis=0))
    v = decode_velocity(np.concatenate([p[1] for p in parts], axis=0))
    expect = (subset.grid.nlat, subset.grid.nlon)
    if u.shape != expect or v.shape != expect:
        raise dap2.DapError(f"unexpected shape {u.shape}/{v.shape}, wanted {expect}")
    return u, v


FIRST_TIME = np.datetime64("2018-12-04T12:00:00", "s")
LAST_TIME = np.datetime64("2024-09-05T09:00:00", "s")
MAX_GAP_STEPS = 9  # the five known gaps remove 7 steps in total (4 x 1, 1 x 3); keep a margin


def index_window(t_min, t_max, margin: int = MAX_GAP_STEPS) -> tuple[int, int]:
    """Index range of the time axis that must contain [t_min, t_max].

    Gaps only make real indices smaller than the cadence estimate, so the window
    reaches `margin` steps below the estimate and a few above.
    """
    t_min, t_max = np.datetime64(t_min, "s"), np.datetime64(t_max, "s")
    if t_min < FIRST_TIME or t_max > LAST_TIME or t_max < t_min:
        raise ValueError(f"{t_min}..{t_max} outside HYCOM GOFS 3.1 coverage "
                         f"{FIRST_TIME}..{LAST_TIME}")
    step = np.timedelta64(3 * 3600, "s")
    est_lo = int((t_min - FIRST_TIME) // step)
    est_hi = int(-(-(t_max - FIRST_TIME) // step))
    return max(0, est_lo - margin), min(NTIME - 1, est_hi + 2)


def indices_for(valid_times, axis_times: np.ndarray, offset: int = 0) -> list[int]:
    """Exact time matches only: HYCOM is instantaneous, so no temporal interpolation."""
    lookup = {t: i for i, t in enumerate(np.asarray(axis_times, "datetime64[s]"))}
    out = []
    for t in np.asarray(valid_times, "datetime64[s]"):
        if t not in lookup:
            raise ValueError(f"HYCOM has no field at {t}")
        out.append(offset + lookup[t])
    return out
