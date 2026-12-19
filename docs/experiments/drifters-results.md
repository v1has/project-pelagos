# Result: changing currents predict drifters better than frozen ones, but not clearly better than no motion

Run on 2026-12-19 as fixed beforehand in [drifters-plan.md](drifters-plan.md). Numbers:
[15 m](drifters-results-15m.json), [0 m](drifters-results-0m.json).

**Primary result.** After 72 h, particles in changing HYCOM currents end closer to the real
drifter than particles in currents frozen at release. The median gain is **8.6 km, 95%
interval 6.7 to 10.6** (171 drifters, 512 cases).

**The catch.** Assuming the drifter does not move at all does almost as well. The gain over
staying put is 2.3 km at 72 h, with an interval of −0.9 to 5.2, so it is not established. It
is at 24 h and 48 h, where the gains are small.

## Matched depth, 15 m (North Atlantic, 1–11 January 2022)

Median distance from the drifter, km:

| Lead | Cases | Changing | Frozen | Staying put | Gain over frozen | Gain over staying put |
|---|---|---|---|---|---|---|
| 24 h | 513 | 11.2 | 14.3 | 11.8 | 2.6 (1.8 to 3.3) | 1.4 (0.4 to 2.4) |
| 48 h | 513 | 20.9 | 28.1 | 22.5 | 4.8 (3.7 to 6.8) | 2.3 (0.7 to 4.2) |
| **72 h** | **512** | **29.7** | **42.0** | **31.1** | **8.6 (6.7 to 10.6)** | **2.3 (−0.9 to 5.2)** |

A gain is the median over cases of the difference in error, so it is not the difference of the
medians. Changing currents win against frozen ones in 69% of cases at 72 h, and against staying
put in 53%. One case was dropped because a track left the data.

## Wrong depth, 0 m

The same drifters with surface currents give larger errors: 36.3 km changing and 53.6 km frozen
at 72 h. Changing currents still beat frozen ones, by 15.5 km (10.8 to 19.6), but there is no
gain over staying put: −4.6 km (−8.3 to 0.4). These drifters are drogued at 15 m, so comparing
them with surface currents would have made the model look worse than it is. The plan set no
formal test between the two depths.

## Neighbour spread is not an error bar

Neighbours released 10 km away were 12.6 km away after 72 h (median of case means). The drifter
was within the distance of the farthest neighbour in only 30% of cases, and spread barely ranks
error (Spearman 0.20). Spread shows sensitivity to the start point. It misses most of what makes
a track wrong, such as errors in the currents themselves. So the viewer does not call it
uncertainty, and a "predictability atlas" made from it alone would mislead. That idea is on hold.

## Sampling every 3 hours changes nothing

This is a follow-up, with its method [fixed before it ran](drifters-plan.md) but after the results
above were known. At 72 h, tracks from 3-hourly and 6-hourly currents end a median 0.6 km apart. Their
errors against the drifters differ by a median of −0.01 km (−0.07 to 0.03; 512 cases), where a positive
number would favour 3-hourly data.

| 72 h, km | Gain over frozen | Gain over staying put |
|---|---|---|
| 3-hourly | 8.5 (6.8 to 10.5) | 3.1 (−0.2 to 6.1) |
| 6-hourly, same extraction | 8.7 (6.9 to 10.5) | 2.9 (−0.1 to 6.2) |
| 6-hourly, as published above | 8.6 (6.7 to 10.6) | 2.3 (−0.9 to 5.2) |

One departure from the plan: it said both extractions use the same grid points. They have the same
0.24° spacing, but the global one starts at a different latitude and longitude, so its points lie
between the others. The 3-hourly and 6-hourly rows still share every point. Agreement with the
published row shows that the result does not hinge on which points were sampled.
[Numbers](drifters-results-sampling.json).

## Drifters

Of 1,474 drifters in the window, 530 passed the checks and 171 of those started inside the
region. Rejected: 841 drogue lost or uncertain, 56 incomplete, 36 not drogued at 15 m, 11 with a
position error above 0.05°.

## Limits

* One 10-day window, one winter, one ocean basin.
* HYCOM assimilates ocean observations, so this is a hindcast with analysed currents. It does
  not measure forecast skill.
* 0.24° samples of a 0.08° model weaken eddies. The full grid could do better; this was not tested.
* Drogued drifters still slip slightly with the wind.
* Cases from one drifter are related, which the bootstrap handles. Nearby drifters may be
  related too, which it does not, so the true intervals may be wider.

## Reproduce

```
python scripts/fetch_hycom.py --start 2022-01-01T06 --end 2022-01-11T06 --depth 15 --region 15 65 -85 -1 --rows-per-tile 14 --every 6 --artifact-id hycom-gofs31-15m-natl-2022-01-01-6h
python scripts/compare_drifters.py artifacts/hycom-gofs31-15m-natl-2022-01-01-6h --web web/data/drifters.json
python scripts/compare_drifters.py artifacts/hycom-gofs31-surface-2022-01-01-41steps --region 17 63 -83 -3
```

The sampling check uses the `hycom-15m-3hourly` artifact from GitHub Actions:

```
python scripts/drifter_sampling.py artifacts/hycom-gofs31-15m-2022-01-01-81steps --region 17 63 -83 -3
```

Drifters: Lumpkin and Centurioni (2019), doi:10.25921/7ntx-z961, CC BY 4.0. Currents: HYCOM
GOFS 3.1.
