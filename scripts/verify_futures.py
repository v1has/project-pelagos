"""Independent check of the findings reported on exp/pelagos-futures (commit d65cd4d).

    python scripts/verify_futures.py <folder with that branch's web/experiments/data>

Deliberately does not import that branch's pelagos/exp_physics.py: every formula is written
again here, from the definitions, on the same inputs. Prints JSON; the write-up is
docs/experiments/futures-audit.md.
"""

from __future__ import annotations

import gzip
import json
import sys
from pathlib import Path

import numpy as np
from scipy.stats import rankdata, spearmanr

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from pelagos.artifact import parse_manifest_bytes, read_vector_field  # noqa: E402
from pelagos.geo import EARTH_RADIUS_M as R, RegularGrid, latlon_to_xyz  # noqa: E402
from pelagos.interp import bilinear  # noqa: E402
from pelagos.release import distance_km, release  # noqa: E402

OM = 7.2921159e-5
out: dict = {}


def load(folder: Path, manifest: str, key: str):
    m = json.loads((folder / manifest).read_text())
    f = m["files"][key]
    q = np.frombuffer(gzip.decompress((folder / f["file"]).read_bytes()), "<i2").reshape(f["shape"])
    return np.where(q == -32768, np.nan, q * f["scale"] + f["offset"]), m


def field(art: str, name: str, role: str):
    d = ROOT / "artifacts" / art
    m = parse_manifest_bytes((d / "manifest.json").read_bytes())
    e = next(f for f in m["fields"] if f["name"] == name and f["role"] == role)
    u, v = read_vector_field(d, e, verify=True)
    t = np.array([np.datetime64(x[:-1]) for x in m["valid_times"]])
    return u, v, RegularGrid.from_dict(m["grid"]), t, m["valid_times"]


def geostrophy(D: Path):
    ssh, m = load(D / "geoid_abyss", "manifest.json", "ssh")
    g = RegularGrid.from_dict(m["grid"])
    u, v, go, _, iso = U0
    k = iso.index("2022-01-05T12:00:00Z")
    la, lo = np.meshgrid(g.lats, g.lons, indexing="ij")
    uo, vo = bilinear(u[k], go, la, lo), bilinear(v[k], go, la, lo)
    f = 2 * OM * np.sin(np.radians(la))
    wrap = np.concatenate([ssh[:, -1:], ssh, ssh[:, :1]], 1)
    with np.errstate(all="ignore"):
        ex = np.gradient(wrap, axis=1)[:, 1:-1] / (np.radians(g.dlon) * R * np.cos(np.radians(la)))
        ey = np.gradient(ssh, np.radians(g.dlat) * R, axis=0)
        ug, vg = -9.81 / f * ey, 9.81 / f * ex
    w = np.cos(np.radians(la))
    for name, sel in {"all |lat|>=15": np.abs(la) >= 15, "fast (>0.5 m/s), |lat|>=15": (np.abs(la) >= 15) & (np.hypot(uo, vo) > 0.5),
                      "5-15 deg": (np.abs(la) >= 5) & (np.abs(la) < 15)}.items():
        ok = sel & np.isfinite(ug + vg + uo + vo) & (np.hypot(ug, vg) < 5)
        a, b = np.hypot(ug, vg)[ok], np.hypot(uo, vo)[ok]
        ang = np.degrees(np.arccos(np.clip((ug * uo + vg * vo)[ok] / (a * b + 1e-12), -1, 1)))
        out[f"geostrophy {name}"] = {"n": int(ok.sum()), "speed r": round(float(np.corrcoef(a, b)[0, 1]), 3),
            "median speed geo, model": [round(float(np.median(x)), 3) for x in (a, b)],
            "median |difference|": round(float(np.median(np.hypot(ug - uo, vg - vo)[ok])), 3),
            "vector variance explained": round(float(1 - np.sum((w * ((ug - uo) ** 2 + (vg - vo) ** 2))[ok]) / np.sum((w * (uo ** 2 + vo ** 2))[ok])), 3),
            "median angle between (deg)": round(float(np.median(ang)), 1)}


