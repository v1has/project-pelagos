# Plan: Adrift, PyGNOME and OpenOil on the same oil

Written on 27 December 2026, before any of the runs below was scored. Changes after that are listed at the end, with the reason.

## What is already known, and what that means

The oil of the Deepwater Horizon was used in [adrift-results.md](adrift-results.md), and Hole et al. (2019) used it with OpenOil.
**So every score on this oil is a retrospective comparison, not an independent validation.** No parameter is tuned here: each is the
upstream default, a value from a paper, or Adrift's as published. Currents and wind are reanalyses, so this is no forecast either.

The independent part is test G: 297 drifters of the GLAD experiment, July to September 2012, in the same waters. Nobody here has looked at how
any model does on them. They are drogued at 1 m and are not oil: they test the *water movement*, not oil physics.

## Models

| | Version | How it is run |
|---|---|---|
| stay | | the outline of the first day, unchanged |
| Adrift | `pelagos/drift.py`, untouched | as in `scripts/check_drift_oil.py` |
| PyGNOME | 1.1.23, conda-forge | the package itself, `research/oil/run_gnome.py` |
| OpenOil | OpenDrift 1.14.13, conda-forge | the package itself, `research/oil/run_openoil.py` |

## Oil: test O

48 starts, 17 May to 12 July 2010, the same as before: NOAA/NESDIS outline of day d, 18 UTC; compared with the outlines of d + 1, 2, 3.
4000 particles evenly over the outline and 1200 let go one after another at the well during 72 h; the same places and times for all models.

**O-A, same conditions.** Same current (HYCOM GOMu0.04, 1/25°, 3 h), same wind (ERA5, 0.25°, 3 h), 3 % of the wind for every particle,
random walk 10 m²/s, step 1 h, the same 0.05° coast on which oil stays. No waves, no weathering, no sinking in.
This asks: *do the engines differ at all?*

**O-B, as their makers intend.** Same current and wind.
PyGNOME: 1 to 4 % windage changing every 15 minutes, refloating (1 h), evaporation, natural dispersion, emulsion, waves from the wind.
OpenOil: its defaults, with Stokes drift, wave height and period from ERA5, sea temperature, salinity, currents at 0, 4, 10, 20 and 30 m, and 2 % wind
drift, as in Hole et al. Oil for both: *Light Louisianna Sweet, BP* (ADIOS), as in Hole et al. The wellhead release is put at the surface,
because the currents used here end at 30 m.
Only oil at the surface counts, weighted by the mass left.

**O-C, better currents.** As O-B, and Adrift as in O-A, with HYCOM-TSIS 1/100° (every second point, 3 h).

**O-D, one thing at a time,** from OpenOil in O-C: no Stokes drift; 3 % wind instead of waves and 2 %; no mixing into the water; no weathering;
no new oil from the well; as much new oil as in Hole et al. (8460 per day on 48 730); a heavier oil. For learning, not for a verdict.

### Scores

As before: the cells of 0.05° with the most oil, as many as cover the area of the first outline, against the outline observed.
**Main score: shared area over joint area at 72 h, paired by day, median difference, 95 % interval from blocks of five days.**
Also: distance between the middles; 24 and 48 h; and the fractions skill score (Roberts and Lean 2008) at 25 km, which does not punish a patch twice for a small shift.

### Three questions, fixed

1. Is OpenOil in O-C better than staying put?
2. Is OpenOil in O-C better than Adrift in O-A?
3. Is PyGNOME in O-C better than Adrift in O-A?

"Better" only if the interval of the paired difference is above zero, at 98.3 % because there are three questions. Everything else is a look.

## The published simulations: test P

The output of Hole et al. for 20–27 May and 2–10 July 2010 is public. It is scored with the same score, against staying put from its own first day,
at every day with an outline. Two cases: no statistics, no verdict. Then OpenOil is run again from the same start with what is available here.

## Drifters: test G

All GLAD drifters with a full 72 h, started every second day at 00 UTC, 28 July to 4 September 2012. Hurricane Isaac (26–31 August) is in it, and is also shown apart.

* 1/25° and 1/100° currents, each: current alone; with 1 % wind (Adrift's value for buoys); with Stokes drift from ERA5.
* All with Adrift; the 1 % cases also with PyGNOME and OpenDrift, to see whether the engines agree here too.
* **Main question: is the median distance after 72 h smaller with 1/100° than with 1/25° currents (Adrift, 1 % wind)?** 95 % interval from drawing blocks of three starts,
  because drifters that start together move together.

## What decides the recommendation

A model that is not measurably better than Adrift is not recommended *for its drift*. It can still be recommended for what Adrift does not do at all: how much oil is
left, evaporated or in the water. Those numbers cannot be checked against observations here, and would have to be called model results.
Cost, licence, and what a static page can carry are weighed separately.

## Added on 27 December 2026, after test G and before fetching any data of 2016

A look after test G (`research/oil/thin.py`) suggested something not planned: the 1/100° currents averaged to 0.48°, the grid the page already uses, did *better* on GLAD
(38.8 km at 72 h) than in full (44.1 km), than the 1/25° currents (50.8 km) and than staying put (47.3 km). A look at one set cannot show that. So a new test:

**Test L.** Drifters of the LASER experiment, January to March 2016, same waters, another season, never looked at. Those with their drogue on, if the data say so; otherwise all.
Starts every second day at 00 UTC over the first 40 days that have at least 100 drifters; full 72 h; 1 % wind; Adrift.

* **Question L1:** is the median distance after 72 h with the 1/100° model averaged to 0.48° smaller than staying put?
* **Question L2:** is it smaller than with the same model at 0.08° (every eighth point)?
* 97.5 % intervals each (two questions), blocks of three starts, as in test G. "Yes" only if the interval is below zero.

## What was changed, and why

Written after the runs. None of these was done to change a score.

* **Under the 1/100° surface** the current goes over in a straight line to the 1/25° model's at 4 m and is that model's from there down to 30 m, because the finer set was fetched for the surface only.
* **Added cases:** O-A-still (no random walk), to compare the engines alone; O-A-fine (finer currents and nothing else); D-walk10 (the random walk of O-A put back into O-C).
* **Test P** was also run again with today's OpenOil from the paper's start, but with 1/100° HYCOM-TSIS currents, since the paper's own currents were not fetched. The new oil enters at the surface. It is
  not a reproduction of the paper.
* **Test G** has starts every second day as planned; the looks at coarser grids (`thin.py`) and drifters without a drogue (`laser.py`) were not planned and answer nothing by themselves.
* **Not done:** a scan of release depth and droplet size, the subject of the paper itself.
