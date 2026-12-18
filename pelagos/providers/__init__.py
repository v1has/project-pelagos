"""Data providers: what each source is, what it can supply, and whether it is implemented.

A provider is a description plus (when implemented) functions in its own module. The
registry is the single place that says which sources Pelagos may claim to use; the
"planned" entries are design notes, not integrations, and have no fetch code.
"""

from __future__ import annotations

from dataclasses import dataclass

from ..provenance import DataKind

VECTOR_FIELD, IMAGERY, EVENTS, TRAJECTORIES = "vector_field", "imagery", "events", "trajectories"


@dataclass(frozen=True)
class ProviderInfo:
    id: str
    title: str
    provides: str                 # VECTOR_FIELD, IMAGERY, EVENTS or TRAJECTORIES
    kind: DataKind                # label its data must carry
    url: str
    terms: str
    cadence: str
    auth: str = "none"            # credentials stay in the user's own environment
    status: str = "planned"       # "implemented" or "planned"
    module: str | None = None     # implementation, when there is one
    notes: str = ""

    def __post_init__(self):
        if self.status not in ("implemented", "planned") or (self.status == "implemented") != bool(self.module):
            raise ValueError(f"{self.id}: implemented providers name a module; planned ones do not")


REGISTRY = {p.id: p for p in (
    ProviderInfo("graphcast-small", "GraphCast Small (Google DeepMind), run locally", VECTOR_FIELD, DataKind.LOCAL_PREDICTION,
                 "https://github.com/google-deepmind/graphcast", "code Apache-2.0; weights per the GraphCast README",
                 "6-hourly steps, on demand", status="implemented", module="pelagos.forecast.graphcast_runner"),
    ProviderInfo("hycom-gofs31", "HYCOM GOFS 3.1 surface currents", VECTOR_FIELD, DataKind.ANALYSIS,
                 "https://www.hycom.org/dataserver/gofs-3pt1/analysis", "public; cite HYCOM/NRL",
                 "3-hourly archive, 2018-12 to 2024-09", status="implemented", module="pelagos.ocean.hycom"),
    ProviderInfo("noaa-gdp", "NOAA Global Drifter Program, interpolated drifters", TRAJECTORIES, DataKind.OBSERVED,
                 "https://www.aoml.noaa.gov/phod/gdp/", "CC BY 4.0; cite doi:10.25921/7ntx-z961",
                 "6-hourly quality-controlled, delayed by months", status="implemented", module="pelagos.ocean.drifters"),
    ProviderInfo("noaa-gfs", "NOAA GFS 10 m wind", VECTOR_FIELD, DataKind.EXTERNAL_FORECAST,
                 "https://registry.opendata.aws/noaa-gfs-bdp-pds/", "public domain (US Government)",
                 "4 cycles a day", notes="GRIB2: needs a decoder and byte-range reads from the .idx files."),
    ProviderInfo("noaa-rtofs", "NOAA RTOFS Global surface currents", VECTOR_FIELD, DataKind.EXTERNAL_FORECAST,
                 "https://polar.ncep.noaa.gov/global/", "public domain (US Government)",
                 "1 cycle a day", notes="Large netCDF on a tripolar grid: needs regridding and vector rotation."),
    ProviderInfo("nasa-gibs", "NASA GIBS satellite imagery", IMAGERY, DataKind.OBSERVED,
                 "https://nasa-gibs.github.io/gibs-api-docs/", "open; acknowledge NASA GIBS/ESDIS",
                 "daily, per-layer latency", notes="WMTS tiles. Show acquisition time and swath gaps per layer."),
    ProviderInfo("noaa-nhc", "NOAA NHC active storms", EVENTS, DataKind.EXTERNAL_FORECAST,
                 "https://www.nhc.noaa.gov/gis/", "public domain (US Government)",
                 "every 6 h while storms are active", notes="Never present as an official warning."),
    ProviderInfo("noaa-ibtracs", "NOAA IBTrACS best tracks", EVENTS, DataKind.REANALYSIS,
                 "https://www.ncei.noaa.gov/products/international-best-track-archive", "public; cite IBTrACS",
                 "historical, updated a few times a week"),
)}


def implemented() -> list[ProviderInfo]:
    return [p for p in REGISTRY.values() if p.status == "implemented"]
