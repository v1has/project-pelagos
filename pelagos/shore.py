"""The shore: which 0.05 degree cells are land, what each stretch of coast is called, and the towns near it.

One small file for the page and for Python (web/data/shore/, made by scripts/build_shore.py from Natural Earth 1:10m):

    shore.bin.gz   the land mask, one bit per cell, rows from south to north, then one uint16 per *coast cell*
    shore.json     its grid, checksum and sizes, the names of the regions, the towns

A cell is land if at least half of it is. An island smaller than that still gets the one cell it lies in, because an island
that a slick can reach must be there to be reached; such islands are drawn too large. A coast cell is a land cell with water
among its eight neighbours. Coast cells are numbered in the order of the mask, so that no positions need to be stored.
"""

from __future__ import annotations

import gzip
import hashlib
import json
from dataclasses import dataclass
from pathlib import Path

import numpy as np

STEP, NLAT, NLON = 0.05, 3600, 7200
DIR = Path(__file__).resolve().parents[1] / "web" / "data" / "shore"


def coast_cells(land: np.ndarray) -> np.ndarray:
    """Land cells with water among their eight neighbours; the grid wraps in longitude."""
    p = np.pad(np.pad(~land, ((0, 0), (1, 1)), mode="wrap"), ((1, 1), (0, 0)), constant_values=False)
    near = np.zeros(land.shape, bool)
    for a in (0, 1, 2):
        for b in (0, 1, 2):
            if a != 1 or b != 1:
                near |= p[a:a + land.shape[0], b:b + land.shape[1]]
    return land & near


def pack(land: np.ndarray, region: np.ndarray, names: list[str], towns: list, sources: dict) -> tuple[bytes, dict]:
    raw = np.packbits(land, axis=None, bitorder="little").tobytes() + region[coast_cells(land)].astype("<u2").tobytes()
    z = gzip.compress(raw, 9, mtime=0)
    return z, {"format": "pelagos-shore", "format_version": 1, "step": STEP, "nlat": NLAT, "nlon": NLON, "lat0": -90 + STEP / 2, "lon0": -180 + STEP / 2,
               "coast": int(coast_cells(land).sum()), "bytes": len(z), "raw_bytes": len(raw), "sha256": hashlib.sha256(z).hexdigest(),
               "regions": names, "towns": towns, "sources": sources}


@dataclass
class Shore:
    land: np.ndarray
    region: np.ndarray               # 0 away from the coast and where a coast has no name
    names: list
    towns: list                      # [name, lat, lon, people]

    @staticmethod
    def cell(lat, lon):
        r = np.clip(np.floor((np.asarray(lat, float) + 90.0) / STEP), 0, NLAT - 1).astype(np.int64)
        return r, np.floor(np.mod(np.asarray(lon, float) + 180.0, 360.0) / STEP).astype(np.int64) % NLON

    def __call__(self, lat, lon):
        ok = np.isfinite(lat) & np.isfinite(lon)
        return ok & self.land[self.cell(np.where(ok, lat, 0.0), np.where(ok, lon, 0.0))]

    def name(self, lat: float, lon: float) -> str:
        """The region of the nearest named coast cell, looking up to three cells away."""
        r, c = (int(x) for x in self.cell(lat, lon)); best = (1e9, 0)
        for a in range(-3, 4):
            for b in range(-3, 4):
                if 0 <= r + a < NLAT:
                    k = int(self.region[r + a, (c + b) % NLON])
                    if k and a * a + b * b < best[0]:
                        best = (a * a + b * b, k)
        return self.names[best[1]] if best[1] else ""


def read(folder: Path = DIR) -> Shore:
    d = json.loads((folder / "shore.json").read_text(encoding="utf-8")); z = (folder / "shore.bin.gz").read_bytes()
    if len(z) != d["bytes"] or hashlib.sha256(z).hexdigest() != d["sha256"]:
        raise ValueError("shore.bin.gz does not match shore.json")
    raw = gzip.decompress(z); n = NLAT * NLON // 8
    if d["format"] != "pelagos-shore" or len(raw) != n + 2 * d["coast"]:
        raise ValueError("shore.bin.gz has the wrong size")
    land = np.unpackbits(np.frombuffer(raw, np.uint8, n), bitorder="little").astype(bool).reshape(NLAT, NLON)
    region = np.zeros(land.shape, np.uint16); region[coast_cells(land)] = np.frombuffer(raw, "<u2", offset=n)
    return Shore(land, region, d["regions"], d["towns"])
