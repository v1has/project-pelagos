"""The seafloor under the journey: web/src/route.js, from the ground layer that the globe shows.

    python scripts/build_route.py

Every leg is the shortest way between two stations, read at equal steps. Land shows as land.
"""

from __future__ import annotations

import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from pelagos.layers import read_layer  # noqa: E402

# Where the stations of web/src/travel.js look, in their order.
STATIONS = [(33.0, -64.0), (37.84, -68.88), (36.5, -62.0), (50.0, -35.0), (2.0, -27.0), (-37.5, 22.0), (0.0, 77.0), (11.35, 142.3)]
STEPS = 22      # pieces of a leg


def route() -> tuple[list[int], list[float]]:
    """Metres above the sea along the whole way, STEPS values per leg and the last station; length of each leg in km."""
    z, _, grid, _ = read_layer(ROOT / "web" / "data" / "layers", "ground", 1)
    lats, lons = np.asarray(grid.lats), np.asarray(grid.lons)

    def at(v) -> int:
        lat, lon = np.degrees(np.arcsin(v[2])), np.degrees(np.arctan2(v[1], v[0]))
        return round(float(z[int(np.argmin(np.abs(lats - lat))), int(np.argmin(np.abs((lons - lon + 180) % 360 - 180)))]))

    xyz = [np.array([np.cos(a) * np.cos(b), np.cos(a) * np.sin(b), np.sin(a)]) for a, b in np.radians(STATIONS)]
    out, legs = [], []
    for p, q in zip(xyz, xyz[1:]):
        w = float(np.arccos(np.clip(p @ q, -1, 1)))
        legs.append(6371 * w)
        out += [at((np.sin((1 - t) * w) * p + np.sin(t * w) * q) / np.sin(w)) for t in np.arange(STEPS) / STEPS]
    return [*out, at(xyz[-1])], legs


if __name__ == "__main__":
    r, legs = route()
    (ROOT / "web" / "src" / "route.js").write_text(
        "// Made by scripts/build_route.py from the ground layer: metres above the sea along the journey, the shortest way\n"
        f"// from station to station, {STEPS} steps a leg. Legs are drawn equally long; in truth they measure {min(legs):.0f} to {max(legs):.0f} km.\n"
        f"export const STEPS = {STEPS};\nexport const FLOOR = [{', '.join(map(str, r))}];\n", encoding="utf-8", newline="\n")
    print(len(r), "values,", min(r), "to", max(r), "m; stations:", r[::STEPS], [round(x) for x in legs])
