"""Write the inputs that all models share, as CF NetCDF, and the places where the oil is let go.

    python research/oil/forcing.py            # data/oil/nc/*.nc and data/oil/starts.npz, from what fetch.py brought

One file per field, so that every model reads the very same numbers. Currents are carried 12 km into the model's land (as Adrift does), then set to zero.
"""

from __future__ import annotations

import sys
from pathlib import Path

import netCDF4
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT), str(ROOT / "scripts")]

from pelagos.drift import fill  # noqa: E402

DATA = ROOT / "data"; NC = DATA / "oil" / "nc"
EPOCH = np.datetime64("2000-01-01", "s")
STANDARD = {"u": ("x_sea_water_velocity", "m s-1"), "v": ("y_sea_water_velocity", "m s-1"), "uw": ("x_wind", "m s-1"), "vw": ("y_wind", "m s-1"),
            "us": ("sea_surface_wave_stokes_drift_x_velocity", "m s-1"), "vs": ("sea_surface_wave_stokes_drift_y_velocity", "m s-1"),
            "hs": ("sea_surface_wave_significant_height", "m"), "tp": ("sea_surface_wave_period_at_variance_spectral_density_maximum", "s"),
            "tz": ("sea_surface_wave_mean_period_from_variance_spectral_density_second_frequency_moment", "s"),
            "sst": ("sea_water_temperature", "degree_Celsius"), "salt": ("sea_water_salinity", "1e-3"), "land": ("land_binary_mask", "1")}


def write(name, t, lat, lon, depth=None, **fields):
    NC.mkdir(parents=True, exist_ok=True); part = NC / (name + ".part")
    with netCDF4.Dataset(part, "w") as d:
        d.Conventions = "CF-1.7"
        for k, n in (("time", len(t)), ("lat", len(lat)), ("lon", len(lon))) + ((("depth", len(depth)),) if depth is not None else ()):
            d.createDimension(k, n)
        def var(k, dims, data, zip=False, **at):
            v = d.createVariable(k, "f8" if len(dims) == 1 else "f4", dims, zlib=zip, complevel=1); v.setncatts(at); v[:] = data
        var("time", ("time",), (np.asarray(t, "M8[s]") - EPOCH) / np.timedelta64(1, "s"), units="seconds since 2000-01-01 00:00:00", standard_name="time", calendar="standard")
        var("lat", ("lat",), lat, units="degrees_north", standard_name="latitude", axis="Y"); var("lon", ("lon",), lon, units="degrees_east", standard_name="longitude", axis="X")
        if depth is not None:
            var("depth", ("depth",), depth, units="m", positive="down", standard_name="depth", axis="Z")
        for k, a in fields.items():
            var(k, ("time",) + (("depth",) if a.ndim == 4 else ()) + ("lat", "lon"), a, standard_name=STANDARD[k][0], units=STANDARD[k][1])
    part.rename(NC / (name + ".nc")); print(name, {k: a.shape for k, a in fields.items()}, flush=True)


def steps(folder, keys):
    ax = np.load(folder / "axes.npz"); f = [folder / f"{str(x)[:13]}.npz" for x in ax["time"]]
    return ax, [np.stack([np.load(p)[k] for p in f]) for k in keys]


def metres(a):
    a = np.asarray(a); return np.where(a <= -30000, np.nan, a * 1e-3).astype(np.float32)


def filled(u, v, cells):
    """(time, lat, lon) in m/s, NaN on land -> carried on, then zero."""
    for k in range(len(u)):
        a, b = fill(u[k], v[k], cells); u[k], v[k] = np.nan_to_num(a), np.nan_to_num(b)
    return u, v


def to_grid(lat, lat2, a):
    """Rows of a Mercator grid to even rows; a point is unknown if one of its two rows is."""
    k = np.clip(np.searchsorted(lat, lat2, side="right") - 1, 0, len(lat) - 2); w = ((lat2 - lat[k]) / (lat[k + 1] - lat[k]))[:, None].astype(np.float32)
    return a[:, k] * (1 - w) + a[:, k + 1] * w


