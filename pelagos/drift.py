"""Where things that float at the surface go: oil, a person, a lost container, a buoy without its drogue.

    dx/dt = u(x, t) + a |W| along the wind + c |W| across it + u'          and a random walk of diffusivity K

u is the surface current, W the wind at 10 m. `a` and `c` belong to the thing (THINGS). u' is what we do not
know: errors of current and wind, waves, eddies below the grid. It is a first-order Markov process ("random
flight": Griffa 1996, LaCasce 2008) of spread s and memory T, because an error of a current lasts for days.

Two crowds of particles are followed, and must not be mixed up:

* the *best guess*: u' = 0; only the walk and the range of `a` spread it. It is one plausible patch.
* the *doubt*: with u'. The area holding 90 % of it is meant to hold the true place 9 times out of 10. How often
  it really does was measured with drifting buoys (docs/experiments/adrift-results.md).

Neither is an amount of oil per area.

The shore. The current is carried on a few cells into the model's land (`fill`), because the model's coast is
coarser than the real one. A particle that meets land stays there: the fine cells around the place of the release
(pelagos/coast.py), or the coarse grid of the Earth (pelagos/shore.py). Oil can
float off again and people can swim: neither is modelled, so times are those of the first contact.

The browser runs the same scheme (web/src/drift-engine.js). The noise is a hash of particle, step and channel, not a
stream, so that both can be compared number by number (tests/web_cases.py, web/tests/drift-tests.js).

Not here: waves as such (part of their push is in `a`), vertical mixing, evaporation, emulsion, sinking, ice, tides
beyond what the current field has, surf.
"""

from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np

from .geo import EARTH_RADIUS_M, RegularGrid

DEG_M = np.radians(1.0) * EARTH_RADIUS_M
AFLOAT, ASHORE, LEFT = 0, 1, 2          # LEFT: the data end here
_MASK = 0xFFFFFFFF


# ------------------------------------------------------------------ noise
def _mix(h):
    h = np.asarray(h, np.uint64) & _MASK
    h ^= h >> 16; h = (h * 0x85EBCA6B) & _MASK
    h ^= h >> 13; h = (h * 0xC2B2AE35) & _MASK
    return h ^ (h >> 16)


def uniform(seed: int, i, k: int, c: int):
    """Uniform numbers in (0, 1) for particles i at step k in channel c; the same in the browser."""
    h = _mix((np.asarray(i, np.uint64) * 0x9E3779B1 + seed) & _MASK)
    h = _mix(h ^ ((k * 0x85EBCA77 + c * 0xC2B2AE3D) & _MASK))
    return (h.astype(np.float64) + 0.5) / 4294967296.0


def normals(seed: int, i, k: int, c: int):
    """Two independent standard normal numbers per particle (Box-Muller)."""
    r = np.sqrt(-2.0 * np.log(uniform(seed, i, k, 2 * c)))
    a = 2.0 * np.pi * uniform(seed, i, k, 2 * c + 1)
    return r * np.cos(a), r * np.sin(a)


# ------------------------------------------------------------------ fields
def fill(u, v, cells: int = 3):
    """Carry the values at the edge of the data `cells` cells further, each the mean of its known neighbours."""
    u, v = np.array(u, np.float64), np.array(v, np.float64)
    for _ in range(cells):
        ok = np.isfinite(u) & np.isfinite(v)
        n = np.zeros(u.shape); su = np.zeros(u.shape); sv = np.zeros(u.shape)
        a, b = np.where(ok, u, 0.0), np.where(ok, v, 0.0)
        for di in (-1, 0, 1):
            for dj in (-1, 0, 1):
                if not (di or dj):
                    continue
                src = (slice(max(0, di), u.shape[0] + min(0, di)), slice(max(0, dj), u.shape[1] + min(0, dj)))
                dst = (slice(max(0, -di), u.shape[0] + min(0, -di)), slice(max(0, -dj), u.shape[1] + min(0, -dj)))
                n[dst] += ok[src]; su[dst] += a[src]; sv[dst] += b[src]
        new = ~ok & (n > 0)
        u[new], v[new] = su[new] / n[new], sv[new] / n[new]
    return u, v


