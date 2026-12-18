# Milestone 2 — historical atmospheric forecast

Status, 2026-12-18: **done for one case.** A full 40-step (10-day) GraphCast_small
forecast has been run, exported, and verified against ERA5.

## The run

| | |
|---|---|
| Model | GraphCast_small (1°, 13 levels, mesh 2to5), pretrained, no training |
| Code | google-deepmind/weathernext tag v0.2 @ 08cf736, package `graphcast` |
| Initial conditions | ERA5 2022-01-01 00 and 06 UTC from the `dm_graphcast` example dataset (`source-era5_date-2022-01-01_res-1.0_levels-13_steps-40.nc`, 920 MB) |
| Init / horizon | 2022-01-01 06 UTC, 40 × 6 h, valid to 2022-01-11 06 UTC |
| Reference | ERA5 targets in the same file |
| Where | GitHub Actions `artifacts` workflow, job `graphcast-40steps`, run 50305884798, `ubuntu-latest` (4 vCPU), CPU JAX 0.12.1, xarray 2026.2.0 |
| Pelagos commit | `7b1caba53a2b…+archive` (recorded in the manifest) |
| Artifact | `graphcast-small-era5-2022-01-01`: prediction + reference 10 m u/v, int16 at 0.01 m s⁻¹, 15.8 MB as a zip |

The weights were trained on ERA5 1979–2015, so this 2022 case is out of sample.

To reproduce, run *Actions → artifacts → Run workflow → graphcast-40steps*, then
`python scripts/evaluate_graphcast.py artifacts/graphcast-small-era5-2022-01-01`.

## Verification

All scores are area-weighted (cos latitude). The vector RMSE is the RMSE of |(Δu, Δv)|.
Persistence holds the initial state constant. Skill = 1 − RMSE_model / RMSE_persistence.

| lead (h) | u RMSE | v RMSE | vector RMSE | speed MAE | persistence vector RMSE | skill |
|---:|---:|---:|---:|---:|---:|---:|
| 6 | 0.64 | 0.66 | 0.92 | 0.43 | 3.34 | 0.73 |
| 24 | 0.91 | 0.94 | 1.31 | 0.59 | 5.88 | 0.78 |
| 48 | 1.20 | 1.25 | 1.74 | 0.76 | 7.07 | 0.75 |
| 72 | 1.56 | 1.65 | 2.27 | 0.94 | 7.55 | 0.70 |
| 96 | 1.99 | 2.10 | 2.89 | 1.09 | 7.71 | 0.63 |
| 120 | 2.27 | 2.45 | 3.34 | 1.29 | 7.83 | 0.57 |
| 144 | 2.87 | 2.94 | 4.11 | 1.55 | 7.88 | 0.48 |
| 168 | 3.38 | 3.57 | 4.92 | 1.76 | 7.84 | 0.37 |
| 192 | 3.65 | 3.95 | 5.38 | 1.92 | 7.89 | 0.32 |
| 216 | 4.09 | 4.13 | 5.81 | 2.09 | 7.92 | 0.27 |
| 240 | 4.51 | 4.35 | 6.26 | 2.17 | 8.59 | 0.27 |

Units are m s⁻¹. All 40 leads are in the artifact's `evaluation.json`.

Consistency checks:
- **Independent recomputation.** `scripts/evaluate_graphcast.py` recomputes the scores
  from the exported int16 fields. They agree with the runner's in-memory scores to
  ≤ 6×10⁻⁵ m s⁻¹.
- **Matches the earlier 1-step runs.** The 6 h scores equal those of the earlier 1-step
  runs on a local CPU and on a Colab GPU (0.6389 / 0.6562).
- **Beats persistence at every lead.** The model has positive skill at all 40 leads.

### Error by region (vector RMSE, m s⁻¹)

| lead (h) | global | tropics 20S–20N | NH 20N–90N | SH 90S–20S |
|---:|---:|---:|---:|---:|
| 6 | 0.92 | 0.81 | 0.99 | 0.94 |
| 24 | 1.31 | 1.09 | 1.38 | 1.41 |
| 72 | 2.27 | 1.51 | 2.71 | 2.42 |
| 120 | 3.34 | 1.68 | 3.71 | 4.13 |
| 168 | 4.92 | 2.27 | 5.55 | 6.08 |
| 240 | 6.26 | 2.77 | 6.28 | 8.44 |

### Spatial error

These are per-point vector RMSE maps over two lead windows, on a common 0–12 m s⁻¹
scale. North is up and 180° is at the left edge.

| window | area-mean | p50 | p90 | p99 |
|---|---:|---:|---:|---:|
| day 1–3 (12 steps) | 1.43 | 1.28 | 2.46 | 4.37 |
| day 8–10 (12 steps) | 4.53 | 4.13 | 9.84 | 15.69 |

Day 1–3:
![day 1–3 error](img/error_map_day1-3.png)

Day 8–10:
![day 8–10 error](img/error_map_day8-10.png)


## Observations (one case; not general conclusions)

* **Where errors grow.** Error grows fastest in the mid-latitude storm tracks: the
  Southern Ocean, the North Atlantic and the North Pacific. By day 10 the SH extratropics
  reach 8.4 m s⁻¹, against 2.8 m s⁻¹ in the tropics. The worst day 8–10 point is near
  59°N 45°W, off southern Greenland.
* **Winds get weaker with lead time.** The mean speed bias becomes increasingly
  negative, from −0.09 m s⁻¹ at 6 h to −0.43 m s⁻¹ at 240 h. This is consistent with the
  smoothing that MSE-trained models show at long leads. One case does not establish it.
* **Possible mesh imprint.** Fine oblique ripples are visible in the day 1–3 error map
  over the North Atlantic and the Southern Ocean. They may come from the model's mesh.
  This is not investigated.
* **Skill.** The model stays well ahead of persistence: skill is 0.78 at day 1 and
  0.27 at day 10.

## Latency and resources (measured)

| where | steps | first step incl. JIT | median step | rollout total | peak memory |
|---|---:|---:|---:|---:|---:|
| GitHub Actions, 4 vCPU (CPU) | 40 | 37.7 s | 33.5 s | 22.4 min | 5.9 GB RSS |
| Local laptop, i5-1334U (CPU) | 1 | 18.8 s | — | — | 3.1 GB RSS |
| Colab free GPU | 1 | 11.8 s | — | — | 2.1 GB host, 2.1 GB device |

The 40-step dataset download took 9 s on Actions; it is impractical on the local link.

## Limitations

* This is one initialisation. Per-lead scores from a single case are noisy, and
  publishable scores need many initialisations across seasons.
* The reference is ERA5, the dataset the model was trained to imitate (on other years),
  not observations.
* The scores cover 10 m wind only. Other variables are not exported.
* A 40-step GPU timing has not been measured. The Colab notebook supports it.
