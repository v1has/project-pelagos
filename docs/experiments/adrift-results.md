# Can the drift engine say where floating things go?

> On the oil of 2010, read with the later [audit](audit-results.md): the comparison is right as a number, but those outlines cannot decide whether a model is good.

Results of [adrift-plan.md](adrift-plan.md). Numbers: [adrift-buoys.json](adrift-buoys.json), [adrift-oil.json](adrift-oil.json).

**In short.** For buoys, over three days: better than staying put, and the stated doubt is nearly wide enough, but not quite.
For the oil of the Deepwater Horizon: **not better than an outline that stays where it was.** So the page shows an
experiment on past seas. It is not a forecast, and nobody should plan a response with it.

## December 2026: finer currents and a finer coast

The page now moves things with the same 0.24° currents as the dye, and lands them on the coast it draws (Natural Earth 1:10m, cells of about 1 km).
Everything below this section was measured on 0.48° currents and is kept as it was. What changed:

| | 0.48° | 0.24° |
|---|---|---|
| buoys of July 2022 inside the 90 % line, 72 h (825 buoys, nothing fitted) | 84 of 100 | **85 of 100** |
| the same, fastest third of the water | 81 of 100 | 83 of 100 |
| off South Africa (34.0° S, 26.5° E, 5 January): paths that touch land | 41 of 100 | **31 of 100** |
| some 60 km further out (34.5° S, 26.8° E) | about 7 of 100 | 6 of 100 |
| off Cornwall (49.6° N, 7° W, 1 January), with wind / without | 48 / 3 of 100 | **30 / 1 of 100** |

Both the currents and the coast changed, so the last three rows cannot be put down to one of them. The size of the fitted doubt was not fitted again.
July was looked at twice, so the 85 is a check and no longer a test on unseen data. The numbers are in `adrift-buoys.json` under `test at 0.24 deg`.

## The model

    dx/dt = u(x, t) + a W(x, t) + u'