@dataclass
class Film:
    """A vector field in time on a regular grid: u, v shaped (time, nlat, nlon), hours increasing."""

    hours: np.ndarray
    grid: RegularGrid
    u: np.ndarray
    v: np.ndarray

    def at(self, t: float):
        """Sampler (lat, lon) -> (u, v) at hour t; NaN outside. Longitude wraps on a global grid."""
        h, g = self.hours, self.grid
        t = min(max(t, h[0]), h[-1])
        i1 = min(len(h) - 1, int(np.searchsorted(h, t, side="right"))); i0 = max(0, i1 - 1)
        w = 0.0 if i1 == i0 else (t - h[i0]) / (h[i1] - h[i0])

        def sample(lat, lon):
            r = (lat - g.lat0) / g.dlat
            c = np.mod(lon - g.lon0, 360.0) / g.dlon
            if not g.periodic_lon:
                span = 360.0 / g.dlon
                c = np.where(c > span - 1e-6, c - span, c)
            out = ~np.isfinite(r) | ~np.isfinite(c) | (r < -1e-6) | (r > g.nlat - 1 + 1e-6) | ((not g.periodic_lon) & ((c < -1e-6) | (c > g.nlon - 1 + 1e-6)))
            r, c = np.where(out, 0.0, r), np.where(out, 0.0, c)
            r = np.clip(r, 0, g.nlat - 1)
            if not g.periodic_lon:
                c = np.clip(c, 0, g.nlon - 1)
            r0 = np.minimum(r.astype(np.int64), g.nlat - 2); c0 = c.astype(np.int64)
            fr, fc = r - r0, c - c0
            if g.periodic_lon:
                c0 = c0 % g.nlon; c1 = (c0 + 1) % g.nlon
            else:
                c0 = np.minimum(c0, g.nlon - 2); fc = c - c0; c1 = c0 + 1

            def one(f):
                def two(a):
                    return (a[r0, c0] * (1 - fc) + a[r0, c1] * fc) * (1 - fr) + (a[r0 + 1, c0] * (1 - fc) + a[r0 + 1, c1] * fc) * fr
                x = two(f[i0])
                return np.where(out, np.nan, x if w == 0 else x * (1 - w) + two(f[i1]) * w)
            return one(self.u), one(self.v)
        return sample


# ------------------------------------------------------------------ what floats
@dataclass(frozen=True)
class Thing:
    """What the wind does to a floating thing.

    along: (lowest, highest) share of the wind speed, evenly spread over the particles and kept by each.
    across: the same across the wind; half of the particles go to either side.
    drift: speeds along and across at no wind, m/s (Allen's regression lines do not pass through zero).
    scatter: standard error of the regression along and across, m/s, kept by each particle.
    walk: diffusivity of the random walk, m2/s.
    """

    name: str
    along: tuple = (0.0, 0.0)
    across: float = 0.0
    drift: tuple = (0.0, 0.0)
    scatter: tuple = (0.0, 0.0)
    walk: float = 10.0
    source: str = ""


_ALLEN = "Allen (2005), U.S. Coast Guard R&D Center CG-D-05-05, as tabulated in OpenDrift's OBJECTPROP.DAT"
THINGS = {
    "oil": Thing("oil", along=(0.01, 0.04), source="NOAA GNOME: windage 1 to 4 %, diffusion 1e5 cm2/s"),
    "buoy": Thing("buoy", along=(0.01, 0.01), walk=0.0, source="fitted, see docs/experiments/adrift-results.md"),
    "person": Thing("person", along=(0.0096, 0.0096), across=0.0054, scatter=(0.12, 0.094), source=_ALLEN + " (PIW-1)"),
    "raft": Thing("raft", along=(0.0375, 0.0375), across=0.0078, drift=(-0.023, -0.036), scatter=(0.044, 0.036), source=_ALLEN + " (LIFE-RAFT-DB-12)"),
}


@dataclass(frozen=True)
class Doubt:
    """Spread of the unknown velocity: s2 = still2 + (share |u at release|)2, in m/s; it is remembered for `memory_h` hours."""

    still: float = 0.0
    share: float = 0.0
    memory_h: float = 48.0


DOUBT = Doubt(still=0.10, share=0.45, memory_h=24.0)        # fitted on drifting buoys of January 2022: docs/experiments/adrift-results.md


