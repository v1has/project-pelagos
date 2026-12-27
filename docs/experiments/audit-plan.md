# Plan: an audit of our own oil comparison

Written on 27 December 2026, before any model score below was computed. The claim on trial: *"Adrift, PyGNOME and OpenOil all failed to beat an outline that stays put"*
([results](oil-models-results.md)). Three engines agreeing proves little: they shared the currents, the wind, the start, the coast and the score. We try to break the claim.
The old results stay as they are. This changes how they may be read, not the files.

**Seen before writing this:** the code; the metadata of the outlines; and `audit-seen.json`: many outlines were not taken near 18 UTC, and many show only part of the slick. No model score.

## A. Are the inputs what we say they are?

1. HYCOM once more through another door (NetCDF subset service, scaled by the netCDF library), five steps: largest difference to `data/oil/nc/current_coarse_2010.nc` away from land. **Pass: under 0.001 m/s**, same places, same hours, depth 0 m.
2. ERA5 against wind measured by NDBC buoys. HYCOM against the speed of NOAA drifters. For each, also with the clock moved by −12 to +12 h, u and v swapped, a sign turned, and north and south turned round. **Pass: the version we used is the best** (largest vector correlation; for the clock within 3 h, the step of the data).
3. The run published by Hole et al. (2019) holds the current, wind and waves met by every particle. Ours at the same places and hours against theirs: same test.
4. **Coast.** How many particles ever sit where the current was carried on or set to zero? Runs with nothing carried on, and with the nearest sea value everywhere.
5. **Our OpenOil reader** against OpenDrift's own reader, on one file with depth, at 2000 random places, hours and depths. Pass: under 0.005 m/s at 99 %. And whole runs on six days.

## B. Do the numbers converge?

Adrift: steps of 3600, 1800, 900 and 300 s; 1000, 4000 and 16 000 particles; score cells of 0.025, 0.05 and 0.1°. PyGNOME and OpenOil: 3600 against 900 s on six days. **Converged** if the median overlap moves by less than 0.01.

## C. Is the score fair?

1. **Zero motion** through the same particles and the same score: (a) the particles of the slick alone; (b) with new oil from the well, not moving; (c) with the random walk only. Against the outline itself, which was the old baseline. **Unfair by more than 0.02** in the median: then the models are compared with (b), not with the outline.
2. **Other ways to turn particles into a slick**, chosen now: the old way (densest cells, fixed area); every cell with a particle; cells with at least half the first mean density; and, for Adrift, *tracing each cell back* 72 h to see if it was oil: no particles to count and no fixed area.

## D. Can the score see an error at all?

1. **A made-up truth.** The "observed" slick is the Adrift run itself with another seed. Right model against staying put: by how much? Then the truth is made worse the way the real outlines are: taken at a wrong hour (up to 12 h off), and only 75, 50, 25 % of it seen, in pieces. At which point does the right model no longer win?
2. **Spoiled inputs, real outlines.** Current turned round; wind turned round; u and v swapped; the forcing of ten days later; current a hundred times too small. The right forcing should win against each. **If the real outlines cannot tell the right forcing from at least four of the five** (95 % interval of the paired difference above zero), they have no power, and "the models failed" is not a finding about the models.

## E. Each quality apart, 72 h (and 24 h)

Transport: drifters. Displacement of the middle: observed against modelled, correlation and slope, for east and north. Shape: overlap after both middles are laid on each other. Area: from the ways that do not fix it. Coast: test C of [events-plan.md](events-plan.md). **Concentration: the outlines hold none, so it cannot be checked**; we say so and do not invent it.

## F. The right hours

Only days whose images we can name (80 % of the area) and that span at most 6 h. The run starts at the mean hour of the first and is read at the mean hour of the second, 60 to 84 h later (a second look: 18 to 36 h). Adrift against zero motion (b), overlap. 95 % interval. Beside it a score that does not punish oil where the later image may not have looked: mean distance from the oil seen to the nearest oil of the model.

## G. An answer from outside

NOAA OR&R's own 72 h forecast maps of 2010 (GNOME, several currents, human forecasters, overflights). Their drawn slick, read from the vector PDFs, against the same outlines and the same staying put. The maps are for 17 UTC. Nothing of ours is in it, apart from the outlines and the score.
If they beat staying put on the same days and Adrift does not, our set-up is at fault. If they do not either, the target or the task is.

## H. Reproduce a published experiment

Hole et al. (2019), 20 May 2010, from their file: their places, their current, wind and waves as met by the particles, their settings. (1) Step by step: does our reading of their physics give their next position? (2) OpenOil 1.14 on fields gridded from their own particles, from their start, seven days. Compared with *their* slick, not with the outlines: middle, area, overlap. **Reproduced** if the middles are within a tenth of the distance gone after 72 h.

## What the claim becomes

* It **stands** if A passes, zero motion changes nothing (C1), the score has power (D2) and F and G point the same way.
* **"Not shown either way"** if D2 fails or F has too few days to say.
* **Withdrawn** if A finds a mistake that matters, or if the models win once C1 or F is put right.

Every fault is filed as one of four: confirmed mistake, approximation, limit of the evaluation, open question. Intervals: median of paired differences, blocks of five days, as before. There is no tuning.

## Added after D, before running it

**D3. Would wrong currents alone do this?** The made-up truth is made with a *wrong* current: ours plus s times (the current ten days off minus ours), s = 0.25, 0.5, 1. The model runs with ours.
For each s: how far apart the same particle ends after 72 h, and the overlap of the model against staying put. On the drifters of 2012 (GLAD) our 1/25° current ended 51 km off.
If staying put does as well as the model at an error of that size, wrong currents are *enough* to explain our result. That does not prove they are the reason.

**I. The release, added before running it.** (1) Adrift with no oil from the well, with the usual share (30 % of the slick's particles over 72 h) and with three times as much: does the score move by more than 0.02?
(2) PyGNOME and OpenOil as made (O-C): cells ranked by mass, or every particle alike. (3) In the published run oil starts at 1500 m: how long until it is on the surface, and how far from the well?
