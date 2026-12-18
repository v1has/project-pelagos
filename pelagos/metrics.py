"""Forecast verification metrics.

Global means are area-weighted by cos(latitude), as in WeatherBench 2 and the
GraphCast paper, so polar rows of a lat-lon grid do not dominate. Missing
values (NaN) are excluded from both numerator and weights.

Arrays are shaped (T, nlat, nlon) with T the lead-time axis, or (nlat, nlon).
"""

from __future__ import annotations

import numpy as np


def lat_weights(lats_deg: np.ndarray) -> np.ndarray:
    """cos(lat) weights normalised to mean 1 over the latitude axis."""
    w = np.cos(np.radians(np.asarray(lats_deg, dtype=np.float64)))
    w = np.clip(w, 0.0, None)
    return w / w.mean()


def _weighted_mean(x: np.ndarray, lats_deg: np.ndarray) -> np.ndarray:
    """Area-weighted mean over the last two axes (lat, lon), ignoring NaN."""
    w = lat_weights(lats_deg)[:, None] * np.ones(x.shape[-1])
    w = np.broadcast_to(w, x.shape)
    valid = np.isfinite(x)
    num = np.where(valid, x * w, 0.0).sum(axis=(-2, -1))
    den = np.where(valid, w, 0.0).sum(axis=(-2, -1))
    with np.errstate(invalid="ignore", divide="ignore"):
        return num / den


def rmse(pred, ref, lats_deg) -> np.ndarray:
    """Area-weighted RMSE per leading index (per lead time for (T, lat, lon))."""
    err2 = (np.asarray(pred, dtype=np.float64) - np.asarray(ref, dtype=np.float64)) ** 2
    return np.sqrt(_weighted_mean(err2, lats_deg))


def mae(pred, ref, lats_deg) -> np.ndarray:
    err = np.abs(np.asarray(pred, dtype=np.float64) - np.asarray(ref, dtype=np.float64))
    return _weighted_mean(err, lats_deg)


def bias(pred, ref, lats_deg) -> np.ndarray:
    return _weighted_mean(np.asarray(pred, np.float64) - np.asarray(ref, np.float64), lats_deg)


def speed(u, v) -> np.ndarray:
    return np.hypot(u, v)


def vector_rmse(pu, pv, ru, rv, lats_deg) -> np.ndarray:
    """RMSE of the vector error |(pu-ru, pv-rv)|."""
    e2 = (np.asarray(pu, np.float64) - ru) ** 2 + (np.asarray(pv, np.float64) - rv) ** 2
    return np.sqrt(_weighted_mean(e2, lats_deg))


def spatial_rmse(pred, ref, axis: int = 0) -> np.ndarray:
    """Per-grid-point RMSE over an axis (default: lead time)."""
    e2 = (np.asarray(pred, np.float64) - np.asarray(ref, np.float64)) ** 2
    return np.sqrt(np.nanmean(e2, axis=axis))


def wind_report(pu, pv, ru, rv, lats_deg, lead_hours) -> dict:
    """The standard wind verification bundle stored in every artifact manifest."""
    ps, rs = speed(pu, pv), speed(ru, rv)
    return {
        "weighting": "cos(latitude) area weighting, NaN excluded",
        "lead_hours": [float(h) for h in lead_hours],
        "u_rmse": rmse(pu, ru, lats_deg).tolist(),
        "v_rmse": rmse(pv, rv, lats_deg).tolist(),
        "vector_rmse": vector_rmse(pu, pv, ru, rv, lats_deg).tolist(),
        "speed_mae": mae(ps, rs, lats_deg).tolist(),
        "speed_bias": bias(ps, rs, lats_deg).tolist(),
    }