def wind_work():
    uo, vo, go, to, _ = U0
    uw, vw, gw, tw, _ = field("graphcast-small-era5-2022-01-01", "wind10m", "reference")
    both = [(int(np.where(to == t)[0][0]), j) for j, t in enumerate(tw) if t in to]
    la, lo = np.meshgrid(go.lats, go.lons, indexing="ij")
    area = (np.radians(go.dlat) * R) * (np.radians(go.dlon) * R) * np.cos(np.radians(la))

    def stress(x, y, law):
        s = np.hypot(x, y)
        cd = {"LP81": np.where(s <= 11, 1.2, 0.49 + 0.065 * s) * 1e-3,
              "constant 1.3e-3": 1.3e-3 + 0 * s,
              "Trenberth 1990-like": (0.62 + 1.56 / np.maximum(s, 3)) * 1e-3 * (s < 10) + (0.49 + 0.065 * s) * 1e-3 * (s >= 10)}[law]
        return 1.225 * cd * s * x, 1.225 * cd * s * y

    tot = {}
    U, V, W = [], [], []
    for i, j in both:
        wu, wv = bilinear(uw[j], gw, la, lo), bilinear(vw[j], gw, la, lo)
        W.append((wu.astype("f4"), wv.astype("f4"))); U.append(uo[i]); V.append(vo[i])
    U, V = np.stack(U), np.stack(V)
    um, vm = U.mean(0), V.mean(0)
    for law in ("LP81", "constant 1.3e-3", "Trenberth 1990-like"):
        P = np.zeros(la.shape); A = np.zeros(la.shape); dm = np.zeros(la.shape); pos = 0; n = 0
        for k, (wu, wv) in enumerate(W):
            a, b = stress(wu - U[k], wv - V[k], law); c, d = stress(wu, wv, law)
            p = a * U[k] + b * V[k]; q = c * U[k] + d * V[k]
            P += p / len(W); A += q / len(W)
            x = p - q
            pos += int((x > 1e-12).sum()); n += int(np.isfinite(x).sum())
            dm += ((a - c) * um + (b - d) * vm) / len(W)       # the part done on the 10-day mean current
        ok = np.isfinite(P)
        gw_ = lambda z, s=ok: float(np.nansum((z * area)[s & ok]) / 1e9)
        dP = P - A
        r = {"relative TW": round(gw_(P) / 1e3, 2), "absolute TW": round(gw_(A) / 1e3, 2), "difference GW": round(gw_(dP), 1),
             "percent": round(100 * gw_(dP) / gw_(A), 1), "share of time-and-place samples with difference > 0": pos / n,
             "share of difference on the 10-day mean current %": round(100 * gw_(dm) / gw_(dP), 1),
             "share of difference poleward of 60 deg %": round(100 * gw_(dP, np.abs(la) >= 60) / gw_(dP), 1),
             "relative TW poleward of 60 deg": round(gw_(P, np.abs(la) >= 60) / 1e3, 2),
             "share within 10 deg of the equator %": round(100 * gw_(dP, np.abs(la) < 10) / gw_(dP), 1)}
        if law == "LP81":
            # How much of the difference sits on fast, narrow currents?
            sp = np.hypot(um, vm)
            r["share where 10-day mean speed > 0.5 m/s %"] = round(100 * gw_(dP, sp > 0.5) / gw_(dP), 1)
        tot[law] = r
    out["wind work"] = tot


