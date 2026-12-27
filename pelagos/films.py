"""Fields as films for the drift engine (pelagos/drift.py): from arrays, or from the files of the public site."""

from __future__ import annotations

from pathlib import Path

import numpy as np

from . import webpack
from .drift import Film, fill
from .geo import RegularGrid


def as_film(times, origin, grid, u, v, cells=3) -> Film:
    """Hours are counted from `origin`; the values at the coast are carried `cells` cells further."""
    h = np.array([(np.datetime64(str(t).rstrip("Z"), "s") - origin) / np.timedelta64(1, "h") for t in times], float)
    if cells:
        both = [fill(a, b, cells) for a, b in zip(u, v)]
        u, v = (np.stack([b[k] for b in both]).astype(np.float32) for k in (0, 1))
    return Film(h, grid, u, v)


def web_film(site: Path, name: str, role: str, origin, factor: int = 1, cells: int = 3) -> Film:
    """A field of the site (site/artifacts/<name>*/web) at one of its levels."""
    d = next(Path(site).glob(f"{name}*")) / "web"
    ix = webpack.parse_web_index_bytes((d / "index.json").read_bytes())
    f = next(x for x in ix["fields"] if x["role"] == role)
    lv = next(x for x in f["levels"] if x["factor"] == factor)
    raw = np.stack([webpack.read_chunk(d, ix, f, factor, t) for t in range(len(ix["valid_times"]))])
    x = np.where(raw == f["missing"], np.nan, raw * f["scale"] + f.get("offset", 0)).astype(np.float32)
    return as_film(ix["valid_times"], origin, RegularGrid.from_dict(lv["grid"]), x[:, 0], x[:, 1], cells)
