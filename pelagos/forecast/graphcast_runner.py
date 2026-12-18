"""GraphCast inference: config -> rollout -> verified wind artifact.

Follows the official demonstration notebook (graphcast_demo.ipynb at the
pinned commit) step by step; nothing about the model is changed. The only
additions are timing/memory instrumentation and export of 10 m wind.
"""

from __future__ import annotations

import dataclasses
import functools
import json
import platform
import re
import time
import tomllib
from pathlib import Path

import numpy as np
import psutil
import xarray

from .. import metrics
from ..artifact import ArtifactWriter, FieldSpec, Manifest, iso
from ..geo import RegularGrid
from ..provenance import DataKind, RunMode
from . import assets

U10 = "10m_u_component_of_wind"
V10 = "10m_v_component_of_wind"
_EXAMPLE_STEPS = (1, 4, 12, 20, 40)


def load_config(path: Path) -> dict:
    cfg = tomllib.loads(Path(path).read_text(encoding="utf-8"))
    steps = int(cfg["rollout"]["steps"])
    if not 1 <= steps <= 40:
        raise ValueError("rollout.steps must be between 1 and 40")
    if cfg["mode"] not in ("historical", "live"):
        raise ValueError("mode must be 'historical' or 'live'")
    return cfg


def dataset_for_steps(dataset_obj: str, steps: int) -> str:
    """Smallest official example file with at least `steps` targets."""
    n = next(s for s in _EXAMPLE_STEPS if s >= steps)
    return dataset_obj.replace("_steps-40.nc", f"_steps-{n:02d}.nc")


def _git_commit(repo_root: Path) -> str | None:
    """Commit of the Pelagos checkout that produced a run, with '+dirty' if modified.

    When run from a source archive (no .git, e.g. the Colab notebook), the commit the
    archive was downloaded for is taken from PELAGOS_SOURCE_COMMIT.
    """
    import os
    import subprocess
    if not (Path(repo_root) / ".git").exists():
        env = os.environ.get("PELAGOS_SOURCE_COMMIT", "").strip()
        return f"{env}+archive" if re.fullmatch(r"[0-9a-f]{40}|[0-9a-f]{64}", env) else None
    try:
        sha = subprocess.run(["git", "rev-parse", "HEAD"], cwd=repo_root, capture_output=True,
                             text=True, timeout=10, check=True).stdout.strip()
        dirty = subprocess.run(["git", "status", "--porcelain", "--untracked-files=no"],
                               cwd=repo_root, capture_output=True, text=True, timeout=10).stdout
        return sha + ("+dirty" if dirty.strip() else "")
    except (OSError, subprocess.SubprocessError):
        return None


class _PeakMemory:
    """Peak resident memory of this process (Windows: peak working set)."""

    def __init__(self):
        self.proc = psutil.Process()

    def peak_mb(self) -> float:
        info = self.proc.memory_info()
        peak = getattr(info, "peak_wset", None)
        if peak is None:
            try:
                import resource
                return resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024.0
            except ImportError:
                peak = info.rss
        return peak / 1e6


