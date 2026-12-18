# Pelagos

An interactive atmosphere–ocean forecasting observatory: GraphCast wind forecasts,
ocean surface-current fields and GPU particle visualization on a 3D globe, built as a
research instrument with verified data, explicit provenance and reproducible runs.

**Status: Milestone 1 (technical feasibility).** The forecast engine, artifact format
and core numerics exist and are tested; the globe (M3) and ocean layer (M4) do not exist
yet. Nothing here is an official forecast or warning.

## What works now

* `scripts/run_graphcast.py` — runs pretrained **GraphCast_small** (1°, 13 levels, 6 h
  steps, up to 40 steps / 10 days) on the official ERA5 example for 2022-01-01, extracts
  10 m wind, verifies it against ERA5 (area-weighted RMSE, speed MAE, error by lead
  time) and records latency and memory.
* A compact, documented artifact format the browser can read without Python
  (`docs/data-format.md`).
* Tested reference numerics shared with the future WebGL renderer: coordinate
  conversion, periodic bilinear and time interpolation, RK2 particle advection on the
  sphere, timestamp alignment, metrics.

## Layout

```
pelagos/            Python package: geo, interp, advect, timeutil, metrics, artifact
  forecast/         GraphCast asset fetch (verified) + runner
  ocean/            ocean pipelines (M4)
configs/            reproducible run configurations
scripts/            command-line entry points
notebooks/          Colab notebook for admin-mode runs
tests/              pytest suite
docs/               architecture, data format, ocean options, research plan, setup
```

## Quick start

See [docs/setup.md](docs/setup.md).

## Documentation

* [Architecture](docs/architecture.md)
* [Artifact format](docs/data-format.md)
* [Ocean data and model options](docs/ocean-options.md)
* [Research plan](docs/research-plan.md)
* [Milestone 1 log](docs/milestones/m1-feasibility.md)
* [Attribution](ATTRIBUTION.md)

## License

MIT for Pelagos code. Third-party models and data keep their own terms; see
[ATTRIBUTION.md](ATTRIBUTION.md).