@dataclass
class Run:
    hours: np.ndarray                # since the release
    lat: np.ndarray                  # (hour, particle); the last place is kept once a particle is ashore
    lon: np.ndarray
    fate: np.ndarray                 # AFLOAT, ASHORE or LEFT
    when: np.ndarray                 # hours since the release at which the fate was met; inf while afloat
    start: np.ndarray = field(default=None)

    def fate_at(self, h: float):
        return np.where(self.when <= h, self.fate, AFLOAT)


def ashore(land, la0, lo0, la1, lo1):
    """Where the way from one place to the next first meets land: (hit, lat, lon), the end of the way if it does not.

    land.step, if there is one, is the size of its cells in degrees: the way is looked at that finely, so that nothing hops
    over a narrow island within the hour. Without it only the end counts.
    """
    la, lo = la1.copy(), lo1.copy(); hit = np.asarray(land(la1, lo1)).copy(); step = getattr(land, "step", None)
    if step:
        dla, dlo = la1 - la0, (lo1 - lo0 + 540.0) % 360.0 - 180.0; n = np.maximum(1, np.ceil(np.maximum(np.abs(dla), np.abs(dlo)) / step)); n = np.where(np.isfinite(n), n, 1).astype(int)
        for j in range(int(n.max(initial=1)) - 1, 0, -1):              # backwards: the first place met is written last
            k = np.flatnonzero(n > j); a, b = la0[k] + dla[k] * j / n[k], (lo0[k] + dlo[k] * j / n[k] + 540.0) % 360.0 - 180.0
            on = np.asarray(land(a, b)); la[k[on]], lo[k[on]], hit[k[on]] = a[on], b[on], True
    return hit, la, lo


def drift(lat, lon, t0_h: float, hours: int, current: Film | None, wind: Film | None, thing: Thing, *,
          doubt: Doubt | None = None, land=None, frozen: bool = False, delay_h=0.0, steps_per_hour: int = 1,
          seed: int = 1, windage=None, back: bool = False) -> Run:
    """Follow particles for `hours` hours from t0_h.

    land(lat, lon) -> bool: the shore mask. frozen: current and wind stay as they are at t0_h. delay_h: hours after t0_h at
    which each particle is let go; until then it waits at its place. windage: overrides the range in thing.along.
    back: run the film backward, for where something came from.
    """
    lat, lon = np.array(np.atleast_1d(lat), np.float64), np.array(np.atleast_1d(lon), np.float64)
    n, i, dt, sign = len(lat), np.arange(len(lat)), 3600.0 / steps_per_hour, -1.0 if back else 1.0
    delay = np.broadcast_to(np.asarray(delay_h, np.float64), (n,))
    lo, hi = thing.along if windage is None else (windage, windage)
    z = normals(seed, i, 0, 0)
    along = lo + (hi - lo) * uniform(seed, i, 0, 2)
    side = np.where(uniform(seed, i, 0, 3) < 0.5, -1.0, 1.0)
    e1, e2 = normals(seed, i, 0, 2)
    along0 = thing.drift[0] + thing.scatter[0] * e1
    across, across0 = side * thing.across, side * thing.drift[1] + thing.scatter[1] * e2
    leeway = bool(np.any(along) or thing.across or any(thing.drift) or any(thing.scatter)) and wind is not None
    keep = np.exp(-dt / 3600.0 / doubt.memory_h) if doubt else 0.0
    walk = np.sqrt(2.0 * thing.walk * dt)

    # A stationary OU velocity error conditional on each particle's release conditions.
    # Keep its amplitude fixed along that path, including at the RK midpoint.
    amplitude = np.full(n, np.nan) if doubt else None

    def velocity(la, lo_, t, releasing=None):
        t = t0_h if frozen else t
        if current is None:
            u = v = np.zeros(n)
        else:
            u, v = current.at(t)(la, lo_)
        if doubt and releasing is not None:
            amplitude[releasing] = np.hypot(doubt.still, doubt.share * np.hypot(u[releasing], v[releasing]))
        if leeway:
            wu, wv = wind.at(t)(la, lo_)
            s = np.hypot(wu, wv); q = np.where(s > 1e-6, 1.0 / np.maximum(s, 1e-6), 0.0)
            # below 1 m/s the offsets of the regression fade out: no wind, no leeway
            fade = np.minimum(1.0, s)
            d, x = along * s + along0 * fade, across * s + across0 * fade
            u = u + (d * wu - x * wv) * q
            v = v + (d * wv + x * wu) * q
        if doubt:
            k = np.nan_to_num(amplitude)
            u, v = u + k * z[0], v + k * z[1]
        return u, v

    fate, when = np.zeros(n, np.int64), np.full(n, np.inf)
    with np.errstate(invalid="ignore"):
        if land is not None:
            on = np.asarray(land(lat, lon)); fate[on], when[on] = ASHORE, 0.0
        off = ~np.isfinite(velocity(lat, lon, t0_h)[0]) & (fate == AFLOAT); fate[off], when[off] = LEFT, 0.0
        lats, lons = [lat.copy()], [lon.copy()]
        for k in range(1, hours * steps_per_hour + 1):
            t = t0_h + sign * (k - 1) * dt / 3600.0; since = (k - 1) * dt / 3600.0
            go = (fate == AFLOAT) & (delay <= since + 1e-9)
            c = np.cos(np.radians(lat))
            u, v = velocity(lat, lon, t, go & np.isnan(amplitude) if doubt else None)
            half = sign * dt / 2.0
            la, lo_ = lat + v * half / DEG_M, lon + u * half / (DEG_M * c)
            u, v = velocity(la, lo_, t + sign * dt / 7200.0)
            a, b = normals(seed, i, k, 1)
            la = lat + (sign * v * dt + walk * b) / DEG_M
            lo_ = lon + (sign * u * dt + walk * a) / (DEG_M * np.cos(np.radians(0.5 * (lat + la))))
            lost = go & ~(np.isfinite(la) & np.isfinite(lo_) & (np.abs(la) < 88.0))
            fate[lost], when[lost] = LEFT, since + dt / 3600.0
            go = go & ~lost
            lo_ = (lo_ + 540.0) % 360.0 - 180.0
            if land is not None:
                on, la, lo_ = ashore(land, lat, lon, la, lo_); hit = go & on; fate[hit], when[hit] = ASHORE, since + dt / 3600.0
            lat, lon = np.where(go, la, lat), np.where(go, lo_, lon)
            if doubt:
                e = normals(seed, i, k, 0); r = np.sqrt(1.0 - keep * keep)
                z = keep * z[0] + r * e[0], keep * z[1] + r * e[1]
            if k % steps_per_hour == 0:
                lats.append(lat.copy()); lons.append(lon.copy())
    return Run(np.arange(hours + 1.0), np.stack(lats), np.stack(lons), fate, when)


