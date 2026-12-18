"""Timestamp alignment between atmospheric and ocean fields.

All times are naive UTC numpy datetime64[s]. GraphCast runs on a 6-hourly
grid; ocean products may be hourly, 3-hourly or daily means. Alignment picks,
for each target time, either an exact match or the pair of source times to
interpolate between, and refuses to extrapolate.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np


def to_utc_seconds(times) -> np.ndarray:
    t = np.asarray(times)
    if np.issubdtype(t.dtype, np.datetime64):
        return t.astype("datetime64[s]")
    # Strings like "2022-01-01T06:00" or "2022-01-01T06:00Z"
    return np.array([np.datetime64(str(s).rstrip("Z"), "s") for s in t.ravel()]).reshape(t.shape)


def lead_hours(init_time, valid_times) -> np.ndarray:
    init = to_utc_seconds(np.asarray([init_time]))[0]
    vt = to_utc_seconds(valid_times)
    return (vt - init).astype("timedelta64[s]").astype(np.int64) / 3600.0


@dataclass(frozen=True)
class Alignment:
    target: np.datetime64
    i0: int
    i1: int
    weight: float  # 0 -> source[i0], 1 -> source[i1]

    @property
    def exact(self) -> bool:
        return self.i0 == self.i1


def align(source_times, target_times, max_gap_hours: float = 24.0) -> list[Alignment]:
    """Map each target time onto the sorted source times.

    Raises ValueError if a target falls outside the source coverage or if the
    bracketing source times are more than max_gap_hours apart.
    """
    src = to_utc_seconds(source_times)
    tgt = to_utc_seconds(target_times)
    if src.ndim != 1 or len(src) == 0:
        raise ValueError("source_times must be a non-empty 1-D sequence")
    if np.any(np.diff(src) <= np.timedelta64(0, "s")):
        raise ValueError("source_times must be strictly increasing")
    src_s = src.astype(np.int64)
    out = []
    for t in tgt.ravel():
        ts = t.astype(np.int64)
        if ts < src_s[0] or ts > src_s[-1]:
            raise ValueError(f"{t} is outside source coverage {src[0]} .. {src[-1]}")
        j = int(np.searchsorted(src_s, ts, side="left"))
        if src_s[j] == ts:
            out.append(Alignment(t, j, j, 0.0))
            continue
        i0, i1 = j - 1, j
        gap_h = (src_s[i1] - src_s[i0]) / 3600.0
        if gap_h > max_gap_hours:
            raise ValueError(f"gap of {gap_h} h around {t} exceeds {max_gap_hours} h")
        out.append(Alignment(t, i0, i1, float((ts - src_s[i0]) / (src_s[i1] - src_s[i0]))))
    return out
