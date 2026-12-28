"""A tsunami in the open ocean: how an earthquake lifts the sea, and how that travels.

Two established pieces, nothing invented: the seafloor moves as a cut in an elastic half space does (Okada 1985), and the water follows the
linear long-wave equations on the turning sphere. No breaking, no flooding, no friction, walls at the coast. So: open ocean only.
The page solves the same equations on the graphics card (web/src/wave.js). Plan and tests: docs/experiments/arrivals-plan.md.
"""

from __future__ import annotations

import numpy as np

G, R, SPIN = 9.81, 6.371e6, 7.292e-5
SHALLOW = 10.0          # metres: what is shallower counts as a wall


def okada_up(x, y, depth, dip, length, width, strike_slip, dip_slip):
    """Metres the ground rises (Okada 1985, eq. 25-30, Poisson solid). Origin at the lower left end of the fault, x along strike, y up-dip; depth of that lower edge."""
    s, c = np.sin(np.radians(dip)), np.cos(np.radians(dip)); p, q = y * c + depth * s, y * s - depth * c; out = 0.0
    for xi, eta, sign in ((x, p, 1), (x, p - width, -1), (x - length, p, -1), (x - length, p - width, 1)):
        r = np.sqrt(xi**2 + eta**2 + q**2); X = np.sqrt(xi**2 + q**2); d = eta * s - q * c
        i4 = 0.5 / c * (np.log(r + d) - s * np.log(r + eta))
        with np.errstate(divide="ignore", invalid="ignore"):
            i5 = np.where(np.abs(xi) < 1e-9, 0.0, 1 / c * np.arctan((eta * (X + q * c) + X * (r + X) * s) / (xi * (r + X) * c)))
            t = np.where(np.abs(q) < 1e-9, 0.0, np.arctan(xi * eta / (q * r)))
        us = d * q / (r * (r + eta)) + q * s / (r + eta) + i4 * s; ud = d * q / (r * (r + xi)) + s * t - i5 * s * c
        out = out - sign * (strike_slip * us + dip_slip * ud) / (2 * np.pi)
    return out


def read_fault(path):
    """USGS basic_inversion.param. One row for each piece: lat, lon and depth (km) of its middle, slip m, rake, strike, dip; and its size in km.

    The file gives the upper corner where a piece begins: its first row is the printed corner of the fault, and only so does the ground rise
    as in USGS' own displacement file (tests/test_wave.py).
    """
    rows, size = [], []; here = None
    for line in open(path, encoding="ascii"):
        if "Dx=" in line:
            here = [float(line.split("Dx=")[1].split("km")[0]), float(line.split("Dy=")[1].split("km")[0])]
        f = line.split()
        if len(f) == 11 and not line.startswith("#"):
            v = [float(k) for k in f]; rows.append([v[0], v[1], v[2], v[3] / 100, v[4], v[5], v[6]]); size.append(here)
    f, size = np.array(rows), np.array(size); a, d = np.radians(f[:, 5]), np.radians(f[:, 6]); L, W = size.T
    east = L / 2 * np.sin(a) + W / 2 * np.cos(d) * np.cos(a); north = L / 2 * np.cos(a) - W / 2 * np.cos(d) * np.sin(a); km = np.radians(R / 1000)
    f[:, 0] += north / km; f[:, 1] += east / km / np.cos(np.radians(f[:, 0])); f[:, 2] += W / 2 * np.sin(d); return f, size


def lifted(lat, lon, fault, size, reach=1500e3):
    """Metres the seafloor rises at the places, from all pieces; each row of the fault is the middle of its piece."""
    up = np.zeros(np.broadcast(lat, lon).shape)
    for (la, lo, dep, slip, rake, strike, dip), (dx, dy) in zip(fault, size):
        east = np.radians((lon - lo + 180) % 360 - 180) * R * np.cos(np.radians((lat + la) / 2)); north = np.radians(lat - la) * R; k = np.hypot(east, north) < reach
        a, d = np.radians(strike), np.radians(dip); along = east[k] * np.sin(a) + north[k] * np.cos(a); updip = -east[k] * np.cos(a) + north[k] * np.sin(a); L, W = dx * 1e3, dy * 1e3
        up[k] += okada_up(along + L / 2, updip + W / 2 * np.cos(d), dep * 1e3 + W / 2 * np.sin(d), dip, L, W, slip * np.cos(np.radians(rake)), slip * np.sin(np.radians(rake)))
    return up