def ftle(D: Path):
    S = D / "skeleton"
    F, m = load(S, "skeleton.json", "ftle_fwd_global")
    B, _ = load(S, "skeleton.json", "ftle_bwd_global")
    g = RegularGrid.from_dict(m["grids"]["global"])
    u, v, go, t, iso = U0
    h = (t - t[0]) / np.timedelta64(1, "h")
    i0, i1 = iso.index("2022-01-03T12:00:00Z"), iso.index("2022-01-06T12:00:00Z")
    rng = np.random.default_rng(1)
    ii, jj = np.where(np.isfinite(F) & (np.abs(g.lats)[:, None] < 70))
    pick = rng.choice(len(ii), 400, replace=False)
    la, lo = g.lats[ii[pick]], g.lons[jj[pick]]

    def mine(backward: bool):
        """Four neighbours at the same spacing, our own tested RK4 at half the step; singular value of the map."""
        uu, vv = u[i0:i1 + 1], v[i0:i1 + 1]
        if backward:                  # run the clock backwards: reversed order, reversed flow
            uu, vv = -uu[::-1], -vv[::-1]
        ends = []
        for da, do in ((0, g.dlon), (0, -g.dlon), (g.dlat, 0), (-g.dlat, 0)):
            _, y, x = release(uu, vv, h[i0:i1 + 1] - h[i0], go, la + da, lo + do, 0.0, 72.0, out_every_h=72.0)
            ends.append(latlon_to_xyz(y[-1], x[-1]) * R)
        a = (ends[0] - ends[1]) / (2 * np.radians(g.dlon) * R * np.cos(np.radians(la)))[:, None]
        b = (ends[2] - ends[3]) / (2 * np.radians(g.dlat) * R)
        J = np.stack([a, b], -1)
        ok = np.isfinite(J).all((1, 2))
        s = np.full(len(la), np.nan); s[ok] = np.linalg.svd(J[ok], compute_uv=False)[:, 0]
        return np.log(s) / 3.0

    for name, field_, back in (("forward", F, False), ("backward", B, True)):
        a, b = field_[ii[pick], jj[pick]], mine(back)
        ok = np.isfinite(a + b)
        out[f"ftle {name}"] = {"n": int(ok.sum()), "r": round(float(np.corrcoef(a[ok], b[ok])[0, 1]), 5),
                               "median |diff| per day": round(float(np.median(np.abs(a - b)[ok])), 5), "max |diff|": round(float(np.max(np.abs(a - b)[ok])), 4)}
    # Does poured dye really end on the attracting threads? Release 250 drops of 30 km, read the
    # rank of backward FTLE where the dye lies after 72 h, against where it lay at the start.
    pc = np.full(B.shape, np.nan); ok = np.isfinite(B); pc[ok] = rankdata(B[ok]) / ok.sum()
    sel = rng.choice(len(ii), 250, replace=False); start, end, base, stretch, fw = [], [], [], [], []
    for a, b in zip(g.lats[ii[sel]], g.lons[jj[sel]]):
        r = 30 * np.sqrt(rng.random(60)); th = 2 * np.pi * rng.random(60)
        y0 = a + r * np.sin(th) / 111.2; x0 = b + r * np.cos(th) / 111.2 / np.cos(np.radians(a))
        _, y, x = release(u[i0:i1 + 1], v[i0:i1 + 1], h[i0:i1 + 1], go, y0, x0, h[i0], h[i1], dt_s=1800.0, out_every_h=72.0)
        e = bilinear(pc, g, y[-1], x[-1]); s = bilinear(pc, g, y0, x0)
        if np.isfinite(e).mean() > 0.9 and np.isfinite(s).mean() > 0.9:
            start.append(np.nanmean(s)); end.append(np.nanmean(e))
            Q = latlon_to_xyz(y[-1], x[-1]); Q = Q[np.isfinite(Q).all(1)] * R / 1000
            stretch.append(np.sqrt(np.linalg.eigvalsh(np.cov(Q.T))[-1]) / 15.0); fw.append(float(bilinear(F, g, a, b)))
    fw, stretch = np.array(fw), np.array(stretch); k = np.isfinite(fw)
    d = np.array(end) - np.array(start)
    out["dye on attracting ridges"] = {"drops": len(end), "mean rank of backward FTLE under dye: start, end": [round(float(np.mean(start)), 3), round(float(np.mean(end)), 3)],
        "share of drops whose rank rose": round(float(np.mean(d > 0)), 3), "mean rise, standard error": [round(float(d.mean()), 4), round(float(d.std(ddof=1) / np.sqrt(len(d))), 4)],
        "spearman(forward FTLE at release, dye stretch)": round(float(spearmanr(fw[k], stretch[k])[0]), 3)}


