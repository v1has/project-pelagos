"""Turn NOAA's three frozen flood maps of Norfolk (1, 3 and 6 ft) into one: at which height of the sea does the water come?

    python scripts/build_rise.py [--check]

Reads only web/sea-level/slr_*.png and conf_*.png (scripts/build_norfolk.py), downloads nothing, and writes web/sea-level/rise.png
and rise.json. rise.png holds, for each of the 1024 x 1024 places,
  red    the height of the sea at which water connected with the sea arrives, in 1/40 ft above MHHW; 0 it is there already, 255 not by 6 ft
  green  the first of NOAA's three heights at which the place lies lower than the water without being connected with it; 0 never
  blue   bits 1, 2, 4: NOAA's confidence there is low (below 80 %) at 1, 3, 6 ft

What is NOAA's and what is ours: the maps at 1, 3 and 6 ft come out of this file as NOAA drew them (tested, pixel by pixel; rise.json counts the few exceptions).
Between them NOAA draws no map, but it shades the depth of the water. Each map stretches that shading in its own way, so a colour has
no fixed depth; two points of each scale are known all the same: at the edge of the water the depth is 0, and where the lower map
begins to be wet the depth is the difference of the two levels. In between we interpolate. In the band from 1 to 3 ft the maps at 3 and
at 6 ft tell the height independently: rise.json says how well they agree. Below 1 ft only the order is known.
"""

from __future__ import annotations

import argparse
import hashlib
import io
import json
import sys
import warnings
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
DIR = ROOT / "web" / "sea-level"
LEVELS = (1, 3, 6)
PER_FOOT = 40
DRY, LOW = -1, -2            # shade of a dry place, and of one that lies low without being connected
LOW_GREEN = (85, 255, 0)     # NOAA's colour for low-lying, unconnected ground
SHALLOW = (192, 240, 243)    # NOAA's palest blue, the edge of the water
OPEN = (9, 9, 145)           # and its colour for open water, outside the scale
UNSURE = (255, 170, 0)


def rgba(name: str) -> np.ndarray:
    return np.asarray(Image.open(DIR / name).convert("RGBA")).astype(int)


def shades(maps: dict[int, np.ndarray]) -> dict[int, np.ndarray]:
    """Position of every pixel on NOAA's scale of depth, 0 shallow upward: the colours form one line without gaps, followed from its pale end."""
    left = {tuple(int(v) for v in c) for a in maps.values() for c in np.unique(a[a[..., 3] > 0][:, :3], axis=0)} - {LOW_GREEN, OPEN}
    order = [SHALLOW]
    left.remove(SHALLOW)
    while left:
        near = min(sorted(left), key=lambda c: sum((p - q) ** 2 for p, q in zip(c, order[-1])))
        gap = sum((p - q) ** 2 for p, q in zip(near, order[-1])) ** 0.5
        if gap > 12:
            raise ValueError(f"the depth colours do not form one scale: jump of {gap:.0f} after {order[-1]}")
        order.append(near)
        left.remove(near)
    order.append(OPEN)
    place = {(r << 16) | (g << 8) | b: i for i, (r, g, b) in enumerate(order)}
    out = {}
    for ft, a in maps.items():
        key = (a[..., 0] << 16) | (a[..., 1] << 8) | a[..., 2]
        s = np.full(key.shape, DRY)
        for k in np.unique(key):
            if int(k) in place:
                s[key == k] = place[int(k)]
        s[key == (LOW_GREEN[0] << 16 | LOW_GREEN[1] << 8 | LOW_GREEN[2])] = LOW
        s[a[..., 3] == 0] = DRY
        out[ft] = s
    return out


def around(f: np.ndarray) -> np.ndarray:
    """The 3 x 3 neighbourhood of every pixel, along the first axis."""
    p = np.pad(f, 1, mode="edge")
    return np.stack([p[1 + y:p.shape[0] - 1 + y, 1 + x:p.shape[1] - 1 + x] for y in (-1, 0, 1) for x in (-1, 0, 1)])


def anchor(high: np.ndarray, low: np.ndarray, sea: np.ndarray) -> tuple[int, float]:
    """The shade in the higher map at which the lower map begins to be wet, and the share of pixels on the wrong side of it.
    Only pixels whose neighbours agree with them: on a bank one pixel wide the two maps happen to show different sides of it."""
    calm = np.all([np.all(around(s >= 0) == (s >= 0), axis=0) for s in (high, low)], axis=0) & (high >= 0) & ~sea & (low != LOW)
    wet, dry = high[calm & (low >= 0)], high[calm & (low == DRY)]
    wrong = [((wet < t).mean() + (dry >= t).mean()) / 2 for t in range(1, 251)]
    return int(np.argmin(wrong)) + 1, float(min(wrong))


