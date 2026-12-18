# Research question (draft for Milestone 6)

> Does incorporating atmospheric wind information improve short-term ocean
> surface-current forecasting?

Draft only. No training is run until the costed proposal is approved.

## Hypothesis

Surface currents respond to wind stress within hours (Ekman drift, inertial
oscillations). A data-driven forecast of 0 m currents over 1–5 days should therefore
benefit from knowing the wind over the forecast window, most of all where and when
the wind changes fast (storms, monsoon onset), and least in strongly geostrophic,
eddy-dominated regions (Gulf Stream, Kuroshio, Agulhas) where the current memory is long.

## Arms (identical data, grid, splits, budget and evaluation)

| Arm | Inputs | Purpose |
|---|---|---|
| A. Persistence | current state | floor every model must beat |
| B. Ocean-only | ocean state at t, t−1 day | learned dynamics without wind |
| C1. Ocean + reanalysis wind | B + ERA5 10 m wind over the window | upper bound: perfect wind knowledge |
| C2. Ocean + forecast wind | B + GraphCast 10 m wind over the window | the realistic, deployable case |

C1 vs C2 separates "wind helps" from "our wind forecast is good enough to help".
B and C share the architecture; C only adds input channels, so the difference is the
information, not capacity (check parameter counts match within 1 %).

## Data and splits

* Ocean: HYCOM GOFS 3.1 or GLORYS12 surface `u, v` (+ SSH), regridded to 1/4°.
* Wind: ERA5 10 m wind; GraphCast forecasts generated for the test period only.
* Chronological splits with a gap: train 2019–2021, validate 2022 H1, gap of 30 days,
  test 2022 H2 onward. No random splitting of days.

## Leakage checks

* No target-time ocean data in any input; wind inputs for C2 come only from forecasts
  initialised at or before the ocean initial time.
* Normalisation statistics computed on the training period only.
* GraphCast_small was trained on ERA5 up to 2015: no overlap with the test period.
* Re-run evaluation with shuffled wind fields: if C still beats B, the gain is not wind.

## Evaluation

Area-weighted RMSE of `u`, `v` and vector error by lead day (1–5), skill relative to
persistence, and the same split by region (boundary currents, equatorial band, open
ocean) and by event (top-1 % 24 h wind-change cells, named storms). Bootstrap by day for
confidence intervals.

## Compute (to be costed precisely in M6)

Not feasible on this laptop for 1/4° global training. Expected candidates: Colab Pro GPU
or a single rented A100/L4 for ~tens of GPU-hours at 1/4°. A free regional (e.g. North
Atlantic, 1/4°) pilot on CPU or Colab free tier comes first.