def run(config_path: Path, steps: int | None = None, repo_root: Path | None = None) -> Path:
    import haiku as hk
    import jax
    from graphcast import (autoregressive, casting, checkpoint, data_utils,
                           graphcast, normalization, rollout)

    repo_root = Path(repo_root or Path.cwd())
    cfg = load_config(config_path)
    n_steps = int(steps or cfg["rollout"]["steps"])
    cache = repo_root / cfg["data"]["cache_dir"]
    mem = _PeakMemory()
    timings: dict[str, float] = {}

    t0 = time.perf_counter()
    params_path = assets.fetch(cfg["model"]["params"], cache / "params")
    stats_paths = [assets.fetch(s, cache / "stats") for s in cfg["data"]["stats"]]
    data_obj = dataset_for_steps(cfg["data"]["dataset"], n_steps)
    data_path = assets.fetch(data_obj, cache / "dataset")
    timings["fetch_s"] = time.perf_counter() - t0

    t0 = time.perf_counter()
    with open(params_path, "rb") as f:
        ckpt = checkpoint.load(f, graphcast.CheckPoint)
    params, state = ckpt.params, {}
    model_config, task_config = ckpt.model_config, ckpt.task_config
    # decode_timedelta=True: the example files store `time` as integer hours. Newer
    # xarray releases stopped decoding that to timedelta by default, which breaks
    # graphcast.data_utils; be explicit so every xarray version behaves the same.
    example_batch = xarray.load_dataset(data_path, decode_timedelta=True).compute()
    diffs_stddev_by_level, mean_by_level, stddev_by_level = (
        xarray.load_dataset(p).compute() for p in stats_paths)
    timings["load_s"] = time.perf_counter() - t0

    if model_config.resolution not in (0, 360.0 / example_batch.sizes["lon"]):
        raise ValueError("model resolution does not match the dataset")

    inputs, targets, forcings = data_utils.extract_inputs_targets_forcings(
        example_batch, target_lead_times=slice("6h", f"{n_steps * 6}h"),
        **dataclasses.asdict(task_config))

    def construct_wrapped_graphcast(model_config, task_config):
        predictor = graphcast.GraphCast(model_config, task_config)
        predictor = casting.Bfloat16Cast(predictor)
        predictor = normalization.InputsAndResiduals(
            predictor, diffs_stddev_by_level=diffs_stddev_by_level,
            mean_by_level=mean_by_level, stddev_by_level=stddev_by_level)
        return autoregressive.Predictor(predictor, gradient_checkpointing=True)

    @hk.transform_with_state
    def run_forward(model_config, task_config, inputs, targets_template, forcings):
        predictor = construct_wrapped_graphcast(model_config, task_config)
        return predictor(inputs, targets_template=targets_template, forcings=forcings)

    jitted = jax.jit(functools.partial(run_forward.apply, model_config=model_config,
                                       task_config=task_config))

    def run_forward_jitted(**kw):
        return jitted(params=params, state=state, **kw)[0]

    # Roll out one 6 h step per chunk, keeping only 10 m wind in memory.
    t0 = time.perf_counter()
    step_times, us, vs = [], [], []
    last = t0
    for chunk in rollout.chunked_prediction_generator(
            run_forward_jitted, rng=jax.random.PRNGKey(0), inputs=inputs,
            targets_template=targets * np.nan, forcings=forcings):
        us.append(np.asarray(chunk[U10].isel(batch=0).values, dtype=np.float32))
        vs.append(np.asarray(chunk[V10].isel(batch=0).values, dtype=np.float32))
        now = time.perf_counter()
        step_times.append(now - last)
        last = now
        print(f"  step {len(step_times):2d}/{n_steps}  {step_times[-1]:6.2f} s")
    timings["rollout_s"] = time.perf_counter() - t0
    pu = np.concatenate(us, axis=0)  # (T, lat, lon)
    pv = np.concatenate(vs, axis=0)

    ru = targets[U10].isel(batch=0).values.astype(np.float32)
    rv = targets[V10].isel(batch=0).values.astype(np.float32)
    lats = targets["lat"].values
    lons = targets["lon"].values
    grid = RegularGrid.from_coords(lats, lons)

    # Absolute valid times: the example file stores them as `datetime`.
    valid = example_batch["datetime"].isel(batch=0).values
    init_time = valid[1]  # second input state = initialisation (t = 0)
    valid_times = valid[2:2 + n_steps]
    lead_h = (valid_times - init_time) / np.timedelta64(1, "h")
    if not np.allclose(lead_h, 6.0 * np.arange(1, n_steps + 1)):
        raise ValueError(f"unexpected lead times {lead_h}")

    report = metrics.wind_report(pu, pv, ru, rv, lats, lead_h)
    # Domain-wide summary of where the error lives (per-cell RMSE over all leads).
    err_map = metrics.spatial_rmse(np.hypot(pu, pv), np.hypot(ru, rv))
    report["speed_rmse_map_percentiles"] = {
        str(p): float(np.percentile(err_map, p)) for p in (50, 90, 99)}
    # Persistence baseline: the initial (t = 0) ERA5 wind held fixed for every lead.
    iu0 = inputs[U10].isel(batch=0, time=-1).values.astype(np.float32)
    iv0 = inputs[V10].isel(batch=0, time=-1).values.astype(np.float32)
    pers = metrics.wind_report(np.broadcast_to(iu0, ru.shape), np.broadcast_to(iv0, rv.shape),
                               ru, rv, lats, lead_h)
    report["persistence"] = {k: pers[k] for k in ("u_rmse", "v_rmse", "vector_rmse", "speed_mae")}

    import graphcast as gc_pkg
    dev = jax.devices()[0]
    try:
        dev_peak = (dev.memory_stats() or {}).get("peak_bytes_in_use")
    except Exception:  # not all backends implement memory_stats
        dev_peak = None
    run_info = {
        "pelagos_commit": _git_commit(repo_root),
        "timings_s": timings,
        "first_step_s_including_jit": step_times[0],
        "median_step_s_after_jit": float(np.median(step_times[1:])) if n_steps > 1 else None,
        "step_times_s": [round(t, 3) for t in step_times],
        "peak_memory_mb": mem.peak_mb(),
        "device_peak_memory_mb": dev_peak / 1e6 if dev_peak else None,
        "device": str(dev),
        "backend": jax.default_backend(),
        "cpu": platform.processor(),
        "platform": platform.platform(),
        "versions": {"jax": jax.__version__, "xarray": xarray.__version__,
                     "numpy": np.__version__,
                     "graphcast": getattr(gc_pkg, "__version__", "pinned commit")},
    }

    export = cfg["export"]
    artifact_id = cfg["artifact_id"] if n_steps == 40 else f"{cfg['artifact_id']}-{n_steps}steps"
    writer = ArtifactWriter(repo_root / export["out_dir"], artifact_id)
    writer.add_vector_field(FieldSpec(
        "wind10m", "prediction", DataKind.LOCAL_PREDICTION, "m s-1", export["scale"],
        source=f"{cfg['model']['name']} rollout run by Pelagos",
        description="10 m wind, GraphCast_small autoregressive 6 h steps"), pu, pv)
    writer.add_vector_field(FieldSpec(
        "wind10m", "reference", DataKind.REANALYSIS, "m s-1", export["scale"],
        source="ERA5 (via dm_graphcast example dataset)",
        description="ERA5 10 m wind at the same valid times"), ru, rv)
    manifest = Manifest(
        artifact_id=artifact_id, title=cfg["title"], mode=RunMode(cfg["mode"]),
        model={"name": cfg["model"]["name"], "weights": cfg["model"]["params"],
               "code": cfg["model"]["code"], "description": ckpt.description,
               "license": ckpt.license, "resolution_deg": 1.0, "step_hours": 6},
        init_time=iso(init_time), valid_times=[iso(t) for t in valid_times], grid=grid,
        metrics={"wind10m": report}, run=run_info,
        attribution=[
            "GraphCast: Lam et al. (2023), Science, doi:10.1126/science.adi2336. "
            "Weights and example data (c) Google DeepMind, see model.license.",
            "ERA5: Hersbach et al. (2020), Copernicus Climate Change Service (C3S). "
            "Contains modified Copernicus Climate Change Service information 2022.",
        ],
        notes=["Historical reproduction of the official example; not a live forecast.",
               "Research visualization, not an official forecast or warning."])
    path = writer.finish(manifest)
    (path.parent / "run.json").write_text(json.dumps(run_info, indent=2), encoding="utf-8")
    return path
