"""A small reader of tiled GeoTIFFs with one float or integer band: enough for the elevation models of build_cities.py.

Reads a window from a file, or from a URL by range requests (Copernicus GLO-30), without GDAL. Compressions: none, deflate, ZSTD (this needs
Python 3.14 or the package zstandard). Predictors: none, horizontal, floating point.
"""
from __future__ import annotations

import struct
import urllib.request
import zlib

import numpy as np

SIZE = {1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 8: 2, 9: 4, 11: 4, 12: 8, 16: 8}
CODE = {1: "B", 3: "H", 4: "I", 6: "b", 8: "h", 9: "i", 11: "f", 12: "d", 16: "Q"}


def unzstd(raw: bytes, size: int) -> bytes:
    try:
        from compression import zstd
        return zstd.decompress(raw)
    except ImportError:
        import zstandard
        return zstandard.ZstdDecompressor().decompress(raw, max_output_size=size)


class Bytes:
    """A file or a URL as something that can be cut."""
    def __init__(self, src: str) -> None:
        self.url = src if src.startswith("https://") else None
        self.f = None if self.url else open(src, "rb")

    def __call__(self, at: int, n: int) -> bytes:
        if self.f:
            self.f.seek(at)
            return self.f.read(n)
        q = urllib.request.Request(self.url, headers={"Range": f"bytes={at}-{at + n - 1}"})
        with urllib.request.urlopen(q, timeout=60) as r:
            return r.read()


class Tiff:
    def __init__(self, src: str) -> None:
        self.read = Bytes(src)
        head = self.read(0, 65536)
        self.e = "<" if head[:2] == b"II" else ">"
        magic, at = struct.unpack(self.e + "HI", head[2:8])
        if magic != 42:
            raise ValueError("not a classic TIFF")
        tags, n = {}, struct.unpack(self.e + "H", head[at:at + 2])[0]
        for i in range(n):
            tag, typ, count = struct.unpack(self.e + "HHI", head[at + 2 + 12 * i:at + 10 + 12 * i])
            size, raw = SIZE[typ] * count, head[at + 10 + 12 * i:at + 14 + 12 * i]
            if size > 4:
                off = struct.unpack(self.e + "I", raw)[0]
                raw = head[off:off + size] if off + size <= len(head) else self.read(off, size)
            tags[tag] = raw[:size].split(b"\0")[0].decode("latin1") if typ == 2 else [v for v in struct.unpack(self.e + f"{count}{CODE[typ]}", raw[:size])] if typ in CODE else None
        g = tags.get
        self.w, self.h, self.tw, self.th = g(256)[0], g(257)[0], g(322)[0], g(323)[0]
        self.comp, self.pred, bits, fmt = g(259)[0], (g(317) or [1])[0], g(258)[0], (g(339) or [1])[0]
        self.dtype = np.dtype(f"{self.e}{'uif'[fmt - 1]}{bits // 8}")
        self.offsets, self.counts, self.nodata = g(324), g(325), float(g(42113)) if g(42113) else None
        sx, sy, _ = g(33550)
        tie = g(33922)
        self.step, self.west, self.north = (sx, sy), tie[3] - tie[0] * sx, tie[4] + tie[1] * sy

    def _tile(self, i: int) -> np.ndarray:
        n = self.counts[i]
        if not n:
            return np.full((self.th, self.tw), self.nodata or 0, self.dtype)
        raw = self.read(self.offsets[i], n)
        if self.comp in (8, 32946):
            raw = zlib.decompress(raw)
        elif self.comp == 50000:
            raw = unzstd(raw, self.th * self.tw * self.dtype.itemsize)
        elif self.comp != 1:
            raise ValueError(f"compression {self.comp}")
        k = self.dtype.itemsize
        if self.pred == 3:
            b = np.frombuffer(raw, np.uint8).reshape(self.th, self.tw * k)
            b = np.add.accumulate(b, axis=1, dtype=np.uint8).reshape(self.th, k, self.tw)
            return np.ascontiguousarray(b.transpose(0, 2, 1)).view(f">f{k}").reshape(self.th, self.tw).astype(self.dtype)
        a = np.frombuffer(raw, self.dtype).reshape(self.th, self.tw)
        return np.add.accumulate(a, axis=1, dtype=self.dtype) if self.pred == 2 else a

    def window(self, west: float, south: float, east: float, north: float) -> tuple[np.ndarray, tuple[float, float]]:
        """The band inside the box as float32, NaN where there is no value; and its north-west corner."""
        c0, c1 = (int(round((x - self.west) / self.step[0])) for x in (west, east))
        r0, r1 = (int(round((self.north - y) / self.step[1])) for y in (north, south))
        c0, r0, c1, r1 = max(0, c0), max(0, r0), min(self.w, c1), min(self.h, r1)
        out, across = np.full((r1 - r0, c1 - c0), np.nan, np.float32), -(-self.w // self.tw)
        for ty in range(r0 // self.th, (r1 - 1) // self.th + 1):
            for tx in range(c0 // self.tw, (c1 - 1) // self.tw + 1):
                a, y, x = self._tile(ty * across + tx).astype(np.float32), ty * self.th, tx * self.tw
                if self.nodata is not None:
                    a = np.where(a == np.float32(self.nodata), np.nan, a)
                y0, y1, x0, x1 = max(y, r0), min(y + self.th, r1), max(x, c0), min(x + self.tw, c1)
                out[y0 - r0:y1 - r0, x0 - c0:x1 - c0] = a[y0 - y:y1 - y, x0 - x:x1 - x]
        return out, (self.west + c0 * self.step[0], self.north - r0 * self.step[1])
