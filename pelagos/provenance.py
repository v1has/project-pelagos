"""Data provenance categories.

Every field Pelagos shows carries exactly one of these kinds, so the interface
can never present a reanalysis as an observation or a historical forecast as a
live one.
"""

from __future__ import annotations

import enum


class DataKind(str, enum.Enum):
    # Direct or near-direct measurements (e.g. drifters, HF radar, satellite-derived
    # surface currents such as OSCAR).
    OBSERVED = "observed"
    # Model-assimilated best estimate of the past state (ERA5, GLORYS12, HYCOM analysis).
    REANALYSIS = "reanalysis"
    # A forecast produced by an external operational system (e.g. CMEMS, RTOFS).
    EXTERNAL_FORECAST = "external_forecast"
    # A forecast produced by a model run by Pelagos itself (e.g. our GraphCast run).
    LOCAL_PREDICTION = "local_prediction"


class RunMode(str, enum.Enum):
    # Completed forecast of a past date; may be compared with reference data.
    HISTORICAL = "historical"
    # Forecast initialised from recent conditions. Only set when the initial
    # conditions really are recent; never relabel a historical run.
    LIVE = "live"