def disc(lat: float, lon: float, km: float, n: int):
    """n places spread evenly over a disc of radius km (a sunflower), as web/src/dye.js."""
    i = np.arange(n); r = np.sqrt((i + 0.5) / n) * km * 1000.0; b = i * np.pi * (3.0 - np.sqrt(5.0))
    return lat + r * np.cos(b) / DEG_M, lon + r * np.sin(b) / (DEG_M * np.cos(np.radians(lat)))


# ------------------------------------------------------------------ the area that holds a share of a crowd
def _plane(lat, lon, at):
    k = np.cos(np.radians(at[0]))
    return np.stack([((np.asarray(lon) - at[1] + 540.0) % 360.0 - 180.0) * k * DEG_M / 1000.0, (np.asarray(lat) - at[0]) * DEG_M / 1000.0])


def rank_in(lat, lon, at) -> float:
    """Share of a crowd that lies in denser places than `at` (0 in the middle, 1 outside all of it).

    A place is in the q-region of the crowd if this is below q. The density is a sum of Gaussians, with the crowd's own
    covariance shrunk by Scott's rule. A member's own Gaussian is left out when its density is measured.
    """
    ok = np.isfinite(lat) & np.isfinite(lon)
    mid = float(np.mean(np.asarray(lat)[ok])), float(np.asarray(lon)[ok][0])
    p = _plane(np.asarray(lat)[ok], np.asarray(lon)[ok], mid); q = _plane(at[0], at[1], mid)
    n = p.shape[1]
    cov = np.cov(p) * n ** (-1.0 / 3.0) + np.eye(2) * 0.25
    L = np.linalg.inv(np.linalg.cholesky(cov)); p, q = L @ p, L @ q
    d2 = ((p[:, :, None] - p[:, None, :]) ** 2).sum(0)
    own = (np.exp(-0.5 * d2).sum(1) - 1.0) / (n - 1)
    here = np.exp(-0.5 * ((p - q[:, None]) ** 2).sum(0)).mean()
    return float(np.mean(own > here))
