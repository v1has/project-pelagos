"""What three days of finer currents would weigh for a visitor: a window of 8 by 8 degrees around the well, 6-hourly, 1 cm/s steps, gzip. Prints a table."""
import gzip
from pathlib import Path

import netCDF4
import numpy as np

NC = Path(__file__).resolve().parents[2] / "data" / "oil" / "nc"
for name, skip in (("current_coarse_2010", 6), ("current_coarse_2010", 2), ("current_coarse_2010", 1), ("current_fine_2010", 1)):
    with netCDF4.Dataset(NC / f"{name}.nc") as d:
        la, lo = d["lat"][:], d["lon"][:]; r, c = np.flatnonzero((la > 24) & (la < 30.7))[::skip], np.flatnonzero((lo > -92.4) & (lo < -84.4))[::skip]
        b = b"".join(np.diff(np.round(d[k][8:33:2][:, r][:, :, c] * 100).clip(-127, 127).astype(np.int16), axis=2, prepend=0).astype(np.int8).tobytes() for k in "uv")
        print(f"{name} every {skip}: {float(lo[1] - lo[0]) * skip:.2f} deg, {len(r)} x {len(c)}, 13 steps, {len(gzip.compress(b, 9)) / 1e6:.2f} MB")
