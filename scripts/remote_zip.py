"""Read single files out of a large zip on a server, with range requests: only the directory and the wanted parts travel."""
from __future__ import annotations

import io
import urllib.request
import zipfile


class Remote(io.RawIOBase):
    def __init__(self, url: str, block: int = 1 << 18):
        self.block, self.pos, self.kept, self.read_bytes = block, 0, {}, 0
        with urllib.request.urlopen(urllib.request.Request(url, headers={"Range": "bytes=0-0"}), timeout=60) as r:
            if r.status != 206:
                raise OSError("this server does not serve parts of a file")
            self.url, self.size = r.geturl(), int(r.headers["Content-Range"].split("/")[1])

    def seekable(self): return True
    def readable(self): return True
    def tell(self): return self.pos

    def seek(self, off, whence=0):
        self.pos = off + (0 if whence == 0 else self.pos if whence == 1 else self.size); return self.pos

    def readinto(self, b):
        n = min(len(b), self.size - self.pos)
        if n <= 0: return 0
        i = self.pos // self.block; j = (self.pos + n - 1) // self.block
        if i not in self.kept:
            hi = min(self.size, (max(j, i + 3) + 1) * self.block) - 1
            with urllib.request.urlopen(urllib.request.Request(self.url, headers={"Range": f"bytes={i * self.block}-{hi}"}), timeout=90) as r: data = r.read()
            self.read_bytes += len(data)
            if len(self.kept) > 64: self.kept.clear()
            for k in range(0, len(data), self.block): self.kept[i + k // self.block] = data[k:k + self.block]
        part = self.kept[i][self.pos - i * self.block:][:n]; b[:len(part)] = part; self.pos += len(part); return len(part)


def archive(url: str) -> tuple[zipfile.ZipFile, Remote]:
    r = Remote(url); return zipfile.ZipFile(io.BufferedReader(r, 1 << 18)), r


def member(url: str, z: zipfile.ZipFile, r: Remote, name: str) -> bytes:
    """One file of the archive in a single request, checked against the archive's own checksum."""
    import struct
    import zlib
    i = z.getinfo(name)
    with urllib.request.urlopen(urllib.request.Request(r.url, headers={"Range": f"bytes={i.header_offset}-{min(r.size, i.header_offset + 30 + 1024 + len(name) + i.compress_size) - 1}"}), timeout=240) as f: raw = f.read()
    a, b = struct.unpack("<HH", raw[26:30]); body = raw[30 + a + b:][:i.compress_size]
    data = body if i.compress_type == 0 else zlib.decompress(body, -15)
    if zlib.crc32(data) != i.CRC: raise OSError(f"{name}: checksum")
    return data
