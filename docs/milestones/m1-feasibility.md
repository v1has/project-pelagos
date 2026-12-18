# Milestone 1 — technical feasibility log

## 2026-12-18

### Environment (this machine)

| | |
|---|---|
| CPU | Intel Core i5-1334U (10 cores / 12 threads) |
| RAM | 15.7 GB |
| GPU | Intel Iris Xe (no CUDA; JAX runs on CPU) |
| Disk | ~11 GB free on D:, ~4 GB on C: (keep data and caches on D:) |
| Python | 3.12.10 venv; JAX 0.12.1 CPU, xarray 2026.12.0 |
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
  the session. The 1-step smoke test was still downloading its 66 MB input at the time
  of writing; at that rate the 920 MB 40-step file would take hours. Plan: run the full
  10-day reproduction in Colab (`notebooks/graphcast_small_reproduction.ipynb`), where the
  data is read inside Google's network, and download only the ~10 MB artifact.

### Results

Pending: 1-step CPU smoke test (latency, peak memory, first-step RMSE), then the 40-step
reproduction. No numbers are reported here until they are measured.
