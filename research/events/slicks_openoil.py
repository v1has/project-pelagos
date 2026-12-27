"""A look beside test N, not in its plan: OpenOil on the same four slicks. Run in OpenDrift's environment (research/oil/README.md), after slicks.py.

Same current and wind. Stokes drift and waves from OpenDrift's own relation to the wind; 2 % wind drift, mixing on, as in Hole et al. (2019). Adds to docs/experiments/events-slicks.json.
"""
import json
import logging
from datetime import datetime, timedelta
from pathlib import Path

import netCDF4
import numpy as np
from opendrift.models.openoil import OpenOil
from opendrift.readers import reader_netCDF_CF_generic

ROOT = Path(__file__).resolve().parents[2]; EV = ROOT / "data" / "events"; OUT = ROOT / "docs" / "experiments" / "events-slicks.json"; logging.disable(logging.CRITICAL)


def write(name, z, names):
    f = EV / f"{name}.nc"
    with netCDF4.Dataset(f, "w") as d:
        d.Conventions = "CF-1.8"
        for k, v, u, s in (("time", (z["time"] - np.datetime64("2015-06-10T00", "s")) / np.timedelta64(1, "h"), "hours since 2015-06-10", "time"), ("lat", z["lat"], "degrees_north", "latitude"), ("lon", z["lon"], "degrees_east", "longitude")):
            d.createDimension(k, len(v)); x = d.createVariable(k, "f8", (k,)); x[:] = v; x.units = u; x.standard_name = s
        for k, s in names.items():
            x = d.createVariable(k, "f4", ("time", "lat", "lon"), fill_value=1e20); x[:] = np.nan_to_num(z[k], nan=1e20); x.units = "m s-1"; x.standard_name = s
    return reader_netCDF_CF_generic.Reader(str(f))


sea = write("sea_2015", np.load(EV / "hycom_2015.npz"), {"u": "x_sea_water_velocity", "v": "y_sea_water_velocity"}); air = write("air_2015", np.load(EV / "era5_2015.npz"), {"u": "x_wind", "v": "y_wind"})
d = json.loads(OUT.read_text())
for mix in (True, False):
    for oil, x in d["slicks"].items():
        np.random.seed(5); o = OpenOil(loglevel=50, weathering_model="noaa"); o.add_reader([sea, air])
        for k, v in (("general:use_auto_landmask", False), ("environment:fallback:land_binary_mask", 0), ("environment:fallback:x_sea_water_velocity", 0), ("environment:fallback:y_sea_water_velocity", 0), ("drift:use_tabularised_stokes_drift", True), ("drift:vertical_mixing", mix)):
            o.set_config(k, v)
        t0 = datetime(2015, 6, 10) + timedelta(hours=x["start, h"]); la, lo = x["start"]
        o.seed_elements(lon=lo, lat=la, z=0, radius=250, number=2000, time=t0, wind_drift_factor=0.02, oil_type="TROLL, STATOIL")
        o.run(time_step=600, time_step_output=600, end_time=t0 + timedelta(hours=x["hours"])); r = o.result; z = r.z.values[:, -1]; up = z > -0.01; a, b = r.lat.values[:, -1], r.lon.values[:, -1]; off = lambda k: round(float(111.195 * np.hypot(np.nanmean(a[k]) - x["end"][0], (np.nanmean(b[k]) - x["end"][1]) * np.cos(np.radians(la)))), 2)
        x["OpenOil, km off" if mix else "OpenOil without mixing, km off"] = off(np.isfinite(a)); print(oil, mix, off(np.isfinite(a)), "at the surface only", off(up) if up.any() else None, "share at the surface", round(float(up.mean()), 2), "wave", float(np.nanmean(r.sea_surface_wave_significant_height.values)) if "sea_surface_wave_significant_height" in r else "")
OUT.write_text(json.dumps(d, indent=1))
