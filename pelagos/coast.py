"""The fine coast: the shapes of Natural Earth 1:10m, turned into cells of 0.01 degrees around one place.

The page draws these cells and lets things land on them, so what is seen and what is computed are the same coast. They come
from the same source as the coarse grid of pelagos/shore.py, which covers the Earth and knows the names. Made by
scripts/build_coast.py, read in the browser by web/src/coast.js with the same rule; checked cell by cell.

    coast.bin.gz   points in rings, 0.001 degrees: three byte planes (low, middle, high) each of the ring lengths and of the
                   zigzag differences of longitude and of latitude, from one point to the next through all rings
    coast.json     sizes, checksum, and which cells of 5 degrees have a coast at all (one bit each, from the south-west)

A cell is land if its middle lies inside the shapes (even-odd). A ring too small to be sure of a middle marks the cell of its
first point, so that no island is lost.
"""

from __future__ import annotations

import gzip
import hashlib
import json
from dataclasses import dataclass
from pathlib import Path

import numpy as np

DIR = Path(__file__).resolve().parents[1] / "web" / "data" / "shore"
UNIT, STEP, ROUND, TILE = 1000, 10, 360000, 5          # units in a degree, units in a cell, units around the Earth, degrees


def _planes(a) -> bytes:
    z = np.asarray(a, np.int64); z = (z << 1) ^ (z >> 63)
    if z.max() >= 1 << 24:
        raise ValueError("too large for 24 bits")
    b = z.astype("<u4").view(np.uint8).reshape(-1, 4); return b"".join(b[:, k].tobytes() for k in range(3))


def _unplane(raw: bytes, at: int, n: int) -> np.ndarray:
    b = np.frombuffer(raw, np.uint8, 3 * n, at).reshape(3, n).astype(np.int64); z = b[0] | b[1] << 8 | b[2] << 16; return (z >> 1) ^ -(z & 1)


