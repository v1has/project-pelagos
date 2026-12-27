"""Test T of docs/experiments/events-plan.md: when did the wave arrive? Long-wave speed over the real sea floor, against the arrival times of NCEI/WDS.

    python research/events/waves.py        # docs/experiments/events-waves.json
"""

from __future__ import annotations

import json
import time
from pathlib import Path

import netCDF4
import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import dijkstra

ROOT = Path(__file__).resolve().parents[2]; EV = ROOT / "data" / "events"; G, R = 9.81, 6371.0
EVENTS = {"T1 Tohoku 2011": (5413, [(38.297, 142.373)]), "T2 Sumatra 2004": (2439, [(3.3, 95.9), (6, 94.3), (9, 92.6), (13.5, 92.9)])}


def sphere(la, lo):
    la, lo = np.radians(la), np.radians(lo); return np.stack([np.cos(la) * np.cos(lo), np.cos(la) * np.sin(lo), np.sin(la)], -1)


def far(a, b):
    return 2 * R * np.arcsin(np.clip(np.linalg.norm(a - b, axis=-1) / 2, 0, 1))


class Sea:
    """The sea floor as a net: every cell joined to 32 others around it, so that a straight way is at most 0.6 % too long."""

    def __init__(self, step=2):
        with netCDF4.Dataset(EV / "relief06.nc") as d:
            la, lo, z = (np.asarray(d[k][:], float) for k in ("lat", "lon", "z"))
        lo, z = lo[:-1], z[:, :-1]; self.la, self.lo, self.z = la[::step], lo[::step], z[::step, ::step]; self.n = self.z.shape
        self.id = np.full(self.n, -1); wet = self.z < -10; self.id[wet] = np.arange(wet.sum()); self.at = np.stack([g[wet] for g in np.meshgrid(self.la, self.lo, indexing="ij")], 1); self.p = sphere(*self.at.T); self.slow = 1 / np.sqrt(G * -self.z[wet])
        I, J, W = [], [], []
        for a, b in [(0, 1), (1, 0), (1, 1), (1, -1), (1, 2), (2, 1), (1, -2), (2, -1), (1, 3), (3, 1), (1, -3), (3, -1), (2, 3), (3, 2), (2, -3), (3, -2)]:
            q = np.full(self.n, -1); q[:self.n[0] - a] = np.roll(self.id, -b, 1)[a:]; k = (self.id >= 0) & (q >= 0); i, j = self.id[k], q[k]
            mid = np.full(self.n, np.nan); r, c = np.nonzero(k); dry = np.zeros(len(r), bool); slow = (self.slow[i] + self.slow[j]) / 2; m = max(a, abs(b))
            for f in range(1, m):                                             # cells on the way: they have to be water, and their speed counts
                x = self.id[np.round(r + a * f / m).astype(int), np.round(c + b * f / m).astype(int) % self.n[1]]; dry |= x < 0; slow = slow + self.slow[x]
            w = far(self.p[i], self.p[j]) * 1000 * slow / m; I.append(i[~dry]); J.append(j[~dry]); W.append(w[~dry]); del mid
        N = len(self.p); self.net = coo_matrix((np.concatenate(W), (np.concatenate(I), np.concatenate(J))), (N, N)).tocsr()

    def near(self, la, lo, km):
        d = far(self.p, sphere(la, lo)); k = int(np.argmin(d)); return k if d[k] <= km else None

    def from_(self, line):
        """Hours from a line of places to every cell of water."""
        pts = [(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f) for a, b in zip(line, line[1:]) for f in np.linspace(0, 1, 20)] or line
        src = sorted({self.near(*p, 60) for p in pts} - {None}); return dijkstra(self.net, directed=False, indices=src, min_only=True) / 3600, pts


def main():
    t0 = time.time(); sea = Sea(); out = {"cells": len(sea.p), "seconds to build": round(time.time() - t0, 1)}
    for name, (event, line) in EVENTS.items():
        t0 = time.time(); T, pts = sea.from_(line); took = time.time() - t0; src = sphere(*np.array(pts).T); rec = {}; lost = {"doubtful or no time": 0, "nearer than 500 km": 0, "no water within 30 km": 0}
        for f in sorted((EV / "runups").glob(f"{event}_*.json")):
            for x in json.loads(f.read_text())["items"]:
                if x.get("travHours") is None and x.get("travMins") is None:
                    continue
                h = (x.get("travHours") or 0) + (x.get("travMins") or 0) / 60
                if x.get("doubtful") == "y" or h <= 0 or x.get("latitude") is None:
                    lost["doubtful or no time"] += 1; continue
                d = far(src, sphere(x["latitude"], x["longitude"])).min()
                if d < 500:
                    lost["nearer than 500 km"] += 1; continue
                k = sea.near(x["latitude"], x["longitude"], 30)
                if k is None or not np.isfinite(T[k]):
                    lost["no water within 30 km"] += 1; continue
                rec.setdefault((round(x["latitude"] * 4), round(x["longitude"] * 4)), []).append((h, T[k], d / (0.198 * 3600), x["latitude"], x["longitude"], x["locationName"], x["country"]))
        o = np.array([np.median([r[0] for r in v]) for v in rec.values()]); m, s, la, lo = (np.array([np.mean([r[i] for r in v]) for v in rec.values()]) for i in (1, 2, 3, 4)); em, es = 100 * np.abs(m - o) / o, 100 * np.abs(s - o) / o
        b = np.floor(la / 10) * 100 + np.floor(lo / 10); ids = np.unique(b); at = [np.flatnonzero(b == i) for i in ids]; rng = np.random.default_rng(0); boot = [np.median(em[i]) - np.median(es[i]) for i in (np.concatenate([at[j] for j in rng.integers(0, len(ids), len(ids))]) for _ in range(4000))]
        worst = np.argsort(-em)[:6]; names = [f"{v[0][5]}, {v[0][6]}" for v in rec.values()]
        out[name] = {"places": len(o), "blocks": len(ids), "left out": lost, "seconds to run": round(took, 1), "median error, %": round(float(np.median(em)), 1), "with one speed, %": round(float(np.median(es)), 1), "difference, 97.5 %": [round(float(v), 1) for v in (np.median(em) - np.median(es), *np.percentile(boot, [1.25, 98.75]))],
                     "median error, minutes": round(float(np.median(np.abs(m - o)) * 60), 1), "model early (-) or late (+), median minutes": round(float(np.median(m - o) * 60), 1), "within 5 %": round(float((em <= 5).mean()), 2), "within 10 %": round(float((em <= 10).mean()), 2),
                     "over 5 h away": {"places": int((o > 5).sum()), "median error, %": round(float(np.median(em[o > 5])), 1), "minutes": round(float(np.median(np.abs(m - o)[o > 5]) * 60), 1)}, "worst": [[names[i], round(float(o[i]), 2), round(float(m[i]), 2)] for i in worst]}
        np.savez(EV / f"wave_{event}.npz", observed=o, model=m, one=s, lat=la, lon=lo)
    (ROOT / "docs" / "experiments" / "events-waves.json").write_text(json.dumps(out, indent=1)); print(json.dumps(out, indent=1))


if __name__ == "__main__":
    main()