def build() -> tuple[np.ndarray, dict]:
    s = shades({ft: rgba(f"slr_{ft}ft.png") for ft in LEVELS})
    wet = {ft: s[ft] >= 0 for ft in LEVELS}
    for a, b in ((1, 3), (3, 6)):
        if (wet[a] & (s[b] == DRY)).any():
            raise ValueError(f"wet at {a} ft and dry at {b} ft")
    # In a handful of places NOAA draws connected water at one height and unconnected ground at the next: here water that has come stays.
    cut_off = (wet[1] & (s[3] == LOW)) | (wet[3] & (s[6] == LOW))
    wet[3] |= wet[1]
    wet[6] |= wet[3]
    top = max(v.max() for v in s.values())      # the shade of open water
    sea = s[1] == top
    (k31, e31), (k63, e63), (k61, e61) = anchor(s[3], s[1], sea), anchor(s[6], s[3], sea), anchor(s[6], s[1], sea)
    by3 = 3 - np.interp(s[3], [0, k31, top], [0, 2, 3])           # ground height from the map at 3 ft, and from the one at 6 ft
    by6 = 6 - np.interp(s[6], [0, k63, k61, top], [0, 3, 5, 6])
    mid = wet[3] & ~wet[1]
    a, b = np.clip(by3[mid], 1, 3), np.clip(by6[mid], 1, 3)
    level = np.full(sea.shape, np.nan)
    first = wet[1] & ~sea
    rank = np.argsort(np.argsort(-s[1][first], kind="stable"), kind="stable")
    level[first] = (rank + 0.5) / rank.size
    level[mid] = (a + b) / 2
    high = wet[6] & ~wet[3]
    level[high] = np.clip(by6[high], 3, 6)
    # A bank one pixel wide has a random shade: take the middle of what lies around it, within the same band of NOAA's.
    band = np.select([first, mid, high], [1, 2, 3], 0)
    n, m = around(level), around(band)
    with warnings.catch_warnings():
        warnings.simplefilter("ignore", RuntimeWarning)      # no neighbour in the same band
        level = np.where(band > 0, np.nanmedian(np.where(m == band, n, np.nan), axis=0), level)
    red = np.full(sea.shape, 255)
    for k, lo, hi in ((1, 0, 1), (2, 1, 3), (3, 3, 6)):
        q = band == k
        red[q] = np.clip(np.ceil(level[q] * PER_FOOT), lo * PER_FOOT + 1, hi * PER_FOOT)
    red[sea] = 0
    green = np.zeros_like(red)
    for ft in reversed(LEVELS):
        green[s[ft] == LOW] = ft
    blue = np.zeros_like(red)
    for i, ft in enumerate(LEVELS):
        c = rgba(f"conf_{ft}ft.png")
        blue[(c[..., :3] == UNSURE).all(-1) & (c[..., 3] > 0)] |= 1 << i
    d = np.abs(a - b)
    land = ~sea
    facts = {
        "made_by": "scripts/build_rise.py from NOAA's slr_1ft, slr_3ft, slr_6ft and conf_*ft tiles (sources.json)",
        "levels_exactly_noaa_ft": list(LEVELS), "steps_per_foot": PER_FOOT, "connected_below_but_not_above_places": int(cut_off.sum()),
        "shade_anchors": {"3 ft map, 2 ft deep": k31, "6 ft map, 3 ft deep": k63, "6 ft map, 5 ft deep": k61},
        "share_on_the_wrong_side": {"3 ft map, 2 ft deep": round(e31, 3), "6 ft map, 3 ft deep": round(e63, 3), "6 ft map, 5 ft deep": round(e61, 3)},
        "between_1_and_3_ft_two_maps_differ_ft": {"mean": round(float(d.mean()), 2), "nine_in_ten_below": round(float(np.quantile(d, 0.9)), 2), "places": int(mid.sum())},
        "share_of_land_flooded": {str(ft): round(float((wet[ft] & land).sum() / land.sum()), 4) for ft in LEVELS},
        "share_of_land_low_unconnected": {str(ft): round(float((s[ft] == LOW).sum() / land.sum()), 4) for ft in LEVELS},
    }
    return np.stack([red, green, blue], -1).astype(np.uint8), facts


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--check", action="store_true", help="compare with the files in web/sea-level instead of writing them")
    args = ap.parse_args()
    px, facts = build()
    if args.check:
        same = np.array_equal(px, np.asarray(Image.open(DIR / "rise.png").convert("RGB")))
        print("same" if same else "different")
        return 0 if same else 1
    buf = io.BytesIO()
    Image.fromarray(px).save(buf, format="PNG", optimize=True)
    facts |= {"file": "rise.png", "bytes": len(buf.getvalue()), "sha256": hashlib.sha256(buf.getvalue()).hexdigest()}
    (DIR / "rise.png").write_bytes(buf.getvalue())
    (DIR / "rise.json").write_text(json.dumps(facts, indent=2) + "\n", encoding="utf-8", newline="\n")
    print(json.dumps(facts, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
