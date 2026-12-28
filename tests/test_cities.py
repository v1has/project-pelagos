"""The six cities (scripts/build_cities.py) and the small reader of elevation tiles they were built with (scripts/geotiff.py)."""

import gzip
import json
import struct
import sys
import zlib
from pathlib import Path

import numpy as np
import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
from geotiff import Tiff  # noqa: E402

CITIES = ROOT / "web" / "data" / "cities"
INDEX = json.loads((CITIES / "index.json").read_text(encoding="utf-8"))
BY = {c["id"]: c for c in INDEX["cities"]}


def tiff(path, a, tile, predictor, west=10.0, north=50.0, step=(0.5, 0.25), nodata=-9999):
    """A tiled, deflated GeoTIFF of floats, written by hand."""
    h, w = a.shape; blobs = []
    for y in range(0, h, tile):
        for x in range(0, w, tile):
            t = np.full((tile, tile), nodata, "<f4"); q = a[y:y + tile, x:x + tile]; t[:q.shape[0], :q.shape[1]] = q
            if predictor == 3:
                b = t.astype(">f4").view(np.uint8).reshape(tile, tile, 4).transpose(0, 2, 1).reshape(tile, tile * 4)
                raw = np.diff(b.astype(np.int16), axis=1, prepend=0).astype(np.uint8).tobytes()
            else:
                raw = t.tobytes()
            blobs.append(zlib.compress(raw))
    text = f"{nodata}\0".encode(); tags = [(256, 4, [w]), (257, 4, [h]), (258, 3, [32]), (259, 3, [8]), (317, 3, [predictor]), (322, 3, [tile]), (323, 3, [tile]), (324, 4, None), (325, 4, [len(b) for b in blobs]),
        (339, 3, [3]), (33550, 12, [*step, 0.0]), (33922, 12, [0.0, 0.0, 0.0, west, north, 0.0]), (42113, 2, text)]
    code, size = {2: "s", 3: "H", 4: "I", 12: "d"}, {2: 1, 3: 2, 4: 4, 12: 8}; end = 8 + 2 + 12 * len(tags) + 4; extra = b""; at = 4096; offs = []
    for b in blobs:
        offs.append(at); at += len(b)
    head = b"II" + struct.pack("<HI", 42, 8) + struct.pack("<H", len(tags))
    for tag, typ, v in tags:
        v = offs if v is None else v; raw = v if typ == 2 else struct.pack(f"<{len(v)}{code[typ]}", *v)
        if len(raw) > 4:
            field, extra = struct.pack("<I", end + len(extra)), extra + raw
        else:
            field = raw.ljust(4, b"\0")
        head += struct.pack("<HHI", tag, typ, len(raw) // size[typ]) + field
    out = head + b"\0" * 4 + extra; assert len(out) <= 4096
    path.write_bytes(out.ljust(4096, b"\0") + b"".join(blobs))


@pytest.mark.parametrize("predictor", (1, 3))
def test_a_window_is_the_part_of_the_picture_it_names(tmp_path, predictor):
    a = np.random.default_rng(1).normal(0, 5, (50, 70)).astype(np.float32); a[3, 4] = -9999; f = tmp_path / "a.tif"; tiff(f, a, 32, predictor)
    t = Tiff(str(f)); assert t.step == (0.5, 0.25) and (t.west, t.north) == (10.0, 50.0)       # cells wider than high, as DeltaDTM's are north of 50 degrees
    got, corner = t.window(11, 40, 30, 49.75); assert corner == (11.0, 49.75) and got.shape == (39, 38)
    want = a[1:40, 2:40].copy(); want[want == -9999] = np.nan; np.testing.assert_array_equal(got, want); assert np.isnan(got[2, 2])


def ground(cid):
    raw = gzip.decompress((CITIES / f"{cid}.bin.gz").read_bytes()); n = INDEX["n"]; assert len(raw) == n * n + 2 * BY[cid]["roads"]
    q = np.cumsum(np.frombuffer(raw[:n * n], np.uint8).reshape(n, n), axis=1, dtype=np.uint8); return q, np.frombuffer(raw[n * n:], "<i2")


@pytest.mark.parametrize("cid", BY)
def test_a_city_file_says_what_its_index_says(cid):
    """The shares are counted on the 30 m source; the picture is coarser and may differ by a little, not by much."""
    q, _ = ground(cid); c = BY[cid]; land = q[q < 255] * INDEX["step"] + INDEX["low"]; assert set(np.unique(q)) <= {*range(161), 255}
    assert abs((q < 255).mean() - c["land"]) < 0.02
    for m, share in c["lower"].items():
        assert abs((land < float(m)).mean() - share) < 0.06, f"{cid} below {m} m"


@pytest.mark.parametrize("cid", BY)
def test_the_streets_of_a_city_stay_near_it(cid):
    _, a = ground(cid); k = ways = 0
    while k < len(a):
        w, m = int(a[k]), int(a[k + 1]); assert 0 <= w <= 3 and m >= 2; p = np.cumsum(a[k + 2:k + 2 + 2 * m].reshape(m, 2).astype(int), axis=0); assert p.min() > -INDEX["unit"] and p.max() < 2 * INDEX["unit"]; k += 2 + 2 * m; ways += 1
    assert ways > 300


def test_what_the_page_says_about_low_cities():
    """Statistics Netherlands and PBL: Amsterdam's ground lies about two metres below the sea. Jakarta's low part is the north."""
    assert BY["amsterdam"]["lower"]["0"] > 0.8 and BY["amsterdam"]["lower"]["-4"] < 0.3; q, _ = ground("jakarta"); m = q * INDEX["step"] + INDEX["low"]; dry = q < 255; half = len(q) // 2
    north, south = ((m < 2) & dry)[:half].sum() / dry[:half].sum(), ((m < 2) & dry)[half:].sum() / dry[half:].sum(); assert north > 5 * max(south, 1e-9)
