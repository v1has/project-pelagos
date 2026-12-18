# Milestone 1 — technical feasibility log

## 2026-12-18

### Environment (this machine)

| | |
|---|---|
| CPU | Intel Core i5-1334U (10 cores / 12 threads) |
| RAM | 15.7 GB |
| GPU | Intel Iris Xe (no CUDA; JAX runs on CPU) |
| Disk | ~11 GB free on D:, ~4 GB on C: (keep data and caches on D:) |
| Python | 3.12.10 venv; JAX 0.12.1 CPU, xarray 2026.2.0 (pinned; see results) |
| Node.js | not installed (frontend plan needs no build step; see architecture.md) |

### Findings

* `google-deepmind/graphcast` now redirects to `google-deepmind/weathernext`. The
  original `graphcast` package is at tag `v0.2` (commit `08cf736`); later tags move it
  to `weathernext.*`. We pin `v0.2`.
* Its `setup.py` requires `colabtools` (Colab only). Installing with `--no-deps` plus
  the real inference dependencies works on Windows: `import graphcast` and
  `rollout.chunked_prediction_generator` are available.
* Public bucket `dm_graphcast` is readable anonymously. GraphCast_small params: 144 MB.
  1° ERA5 example for 2022-01-01: 66 MB (1 step) … 920 MB (40 steps).
* Ocean: HYCOM GOFS 3.1 surface currents for Jan 2022 are reachable without an account
  (see ocean-options.md). Published AI ocean models (WenHai, XiHe, LangYa) declare no
  licence.

### Blockers

* **Network.** Downloads from Google Cloud Storage fell from ~640 KB/s to ~18 KB/s during
  the session. The 66 MB 1-step input did eventually arrive; at that rate the 920 MB
  40-step file would take hours. Plan: run the full
  10-day reproduction in Colab (`notebooks/graphcast_small_reproduction.ipynb`), where the
  data is read inside Google's network, and download only the ~10 MB artifact.

### Results

#### First attempt: failed (recorded for honesty)

The first runs did not complete. The slow download finished, then the runner exposed two
incompatibilities between the pinned GraphCast code and current xarray:

1. xarray ≥ 2025 no longer decodes integer `time` with `units: hours` as timedelta, so
   `data_utils.extract_inputs_targets_forcings` failed. Fix: `load_dataset(...,
   decode_timedelta=True)`.
2. xarray 2026.12 rejects `xarray.Dataset(dataset)`, used in `rollout.py`. Fix: pin
   `xarray==2026.2.0`, the same cap upstream weathernext uses.

It also showed that the example's input states are 2022-01-01 **00 and 06 UTC**, so the
forecast is initialised at **06 UTC** (the config title was corrected).

#### 1-step CPU smoke test: completed

`python scripts/run_graphcast.py configs/graphcast_small_era5_2022-01-01.toml --steps 1`,
xarray 2026.2.0, JAX 0.12.1 CPU, on the machine above. Single run, so the timing is
one sample, not a benchmark.

| | |
|---|---|
| Init → valid | 2022-01-01 06 UTC → 12 UTC (+6 h) |
| Rollout wall time (1 step, includes JIT compilation) | 20.2 s |
| Peak process memory | 3.08 GB |
| 10 m u RMSE / v RMSE (cos-lat weighted) | 0.639 / 0.656 m/s |
| 10 m wind-speed MAE | 0.431 m/s |
| Persistence u / v RMSE (06 → 12 UTC ERA5) | 2.265 / 2.455 m/s |
| Pattern correlation with ERA5, u / v | 0.993 / 0.990 |
| Max wind speed, prediction / ERA5 | 28.70 / 28.71 m/s |
| Artifact size (2 fields, 1 step) | 0.40 MB |

Checks: the stored reference equals the ERA5 target in the file to within the 0.005 m/s
quantisation; no NaN in the prediction; the checkpoint's embedded licence is CC BY-NC-SA 4.0.

Not yet measured: steady-state time per step after compilation, 40-step error growth,
spatial error at longer leads.

Decision (owner, 2026-12-18): stop pursuing the full 920 MB ERA5 download locally; run
the 1-step GPU smoke test and then the 40-step reproduction in Colab from a pinned
commit, and bring back only the validated artifact.
