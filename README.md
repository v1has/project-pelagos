# Pelagos

An interactive atmosphere–ocean forecasting observatory: GraphCast wind forecasts,
ocean surface-current fields and GPU particle visualization on a 3D globe, built as a
research instrument with verified data, explicit provenance and reproducible runs.

**[Open Pelagos](https://v1has.github.io/project-pelagos/)** (needs WebGL2; tested in Chrome)

**Status: v0.1, historical data from January 2022.** Nothing here is an official forecast or
warning, and the wind and ocean fields come from separate models, not a coupled simulation.

![Ocean vorticity on an equal-area map](docs/milestones/img/v01-ocean-map.jpg)

> **Can the model say where a buoy will drift?** Release a particle on the globe and see. Against
> 171 real NOAA drifters, changing HYCOM currents beat currents frozen at release by a median
> 8.6 km after three days (95% interval 6.7 to 10.6). They are not clearly better than assuming
> the buoy stays put: [results](docs/experiments/drifters-results.md),
> [plan fixed beforehand](docs/experiments/drifters-plan.md).

> **What happens to something lost at sea?** In the release lab, let oil, a person or a life raft go on any sea of January 2022, follow 72 hours of drift, and
> see which coasts are touched. An experiment, not a forecast: of 825 buoys, 85 of 100 ended inside the line meant to hold 90:
> [results](docs/experiments/adrift-results.md), [plan fixed beforehand](docs/experiments/adrift-plan.md).
>
> **What happened in 2010?** The oil of the Deepwater Horizon: what satellites saw, where people found it on the shore, what NOAA forecast then,
> what three models say now. None of it could be shown to beat an outline that stays put: [how it was made](docs/events.md),
> [the audit](docs/experiments/audit-results.md).
>
> The oil of 2010 was also given to NOAA's PyGNOME and to OpenOil: [four models compared](docs/experiments/oil-models-results.md).

> **One 10-day GraphCast_small forecast has been run and verified** (init 2022-01-01
> 06 UTC, 40 × 6 h, on GitHub Actions CPU). 10 m wind vector RMSE vs ERA5 grows from
> 0.92 m s⁻¹ at 6 h to 6.26 m s⁻¹ at 10 days, ahead of persistence at every lead
> (skill 0.78 at day 1, 0.27 at day 10). This is a single case, not a benchmark:
> [docs/milestones/m2-forecast.md](docs/milestones/m2-forecast.md).

## Status

| Component | State |
|---|---|
| Coordinate conversion, periodic bilinear + time interpolation, RK2 particle advection, timestamp alignment, area-weighted metrics (`pelagos/`) | **implemented and unit-tested** |
| Artifact format: writer, reader, validator, checksums, unsafe-name rejection (`pelagos/artifact.py`, `docs/data-format.md`) | **implemented and unit-tested** |
| Verified, resumable download of public GraphCast assets (`pelagos/forecast/assets.py`) | implemented; exercised on real files (params and stats downloaded and MD5-verified) |
| GraphCast_small runner: rollout, 10 m wind export, verification vs ERA5, latency/memory (`scripts/run_graphcast.py`) | implemented; **40-step run completed and verified** (one case, M2); evaluation recomputed independently (`scripts/evaluate_graphcast.py`) |
| Colab reproduction notebook (`notebooks/`) | implemented; 1-step GPU smoke test run by the owner (matches CPU to 4 decimals); 40-step GPU run not yet done |
| HYCOM surface-current pipeline: DAP2 reader, exact time matching, `analysis` provenance with per-step tau (`pelagos/ocean/`, `scripts/fetch_hycom.py`) | implemented; **41-step extract for the forecast window done** (GitHub Actions, 0.24°, verified: times, tau labels, land mask, known current directions) |
| Interactive globe (`web/`): WebGL2 GPU particle advection for wind and currents, scalar overlays (speed, \|pred − ref\| error), timeline with interpolation, global RMSE-by-lead strip, point inspector with pred-vs-ref series, provenance line | **implemented**; JS numerics and the GPU advection shader tested against the Python reference (`web/tests`) |
| Streamed web delivery: per-step checksummed chunks, worker decoding, int16 textures, fixed memory budgets | **implemented and benchmarked** ([M5](docs/milestones/m5-infrastructure.md)): first view at 50 Mbit/s 20.4 → 1.4 s, texture memory 183 → 56 MB |
| Release lab: ocean, wind and real-buoy experiments | **implemented**; tracks match the Python reference ([v0.1](docs/milestones/v0.1.md)) |
| Vorticity overlay, equal-area ocean map, forecast/reference comparison | **implemented and tested** ([definitions](docs/visualization.md)) |
| Phone layout: a ring of choices under the thumb, sheets, exact touch rotation and pinch | **implemented**; checked at nine emulated screen sizes and with text up to 200 %, [not yet on a physical phone](docs/visualization.md#phones) |
| The observatory: any colour, shape and movement combined; named places; sections beside the globe; dye, cuts, the sounding line; two experiments; a voyage in eight stations (on the experimental branch `exp/one-world` a journey of eight questions) | **implemented, tested and on the public site** ([design](docs/design/unified-2026-12.md), [what each view can and cannot say](docs/instruments.md), [roadmap](docs/roadmap.md)) |
| One gesture for dye, oil, a person and a raft; 72 h of drift with doubt, on one shared coast; the oil of 2010 as a past event (`pelagos/drift.py`, `pelagos/coast.py`, `pelagos/events.py`) | **implemented and tested on an experimental branch**; browser and Python agree; not on the public site |
| The quiet page: press the sea, and it says what became of the dye; what lies beneath it; a sea-level room for Norfolk on NOAA's maps ([design](docs/design/press-2026-12.md)) | **implemented and tested on an experimental branch**; not on the public site |
| What reaches the shore: the wave of 2011 in hours, oil in days, the sea itself in decades, on one scale of time; 492 tide gauges; five towns on NOAA's maps ([design](docs/design/lab-2026-12.md), [results](docs/experiments/arrivals-results.md)) | **implemented and tested on an experimental branch**; the wave passed two of its four tests, the oil model did worse than staying put on nine other spills, and the page says so; not on the public site |
| One world: the same scenes as one story that goes on by itself and can be left anywhere; the summer of 2010 rebuilt; six cities, the climb to Tibet, the sea at any height ([design](docs/design/world-2026-12.md), [what may be said](docs/experiments/world-plan.md)) | experimental, on `exp/one-world`; not published |
| What becomes of oil: the sea cut open, two established models side by side, and oil let out on purpose in 2015 ([what may be said](docs/experiments/fate-plan.md)) | experimental, on `exp/one-world`; both models missed the oil of 2015 by more than it moved, and the page says so |
| The final journey: the same story with a chapter on plastic, oil seen from above and beneath, what became better, and an ending that asks how much we know ([design](docs/design/journey-2026-12.md), [what may be said](docs/experiments/journey-plan.md)) | experimental, on `exp/final-journey`; every path and future in it is computed, and the page says so |
| Publishing pipeline, public/admin separation, [threat model](docs/threat-model.md) | implemented; [the public site](https://v1has.github.io/project-pelagos/) is static |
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
* [Interaction: the sounding line](docs/design/interaction.md)
* [What each view shows, and what it cannot](docs/instruments.md)
* [Audit of the `pelagos-futures` experiments](docs/experiments/futures-audit.md)
* [Visualization design](docs/visualization.md)
* [Research plan](docs/research-plan.md)
* [Milestone 1 log](docs/milestones/m1-feasibility.md)
* [Milestone 2: 10-day forecast and verification](docs/milestones/m2-forecast.md)
* [Milestones 3–4: globe and ocean integration](docs/milestones/m3-m4-globe-and-ocean.md)
* [Milestone 5: streaming, memory, publishing](docs/milestones/m5-infrastructure.md)
* [v0.1 report](docs/milestones/v0.1.md)
* [Drifter experiment](docs/experiments/drifters-results.md)
* [Attribution](ATTRIBUTION.md)

## License

MIT for Pelagos code. Third-party models and data keep their own terms; see
[ATTRIBUTION.md](ATTRIBUTION.md).