def drifters(D: Path):
    m = json.loads((D / "skeleton" / "skeleton.json").read_text())
    rows = [r for r in m["stats"]["drifter_ftle"]["drifters"] if r["ftle_15m"] is not None]
    J = json.loads((ROOT / "web/data/drifters.json").read_text()); by = {d["id"]: d for d in J["drifters"]}
    k = int(72 / J["step_hours"]); f, err, moved, pos, seen = [], [], [], [], []
    for r in rows:
        d = by[r["id"]]; a, b, c = d["observed"][0], d["observed"][k], d["evolving"][k]
        if b is None or c is None:
            continue
        f.append(r["ftle_15m"]); err.append(float(distance_km(*b, *c))); moved.append(float(distance_km(*a, *c))); pos.append(a); seen.append(float(distance_km(*a, *b)))
    f, err, moved, seen = map(np.array, (f, err, moved, seen)); pos = np.array(pos); n = len(f)
    rk = lambda x: rankdata(x) - (n + 1) / 2
    def partial(x, y, z):
        x, y, z = rk(x), rk(y), rk(z); x = x - z * (x @ z) / (z @ z); y = y - z * (y @ z) / (z @ z)
        return float(x @ y / np.sqrt((x @ x) * (y @ y)))
    rng = np.random.default_rng(2)
    boot = [spearmanr(f[i], err[i])[0] for i in (rng.integers(0, n, n) for _ in range(4000))]
    cell = np.unique((pos // 5).astype(int), axis=0, return_inverse=True)[1].ravel()      # 5-degree blocks: neighbours are not independent
    ids = np.unique(cell); bb = []
    for _ in range(4000):
        i = np.concatenate([np.where(cell == c)[0] for c in rng.choice(ids, len(ids))]); bb.append(spearmanr(f[i], err[i])[0])
    pb = []
    for _ in range(2000):
        i = rng.integers(0, n, n); nn = len(i); pb.append(_partial(f[i], err[i], moved[i]))
    out["drifters"] = {"n": n, "rho(FTLE, error)": round(float(spearmanr(f, err)[0]), 3),
        "95% bootstrap, drifters independent": np.round(np.percentile(boot, [2.5, 97.5]), 3).tolist(),
        "95% bootstrap, 5-degree blocks": np.round(np.percentile(bb, [2.5, 97.5]), 3).tolist(),
        "rho(model drift distance, error)": round(float(spearmanr(moved, err)[0]), 3),
        "rho(FTLE, model drift distance)": round(float(spearmanr(f, moved)[0]), 3),
        "partial rho(FTLE, error | model drift distance)": round(partial(f, err, moved), 3),
        "95% bootstrap of partial": np.round(np.percentile(pb, [2.5, 97.5]), 3).tolist()}


def _partial(x, y, z):
    n = len(x); x, y, z = (rankdata(q) - (n + 1) / 2 for q in (x, y, z))
    x = x - z * (x @ z) / (z @ z); y = y - z * (y @ z) / (z @ z)
    return float(x @ y / np.sqrt((x @ x) * (y @ y)))


if __name__ == "__main__":
    D = Path(sys.argv[1])
    U0 = field("hycom-gofs31-surface-2022-01-01-41steps", "current_surface", "external")
    geostrophy(D); drifters(D); wind_work(); ftle(D)
    print(json.dumps(out, indent=1))