class Sea:
    """Long waves on a sphere: height at the middles of cells, water moving through their sides, one after the other in time.

    z: elevation in metres, rows from south to north, the columns going once around the Earth (ring) or not.
    """

    def __init__(self, lat, dlon, z, ring=True, dt=None, spin=SPIN):
        self.lat, self.ring = np.asarray(lat, float), ring; la = np.radians(self.lat); dy = np.radians(self.lat[1] - self.lat[0]) * R; self.cos = np.cos(la)[:, None]; dx = np.radians(dlon) * R * self.cos
        h = np.where(z < -SHALLOW, -z, 0.0).astype("f4"); self.h, self.wet = h, h > 0; e = np.roll(h, -1, 1); he = np.where((h > 0) & (e > 0), (h + e) / 2, 0)
        if not ring:
            he[:, -1] = 0
        hn = np.zeros_like(h); hn[:-1] = np.where((h[:-1] > 0) & (h[1:] > 0), (h[:-1] + h[1:]) / 2, 0); cn = np.zeros_like(self.cos); cn[:-1] = np.cos((la[:-1] + la[1:]) / 2)[:, None]
        limit = float(np.min(1 / np.sqrt(G * np.maximum(h, 1) * (1 / dx**2 + 1 / dy**2)))); self.dt = dt or 0.8 * limit; self.limit = limit; t = self.dt
        self.a = (G * t * he / dx).astype("f4"); self.b = (G * t * hn / dy).astype("f4"); self.c = (t / dx).astype("f4"); self.cn = cn.astype("f4"); self.d = (t / (dy * self.cos)).astype("f4")
        self.f = (2 * spin * np.sin(la) * t / 4).astype("f4")[:, None]; self.oe, self.on = he > 0, hn > 0; self.z = np.zeros_like(h); self.m = np.zeros_like(h); self.n = np.zeros_like(h); self.t = 0.0

    def step(self):
        z, m, n = self.z, self.m, self.n
        nn = n + np.roll(n, -1, 1); nn[1:] += nn[:-1].copy(); m += -self.a * (np.roll(z, -1, 1) - z) + np.where(self.oe, self.f * nn, 0)
        mm = m + np.roll(m, 1, 1); mm[:-1] += mm[1:].copy(); n[:-1] += -self.b[:-1] * (z[1:] - z[:-1]) - np.where(self.on, self.f * mm, 0)[:-1]
        flow = n * self.cn; out = flow.copy(); out[1:] -= flow[:-1]; z -= self.c * (m - np.roll(m, 1, 1)) + self.d * out; self.t += self.dt

    def run(self, seconds, probes=None, every=1):
        """probes: (row, column) as fractions. Returns times and heights there."""
        ts, hs = [], []; k = 0
        if probes is not None:
            r, c = np.asarray(probes, float).T; j, i = np.floor(r).astype(int), np.floor(c).astype(int); fr, fc = r - j, c - i; w = np.stack([(1 - fr) * (1 - fc), (1 - fr) * fc, fr * (1 - fc), fr * fc]); I = self.z.shape[1]; J = (np.stack([j, j, j + 1, j + 1]), np.stack([i, i + 1, i, i + 1]) % I)
        while self.t < seconds:
            if probes is not None and k % every == 0:
                ts.append(self.t); hs.append((w * self.z[J]).sum(0))
            self.step(); k += 1
            if k % 8 == 0:                      # ahead of the wave stand numbers of 1e-40, on which a processor is a hundred times slower
                for a in (self.z, self.m, self.n):
                    a[np.abs(a) < 1e-18] = 0
        return np.array(ts), np.array(hs)