def coarse2010():
    from check_drift_oil import films
    cur, wind = films(); t = np.datetime64("2010-05-17", "s") + (cur.hours * 3600).round().astype("m8[s]"); g = cur.grid
    write("current_coarse_2010", t, g.lat0 + g.dlat * np.arange(g.nlat), g.lon0 + g.dlon * np.arange(g.nlon), u=np.nan_to_num(cur.u), v=np.nan_to_num(cur.v))
    g = wind.grid; t = np.datetime64("2010-05-17", "s") + (wind.hours * 3600).round().astype("m8[s]")
    write("wind_2010", t, g.lat0 + g.dlat * np.arange(g.nlat), (g.lon0 + g.dlon * np.arange(g.nlon) + 180) % 360 - 180, uw=wind.u, vw=wind.v)


def coarse2012():
    ax, (u, v) = steps(DATA / "oil" / "coarse2012", ("water_u", "water_v")); u, v = filled(metres(u[:, 0]), metres(v[:, 0]), 3)
    write("current_coarse_2012", ax["time"], ax["lat"], ax["lon"], u=u, v=v)


def fine(year):
    ax, (u, v) = steps(DATA / "oil" / f"fine{year}", "uv"); lat = np.arange(np.ceil(ax["lat"][0] / 0.02) * 0.02, ax["lat"][-1], 0.02)
    u, v = (to_grid(ax["lat"], lat, metres(a)) for a in (u, v)); u, v = filled(u, v, 6)
    write(f"current_fine_{year}", ax["time"], lat, ax["lon"], u=u, v=v)


def deep2010():
    ax, (u, v) = steps(DATA / "oil" / "deep2010", ("water_u", "water_v")); u, v = metres(u), metres(v)
    for z in range(u.shape[1]):
        u[:, z], v[:, z] = filled(u[:, z], v[:, z], 3)
    write("deep_2010", ax["time"], ax["lat"], ax["lon"], ax["depth"], u=u, v=v)
    ax, (t, s) = steps(DATA / "oil" / "ts2010", ("water_temp", "salinity")); t, s = (np.where(a <= -30000, np.nan, a * 1e-3 + 20).astype(np.float32)[:, 0] for a in (t, s))
    t, s = (np.stack([np.where(np.isfinite(b := fill(x, x, 3)[0]), b, m) for x in a]) for a, m in ((t, 28.0), (s, 34.0)))
    write("ts_2010", ax["time"], ax["lat"], ax["lon"], sst=t, salt=s)


def air(year):
    f = {k: np.load(DATA / "oil" / f"era5_{year}_{k}.npz") for k in ("us", "vs", "hs", "tp") + (("tz",) if year == 2010 else ("u", "v"))}; a = next(iter(f.values()))
    def full(k):                                                                          # waves end at ERA5's coast: carried on by three cells, then calm
        x = f[k]["x"].astype(np.float32); return np.stack([np.nan_to_num(fill(y, y, 3)[0]) for y in x]).astype(np.float32)
    write(f"waves_{year}", a["time"], a["lat"], a["lon"], **{k: full(k) for k in f if k not in "uv"})
    if year == 2012:
        write("wind_2012", a["time"], a["lat"], a["lon"], uw=f["u"]["x"], vw=f["v"]["x"])


def land():
    from pelagos.shore import STEP, read
    m = read().land; r, c = slice(int((90 + 22) / STEP), int((90 + 32) / STEP)), slice(int((180 - 98) / STEP), int((180 - 80) / STEP))
    lat, lon = -90 + STEP * (np.arange(3600)[r] + 0.5), -180 + STEP * (np.arange(7200)[c] + 0.5)
    np.savez_compressed(DATA / "oil" / "land.npz", land=m[r, c], lat=lat, lon=lon); print("land", m[r, c].shape)


def releases():
    import check_drift_oil as c
    days = c.outlines(); keep = [d for d in days if c.FIRST <= d <= c.LAST]; well = 3 * c.N // 10
    p = [c.places(days[d], c.N, 5) for d in keep]
    np.savez_compressed(DATA / "oil" / "starts.npz", day=np.array(keep), lat=np.stack([np.append(a, np.full(well, c.WELL[0])) for a, _ in p]), lon=np.stack([np.append(b, np.full(well, c.WELL[1])) for _, b in p]),
                        wait=np.append(np.zeros(c.N), 72.0 * (np.arange(well) + 0.5) / well)); print("starts", len(keep))


JOBS = {"coarse2010": coarse2010, "coarse2012": coarse2012, "fine2010": lambda: fine(2010), "fine2012": lambda: fine(2012), "deep2010": deep2010,
        "air2010": lambda: air(2010), "air2012": lambda: air(2012), "land": land, "starts": releases}
if __name__ == "__main__":
    for j in sys.argv[1:] or JOBS:
        JOBS[j]()