def tiles(box) -> str:
    """Hex of one bit per 5 degree cell: 1 if the box of some ring touches it."""
    t = np.zeros((180 // TILE, 360 // TILE), bool)
    for x0, y0, x1, y1 in np.asarray(box) / UNIT:
        r = slice(int(max(0, (y0 + 90) // TILE)), int(min(180 // TILE - 1, (y1 + 90) // TILE)) + 1); c = slice(int(max(0, (x0 + 180) // TILE)), int(min(360 // TILE - 1, (x1 + 180) // TILE)) + 1); t[r, c] = True
    return np.packbits(t, axis=None, bitorder="little").tobytes().hex()


def pack(rings: list[np.ndarray], sources: dict) -> tuple[bytes, dict]:
    """rings: (n, 2) integers, longitude and latitude in 0.001 degrees, the first point not repeated."""
    xy = np.concatenate(rings); d = np.diff(xy, axis=0, prepend=0); n = np.array([len(r) for r in rings])
    raw = _planes(n) + _planes(d[:, 0]) + _planes(d[:, 1]); z = gzip.compress(raw, 9, mtime=0)
    # a long ring touches many tiles only with its box: cut it into short pieces for the tiles
    at = np.r_[0, np.cumsum(n)]; box = [np.r_[xy[i:j].min(0), xy[i:j].max(0)] for a, b in zip(at[:-1], at[1:]) for i, j in ((k, min(b, k + 9)) for k in range(a, b, 8))]
    return z, {"format": "pelagos-coast", "format_version": 1, "unit": 1 / UNIT, "cell": STEP / UNIT, "rings": len(rings), "points": len(xy), "bytes": len(z), "raw_bytes": len(raw),
               "sha256": hashlib.sha256(z).hexdigest(), "tile": TILE, "tiles": tiles(box), "sources": sources}


@dataclass
class Coast:
    off: np.ndarray                  # start of every ring
    xy: np.ndarray                   # points, every ring closed
    box: np.ndarray                  # of every ring: west, south, east, north


def read(folder: Path = DIR) -> Coast:
    d = json.loads((folder / "coast.json").read_text(encoding="utf-8")); z = (folder / "coast.bin.gz").read_bytes()
    if d["format"] != "pelagos-coast" or len(z) != d["bytes"] or hashlib.sha256(z).hexdigest() != d["sha256"]:
        raise ValueError("coast.bin.gz does not match coast.json")
    raw = gzip.decompress(z); m, n = d["rings"], d["points"]; k = _unplane(raw, 0, m)
    x, y = (np.cumsum(_unplane(raw, 3 * m + 3 * n * i, n)) for i in (0, 1)); at = np.r_[0, np.cumsum(k)]; xy = np.stack([x, y], 1)
    rings = [np.r_[xy[a:b], xy[a:a + 1]] for a, b in zip(at[:-1], at[1:])]
    return Coast(np.r_[0, np.cumsum(k + 1)], np.concatenate(rings), np.array([[*r.min(0), *r.max(0)] for r in rings]))


def corner(lat: float, lon: float, n: int = 1200) -> tuple[int, int]:
    """South-western corner, in whole cells, of the window of n by n cells around a place."""
    return int(np.floor(lat * 100 + 0.5)) - n // 2, int(np.floor(lon * 100 + 0.5)) - n // 2


def cells(c: Coast, lat0: int, lon0: int, n: int = 1200) -> np.ndarray:
    """n by n cells of 0.01 degrees from a south-western corner given in whole cells; it may lie across the date line."""
    a = np.zeros((n, n + 1), np.uint8); X0, Y0, side = lon0 * STEP, lat0 * STEP, n * STEP; tiny = []
    for turn in (-ROUND, 0, ROUND):
        for i in np.flatnonzero((c.box[:, 2] + turn >= X0) & (c.box[:, 0] + turn <= X0 + side) & (c.box[:, 3] >= Y0) & (c.box[:, 1] <= Y0 + side)):
            b = c.box[i]; p = c.xy[c.off[i]:c.off[i + 1]] + [turn, 0]
            if b[2] - b[0] < 2 * STEP and b[3] - b[1] < 2 * STEP:
                tiny.append(p[0].tolist())
            for (x1, y1), (x2, y2) in zip(p[:-1].tolist(), p[1:].tolist()):
                if y1 == y2:
                    continue
                lo, hi = (y1, y2) if y1 < y2 else (y2, y1)
                for r in range(int(max(0, -((Y0 + STEP / 2 - lo) // STEP))), int(min(n - 1, -((Y0 + STEP / 2 - hi) // STEP) - 1)) + 1):
                    x = x1 + (Y0 + (r + 0.5) * STEP - y1) * (x2 - x1) / (y2 - y1); a[r, int(min(n, max(0, np.ceil((x - X0) / STEP - 0.5))))] ^= 1
    a = np.bitwise_xor.accumulate(a, axis=1)[:, :n]
    for x, y in tiny:
        r, k = (y - Y0) // STEP, (x - X0) // STEP
        if 0 <= r < n and 0 <= k < n:
            a[r, k] = 1
    return a.astype(bool)


class Window:
    """Land around a place as the page has it: the fine cells, and outside of them the coarse grid."""

    step = STEP / UNIT

    def __init__(self, coast: Coast, lat: float, lon: float, beyond, n: int = 1200):
        self.lat0, self.lon0 = corner(lat, lon, n); self.a, self.n, self.beyond = cells(coast, self.lat0, self.lon0, n), n, beyond

    def __call__(self, lat, lon):
        lat, lon = np.asarray(lat, float), np.asarray(lon, float); ok = np.isfinite(lat) & np.isfinite(lon); la, lo = np.where(ok, lat, 0.0), np.where(ok, lon, 0.0)
        r, c = np.floor(la * 100 - self.lat0).astype(np.int64), np.floor(np.mod(lo * 100 - self.lon0, 36000.0)).astype(np.int64); own = (r >= 0) & (r < self.n) & (c < self.n)
        return ok & np.where(own, self.a[np.where(own, r, 0), np.where(own, c, 0)], self.beyond(la, lo))