| Part | What is used | From |
|---|---|---|
| `u` | HYCOM GOFS 3.1 surface current, 0.48°, 6-hourly | the site's own data |
| `W` | ERA5 wind at 10 m, 1°, 6-hourly | the site's own data |
| `a`, oil | 1 to 4 %, each particle its own | [NOAA GNOME](https://gnome.orr.noaa.gov/doc/pygnome/tech_notes.html) |
| `a`, buoys | 1 % | fitted here on January 2022 |
| `a`, person and life raft | downwind and crosswind leeway | Allen (2005), as tabulated in [OpenDrift](https://opendrift.github.io) |
| mixing, oil | random walk, 10 m²/s | GNOME's default |
| `u'` | random flight: s² = 0.10² + (0.45 \|u\|)² m²/s², memory 24 h | fitted here on January 2022 |

Two crowds are followed. The *best guess* has `u' = 0`. The *doubt* has it, and the dashed line on the globe is the smallest
area that holds 90 % of it. Steps are of one hour (midpoint rule). A particle that enters a land cell of the 0.05° mask stays.

## A. Buoys without a drogue

Fitted on 1–11 January 2022 (852 buoys, 2556 cases), tested on 1–11 July 2022 (825 buoys, 2475 cases).

| July 2022, after | 24 h | 48 h | 72 h |
|---|---|---|---|
| inside the 90 % line | 0.885 | 0.869 | **0.845** [0.828, 0.862] |
| inside the 50 % line | 0.501 | 0.486 | 0.473 |
| median distance, model | 11.2 km | 20.2 km | 28.3 km |

* **The rule fixed beforehand was 85 to 95 %. 84.5 % misses it, so the page does not say "calibrated".** It says 84 of 100.
  (At 0.24° it is 0.855 [0.838, 0.870]. That was the secondary run and does not change the verdict.)
* After 72 h: staying put 42.7 km, currents alone 29.6 km. The paired gain of the model is 13.0 km [11.5, 14.9] over staying put
  and 1.5 km [0.7, 2.6] over currents alone. The wind helps little for buoys.
* The line is too narrow in fast water: 0.868, 0.855 and 0.813 by thirds of current speed.

The page can run this test in the visitor's own browser, on the January buoys. That gives about 86 of 100; since the doubt was fitted on
them it proves little, and the page says so.

## B. The oil of the Deepwater Horizon

Nothing fitted. 48 starts between 17 May and 12 July 2010 have an outline three days later. Overlap is shared area over joint area.

| After | model minus staying put | days the model is better |
|---|---|---|
| 24 h | −0.054 | 7 of 47 |
| 48 h | −0.044 | 11 of 48 |
| 72 h | **−0.033** [−0.071, −0.011] | 14 of 48 |

* Median overlap at 72 h: model 0.198, staying put 0.249, currents alone 0.215, wind alone 0.240.
* The middle of the oil is no closer either: 39.0 against 40.4 km, paired difference +5.9 km [−8.6, 12.2].
* More wind makes it worse here: 0.215 at 0 %, 0.186 at 5 %. That is a look at the same data, not a test.

Why, as far as can be told: the slick is fed from one place; the outlines depend on clouds and satellite passes, and an outline overlaps
that of the next day by only 0.39; oil was burned, skimmed and dispersed. None of this proves the model right on open water.

**A look afterwards, not planned:** the shift of the middle that the model gives and the one observed correlate at 0.44 (east) and 0.72 (north) at 72 h
(`python scripts/check_drift_oil.py look`).
The model may know something about direction. It would need its own test on another spill, and the page does not claim it.

The page shows three of the 48 starts, picked by rank and not by eye: the 90th, 50th and 10th percentile of model minus staying put.

## Numerics

* A steady current, wind along and across, the spread of the random walk and of the random flight against their formulas, the way back
  undoing the way out, the stop at a coast and at the edge of the data, and agreement with the site's older RK4 engine: `tests/test_drift.py`.
* The browser engine gives the same positions as Python: `web/tests/drift-tests.js`. A deliberate error of 0.01 % makes it fail.
* The page's score for the three oil days agrees with Python within 0.02 (staying put) and 0.04 (model, other random numbers).

## What is not in it

* **Tides, and waves as such.** HYCOM GOFS 3.1 carries no tides and 0.48° does not see bays, straits or river mouths. Near a coast, where the
  question matters most, the model is weakest. Not one landfall has been checked against an observed one.
* Evaporation, emulsion, sinking, dissolving, response at sea. Oil keeps its whole amount for three days; light oil would not.
* What a coast does: sand, rock and mangrove hold oil differently. Here it touches and stays.
* People and rafts: the leeway numbers are from the literature. Their drift was not tested here, and survival is not modelled.
* ERA5 and HYCOM had seen the observations of their time. A real forecast would be worse.
* Shares below about 2 of 100 rest on fewer than ten paths (400 on a desktop, 260 on a phone).

## The glow along the coasts

`scripts/build_reach.py`: for each 0.5° cell of sea within 450 km of a coast, 256 paths of oil (32 on each of eight days in January 2022, with doubt),
and the share that touches land in 72 h. 75 992 cells. It is January 2022 and not a climate. In another season it looks different.

## Sea-level rise: looked at, not built

* Pelagos' own elevation (0.2° cells, about 20 km) cannot show a coast flooding.
* The best open global data for it is [DeltaDTM](https://data.4tu.nl/datasets/1da2e70f-6c4d-4b03-86bd-b53e789cc629): about 30 m, CC BY 4.0, about 20 GB,
  mean absolute error 0.45 m ([paper](https://www.nature.com/articles/s41597-024-03091-9)).
* [Gesch (2018)](https://www.frontiersin.org/journals/earth-science/articles/10.3389/feart.2018.00230/full): a rise that is mapped "should be at least twice the vertical accuracy of the elevation data", at 95 % confidence
  2 × 1.96 × RMSE. An RMSE is never below the mean absolute error, so the smallest rise DeltaDTM supports is **at least 1.8 m**. The likely range for 2100 in the IPCC's
  sixth report is 0.28 to 1.01 m. A slider from 0 to 1 m would draw noise as flooded towns.
* Filling land below a level also ignores dykes, storm surge, tides and sinking ground. The Netherlands would drown at 0 m.
* What could be defended later: one place with national lidar (error 0.1 m), levels of 1 m and more, dykes stated, and called exposure, not flooding.

## Do it again

    pip install -e ".[dev,drift]"                    # and what docs/setup.md lists
    python scripts/fetch_drift_sources.py --help     # NOAA buoys and outlines, HYCOM and ERA5 for 2010 and July 2022, Natural Earth
    python scripts/check_drift_buoys.py fit          # January
    python scripts/check_drift_buoys.py test         # July
    python scripts/check_drift_oil.py                # 2010, about half a minute
    python scripts/build_shore.py                    # web/data/shore
    python scripts/build_reach.py                    # the glow, about 5 minutes on 4 cores
    python scripts/build_adrift.py                   # web/data/adrift
    python -m pytest tests/test_drift.py tests/test_shore.py tests/test_layers.py
    python scripts/run_browser_tests.py
