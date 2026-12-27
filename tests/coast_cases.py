"""The six places in which picture, landing, Python and browser must agree on every cell (docs/research/mvp.md, criteria 3 and 4)."""

import hashlib

import numpy as np

from pelagos import coast, shore
from pelagos.drift import ashore

PLACES = {"Aegean": [37.4, 25.2], "Mauritius": [-20.4, 57.8], "Oresund": [55.8, 12.6], "Maldives": [4.2, 73.3], "Fiji, across the date line": [-17.2, 179.8], "Louisiana": [29.3, -89.6]}


def ways(at, n=60):
    """n straight ways of up to 40 km around a place, as a hash would throw them: the same in both languages."""
    k = np.arange(n); a = k * 2.399963229728653; la0, lo0 = at[0] + 0.9 * np.sin(a) * (k + 1) / n, at[1] + 1.1 * np.cos(a) * (k + 1) / n
    return la0, (lo0 + 540) % 360 - 180, la0 + 0.35 * np.cos(2 * a), (lo0 + 0.35 * np.sin(3 * a) + 540) % 360 - 180


def fixture() -> list:
    c, s, out = coast.read(), shore.read(), []
    for name, at in PLACES.items():
        w = coast.Window(c, *at, s); x = ways(at); ok = ~np.asarray(w(x[0], x[1])); hit, la, lo = ashore(w, *x)
        out.append({"name": name, "at": at, "corner": [int(w.lat0), int(w.lon0)], "land": int(w.a.sum()), "sha256": hashlib.sha256(np.packbits(w.a, axis=None, bitorder="little").tobytes()).hexdigest(),
                    "ways": [[float(v) for v in y] for y in zip(*x)], "wet": ok.tolist(), "hit": np.asarray(hit).tolist(), "end": [[float(a), float(b)] for a, b in zip(la, lo)]})
    return out
