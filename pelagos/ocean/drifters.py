"""NOAA Global Drifter Program positions (drifter_6hour_qc, AOML ERDDAP).

The data: satellite-tracked buoys, quality controlled and interpolated to 00/06/12/18 UTC
by kriging, with a position error estimate. A drogued drifter carries a sea anchor centred
at 15 m and follows the water there; once the drogue is lost it feels wind and waves at
the surface and is not comparable with a current at 15 m.

Licence CC BY 4.0. Cite: Lumpkin, R., Centurioni, L. (2019). Global Drifter Program
quality-controlled 6-hour interpolated data from ocean surface drifting buoys. NOAA
National Centers for Environmental Information. https://doi.org/10.25921/7ntx-z961
"""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

import numpy as np

from ..providers.http import fetch

ERDDAP = "https://erddap.aoml.noaa.gov/gdp/erddap/tabledap/drifter_6hour_qc.csv"
SOURCE = "NOAA AOML Global Drifter Program, 6-hourly QC (drifter_6hour_qc)"
ATTRIBUTION = ("Lumpkin, R., Centurioni, L. (2019). Global Drifter Program quality-controlled 6-hour interpolated data "
               "from ocean surface drifting buoys. NOAA NCEI. https://doi.org/10.25921/7ntx-z961 (CC BY 4.0)")
DROGUE_DEPTH_M = 15
MAX_BYTES = 64 * 1024 * 1024


def query_urls(start, end) -> dict[str, str]:
    """Positions and drogue metadata for a window; built from validated times only."""
    a, b = (str(np.datetime64(t, "s")) + "Z" for t in (start, end))
    w = f"time%3E={a}&time%3C={b}"
    return {"tracks": f"{ERDDAP}?ID,time,latitude,longitude,ve,vn,err_lat,err_lon,drogue_lost_date,typebuoy&{w}",
            "drogues": f"{ERDDAP}?ID,DrogueType,DrogueLength,DrogueCenterDepth&{w}&distinct()"}


def download(start, end, folder: Path) -> dict[str, Path]:
    """Fetch the window once (a 10-day window took about two minutes and 1 MB compressed)."""
    folder.mkdir(parents=True, exist_ok=True)
    out = {}
    for name, url in query_urls(start, end).items():
        out[name] = p = folder / f"{name}_{str(start)[:10]}_{str(end)[:10]}.csv"
        if not p.exists():
            p.write_bytes(fetch(url, max_bytes=MAX_BYTES, timeout=1500))
    return out


@dataclass
class Drifters:
    ids: np.ndarray       # (n,) WMO-independent AOML ids, as strings
    times: np.ndarray     # (t,) datetime64[s]
    lat: np.ndarray       # (t, n)
    lon: np.ndarray       # (t, n), [-180, 180)
    err_deg: np.ndarray   # (t, n) larger of the two position errors
    rejected: dict        # reason -> count, in the order the rules are applied


def load_drogued(tracks: Path, drogues: Path, times, max_err_deg: float = 0.05) -> Drifters:
    """Drifters usable against a 15 m current over all of `times`.

    Rules, in order: a position at every time; drogue metadata says 15 m; the drogue was
    still attached at the end of the window; every position error is at most max_err_deg.
    """
    import pandas as pd

    times = np.asarray(times, "datetime64[s]")
    d = pd.read_csv(tracks, skiprows=[1], dtype={"ID": str})
    g = pd.read_csv(drogues, skiprows=[1], dtype={"ID": str}).drop_duplicates("ID").set_index("ID")
    d["time"] = pd.to_datetime(d["time"], utc=True).dt.tz_localize(None)
    d = d[d["time"].isin(times)]
    if d.duplicated(["ID", "time"]).any():
        raise ValueError("duplicate drifter positions")
    la, lo = (d.pivot(index="time", columns="ID", values=c).reindex(times) for c in ("latitude", "longitude"))
    er = d.assign(e=d[["err_lat", "err_lon"]].max(axis=1)).pivot(index="time", columns="ID", values="e").reindex(times)
    # "NaN = drogue still attached; 1970 = status uncertain from the start" (dataset metadata).
    lost = pd.to_datetime(d.groupby("ID")["drogue_lost_date"].first(), errors="coerce", utc=True).dt.tz_localize(None)
    raw = d.groupby("ID")["drogue_lost_date"].first()
    attached = (lost > pd.Timestamp(times[-1])) | raw.isna()
    keep, rejected = la.columns, {}
    for reason, ok in (("incomplete", la.notna().all() & lo.notna().all()),
                       ("drogue depth not 15 m", g["DrogueCenterDepth"].reindex(la.columns) == f"{DROGUE_DEPTH_M} m"),
                       ("drogue lost or uncertain", attached.reindex(la.columns).astype(bool)),
                       (f"position error above {max_err_deg} deg", er.max() <= max_err_deg)):
        k = keep[ok.reindex(keep).to_numpy(bool)]
        rejected[reason] = len(keep) - len(k)
        keep = k
    return Drifters(keep.to_numpy(str), times, la[keep].to_numpy(), (lo[keep].to_numpy() + 180.0) % 360.0 - 180.0,
                    er[keep].to_numpy(), rejected)
