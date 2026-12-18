"""Minimal reader for OPeNDAP DAP2 binary (.dods) responses.

Why our own: the netCDF-C library bundled in the Windows netCDF4 wheels cannot find CA
certificates for HTTPS OPeNDAP, and the format is small. This uses Python's own HTTPS
stack (system certificate store) and supports exactly what Pelagos requests: plain
arrays of Int16/Int32/Float32/Float64.

Wire format (DAP2 spec, section 7.3.2): the DDS text, then the line "Data:\\n", then for
each array in DDS order: the element count twice as XDR uint32, followed by the
elements in XDR big-endian encoding. XDR has no 16-bit type, so Int16 arrives as 32-bit.
"""

from __future__ import annotations

import re
import time
import urllib.request

import numpy as np

_XDR = {"Int16": ">i4", "Int32": ">i4", "UInt16": ">u4", "UInt32": ">u4",
        "Float32": ">f4", "Float64": ">f8", "Byte": None}
_DECL = re.compile(r"^\s*(Int16|Int32|UInt16|UInt32|Float32|Float64)\s+(\w+)((?:\[[^\]]+\])+);",
                   re.MULTILINE)
_DIM = re.compile(r"\[\s*(\w+)\s*=\s*(\d+)\s*\]")
_NATIVE = {"Int16": np.int16, "Int32": np.int32, "UInt16": np.uint16, "UInt32": np.uint32,
           "Float32": np.float32, "Float64": np.float64}

MAX_RESPONSE_BYTES = 256 * 1024 * 1024


class DapError(ValueError):
    pass


def parse_dods(payload: bytes) -> dict[str, np.ndarray]:
    """Parse a .dods response into {variable name: array with its declared shape}."""
    marker = payload.find(b"\nData:\n")
    if marker < 0:
        text = payload[:500].decode("utf-8", "replace")
        raise DapError(f"no data section in response: {text!r}")
    dds = payload[:marker].decode("ascii", "replace")
    if dds.lstrip().startswith("Error"):
        raise DapError(dds.strip())
    data = memoryview(payload)[marker + len(b"\nData:\n"):]
    out: dict[str, np.ndarray] = {}
    pos = 0
    for dtype, name, dims in _DECL.findall(dds):
        shape = tuple(int(n) for _, n in _DIM.findall(dims))
        count = int(np.prod(shape))
        if pos + 8 > len(data):
            raise DapError("truncated response")
        n1, n2 = np.frombuffer(data[pos:pos + 8], ">u4")
        if n1 != count or n2 != count:
            raise DapError(f"{name}: count {n1}/{n2} does not match declared shape {shape}")
        pos += 8
        wire = np.dtype(_XDR[dtype])
        nbytes = count * wire.itemsize
        if pos + nbytes > len(data):
            raise DapError(f"{name}: truncated array")
        arr = np.frombuffer(data[pos:pos + nbytes], wire).astype(_NATIVE[dtype]).reshape(shape)
        out[name] = arr
        pos += nbytes
    if not out:
        raise DapError("no arrays declared in DDS")
    if pos != len(data):
        raise DapError(f"{len(data) - pos} unexpected trailing bytes")
    return out


def fetch(url: str, timeout: float = 300, attempts: int = 5, verbose: bool = False) -> bytes:
    """GET with retries; refuses non-HTTPS URLs and oversized responses."""
    if not url.startswith("https://"):
        raise DapError("only https URLs are allowed")
    last = None
    for attempt in range(1, attempts + 1):
        try:
            with urllib.request.urlopen(url, timeout=timeout) as r:
                body = r.read(MAX_RESPONSE_BYTES + 1)
            if len(body) > MAX_RESPONSE_BYTES:
                raise DapError("response too large")
            return body
        except OSError as e:  # includes URLError, timeouts, connection resets
            last = e
            if verbose:
                print(f"  attempt {attempt} failed: {type(e).__name__}; retrying", flush=True)
            time.sleep(min(60, 5 * attempt))
    raise DapError(f"giving up after {attempts} attempts: {last}")
