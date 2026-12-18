# Pelagos

An interactive atmosphere–ocean forecasting observatory: GraphCast wind forecasts,
ocean surface-current fields and GPU particle visualization on a 3D globe, built as a
research instrument with verified data, explicit provenance and reproducible runs.

**Status: Milestone 1 (technical feasibility).** Nothing here is an official forecast
or warning.

> **The 10-day GraphCast forecast has not been run yet.** Only a **single 6-hour step**
> has completed (locally, on CPU, 2026-12-18): it beat persistence and matched the ERA5
> reference pattern (numbers in `docs/milestones/m1-feasibility.md`). The full 40-step
> reproduction is planned in Colab (`notebooks/`) because the local network is too slow
> for the 920 MB input. No 10-day skill numbers exist yet, and none will be reported
> until they are measured.

## Status

| Component | State |
|---|---|
| Coordinate conversion, periodic bilinear + time interpolation, RK2 particle advection, timestamp alignment, area-weighted metrics (`pelagos/`) | **implemented and unit-tested** |
| Artifact format: writer, reader, validator, checksums, unsafe-name rejection (`pelagos/artifact.py`, `docs/data-format.md`) | **implemented and unit-tested** |
| Verified, resumable download of public GraphCast assets (`pelagos/forecast/assets.py`) | implemented; exercised on real files (params and stats downloaded and MD5-verified) |
| GraphCast_small runner: rollout, 10 m wind export, verification vs ERA5, latency/memory (`scripts/run_graphcast.py`) | implemented; **1-step run completed on CPU**; 40-step run pending (Colab) |
| Colab reproduction notebook (`notebooks/`) | implemented; not yet run |
| HYCOM surface-current pipeline: DAP2 reader, exact time matching, `analysis` provenance with per-step tau (`pelagos/ocean/`, `scripts/fetch_hycom.py`) | implemented; parser tested on real saved responses; full 41-step extract not yet run (slow link) |
| Interactive globe (`web/`): WebGL2 GPU particle advection for wind and currents, scalar overlays (speed, \|pred − ref\| error), timeline with interpolation, global RMSE-by-lead strip, point inspector with pred-vs-ref series, provenance line | **implemented**; JS numerics and the GPU advection shader tested against the Python reference (`web/tests`) |
| Backend API, admin upload, authorization, threat model | pending (M5) |
| Wind-conditioning ocean experiment | draft plan only (M6) |
| Cinematic export | pending (M7; low-res preview first) |

## Layout

```
pelagos/            Python package: geo, interp, advect, timeutil, metrics, artifact
  forecast/         GraphCast asset fetch (verified) + runner
  ocean/            ocean pipelines (M4)
configs/            reproducible run configurations
scripts/            command-line entry points (run, fetch, serve, basemap, fixtures)
web/                WebGL2 viewer (no build step) and browser tests
notebooks/          Colab notebook for admin-mode runs
tests/              pytest suite
docs/               architecture, data format, ocean options, research plan, setup
```

## Quick start

* Viewer: put artifacts in `artifacts/<id>/` (from the runs below), then
  `python scripts/serve.py` and open http://127.0.0.1:8765/. Browser tests:
  http://127.0.0.1:8765/tests/.

* Local: see [docs/setup.md](docs/setup.md).
* Colab (free GPU, pinned commit, no credentials):
  [notebooks/graphcast_small_reproduction.ipynb](https://colab.research.google.com/github/v1has/project-pelagos/blob/main/notebooks/graphcast_small_reproduction.ipynb).
  The notebook downloads the exact Pelagos commit written in its parameters cell, so the
  `main` link always runs pinned code.
* GitHub Actions (free on this public repo, no secrets): *Actions → artifacts → Run
  workflow* and pick `graphcast-40steps` or `hycom-41steps`; download the result with
  `gh run download`.
* HYCOM surface currents for the same window (free CPU runtime, public data):
  [notebooks/hycom_surface_currents.ipynb](https://colab.research.google.com/github/v1has/project-pelagos/blob/main/notebooks/hycom_surface_currents.ipynb).

## Documentation

* [Architecture](docs/architecture.md)
* [Artifact format](docs/data-format.md)
* [Ocean data and model options](docs/ocean-options.md)
* [Visualization design](docs/visualization.md)
* [Research plan](docs/research-plan.md)
* [Milestone 1 log](docs/milestones/m1-feasibility.md)
* [Attribution](ATTRIBUTION.md)

## License

MIT for Pelagos code. Third-party models and data keep their own terms; see
[ATTRIBUTION.md](ATTRIBUTION.md).
