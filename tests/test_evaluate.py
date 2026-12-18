"""scripts/evaluate_graphcast.py on a small synthetic artifact (test data only)."""

import importlib.util
from pathlib import Path

import numpy as np

from pelagos import metrics
from pelagos.artifact import ArtifactWriter, FieldSpec, Manifest
from pelagos.geo import RegularGrid
from pelagos.provenance import DataKind, RunMode

ROOT = Path(__file__).resolve().parents[1]
_spec = importlib.util.spec_from_file_location("evaluate_graphcast", ROOT / "scripts" / "evaluate_graphcast.py")
ev = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(ev)


def test_evaluate_recomputes_runner_metrics_and_writes_maps(tmp_path):
    g = RegularGrid(-90.0, 10.0, 19, 0.0, 10.0, 36)
    rng = np.random.default_rng(0)
    T = 4
    ru, rv = rng.normal(scale=6, size=(2, T, g.nlat, g.nlon))
    pu, pv = ru + rng.normal(scale=1, size=ru.shape), rv + rng.normal(scale=1, size=rv.shape)
    times = [f"2022-01-0{1 + (6 + 24 * (i + 1)) // 24}T{(6 + 24 * (i + 1)) % 24:02d}:00:00Z" for i in range(T)]
    leads = [24.0 * (i + 1) for i in range(T)]
    w = ArtifactWriter(tmp_path, "eval-test")
    w.add_vector_field(FieldSpec("wind10m", "prediction", DataKind.LOCAL_PREDICTION, "m s-1", 0.01, source="t"), pu, pv)
    w.add_vector_field(FieldSpec("wind10m", "reference", DataKind.REANALYSIS, "m s-1", 0.01, source="t"), ru, rv)
    rep = metrics.wind_report(pu, pv, ru, rv, g.lats, leads)
    rep["persistence"] = {"vector_rmse": [10.0] * T}
    w.finish(Manifest("eval-test", "t", RunMode.HISTORICAL, {"name": "x"}, "2022-01-01T06:00:00Z", times, g,
                      metrics={"wind10m": rep}))
    out = ev.evaluate(tmp_path / "eval-test")
    assert out["lead_hours"] == leads
    assert max(out["max_abs_diff_vs_runner"].values()) < 0.01  # int16 quantisation only
    assert np.allclose(out["vector_rmse_skill_vs_persistence"], 1 - np.array(rep["vector_rmse"]) / 10.0, atol=1e-3)
    assert set(out["regional_vector_rmse"]) == set(ev.REGIONS)
    png = tmp_path / "eval-test" / out["spatial"]["day1-3"]["png"]
    assert png.read_bytes()[:8] == b"\x89PNG\r\n\x1a\n"
    assert out["spatial"]["day1-3"]["n_steps"] == 3
