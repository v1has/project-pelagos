# Analysis plan: can the drift engine say where floating things go?

Written on 2026-12-27, before any model track was compared with a drifter that has lost its drogue or with an
outline of oil. What had been seen by then: how many drifters and outlines there are, and the outlines' areas and
middles. The earlier result for drogued drifters ([drifters-results.md](drifters-results.md)) was known.

## The model being tested

A floating thing moves with the surface current plus a share of the wind, and its speed is wrong by an amount we do
not know:

    dx/dt = u(x, t) + a W(x, t) + u'        u' : random flight, spread s, memory T

* `u`: HYCOM at 0 m. `W`: ERA5 wind at 10 m. `a`: the share of the wind (windage), downwind, no turning angle.
* `u'` stands for everything missing: errors of the current and the wind, waves, eddies below the grid. It is a
  first-order Markov process (random flight), not a random walk, because errors of a current last for days.
* `s² = s0² + (b |u|)²`: errors are allowed to be larger where the water is faster.

## Test A: buoys that have lost their drogue

Undrogued drifters float at the surface and feel wind and waves, so they are the nearest thing to floating debris
for which there are thousands of measured positions.

**Forcing.** Exactly what the page has: HYCOM 0.24° every 6 h; ERA5 1° every 6 h.

**Fitted on 1–11 January 2022, tested on 1–11 July 2022.** Nothing is fitted on July.

**Drifters used.** Drogue lost before the window begins, with a date (status "uncertain from the start" is left out);
a position at every step; every position error at most 0.05°; model water at the start.

**Cases.** Released at 6, 78 and 150 h after the window begins, followed for 72 h.

**Fit.** `a`: the value from 0 to 4 % (steps of 0.25) with the smallest median distance at 72 h. `s0`, `b`, `T`: chosen so
that the 50 % and 90 % regions hold 50 % and 90 % of the drifters at 24, 48 and 72 h, by least squares on these six shares.

Added on 2026-12-27 after the fit and before July: the grid searched is `s0` 0.06–0.12 m/s, `b` 0.3–0.75, `T` 12–48 h. A first,
smaller grid had its best at an edge; the wider one chose the same values (0.10 m/s, 0.45, 24 h) and `a` = 1 %.

Also added before July: on the January drifters the currents averaged over 2 × 2 cells (0.48°), which the site already
ships, are no worse than the full 0.24° (median distance after 72 h 28.4 against 29.9 km) and a quarter of the download.
The page will use 0.48°, so the primary result is for 0.48°. 0.24° is reported beside it.

**Primary result, July.** The share of drifters inside the 90 % region after 72 h, with a 95 % interval from 10 000
resamples of drifters. The regions may be called *calibrated* on the page only if that share is between 85 and 95 %.
Otherwise the page has to state the share it really is.

**Secondary, July.** The same for 50 % and at 24 and 48 h, and by thirds of current speed. Median distance at 72 h against
currents alone (`a = 0`) and against staying put, as paired differences with intervals.

**The region.** The smallest area holding 90 % of an ensemble, from a Gaussian kernel density. A drifter is inside if the
density at its place is above the lowest tenth of the densities at the members.

## Test B: the oil of the Deepwater Horizon, 2010

NOAA/NESDIS drew the outline of the oil from satellite images nearly every day. Each outline is a start, and the
outline three days later is the answer.

**Forcing.** HYCOM Gulf of Mexico reanalysis (GOMu0.04 expt_50.1), 1/25°, every 3 h; ERA5 0.25°, every 3 h.

**Nothing is fitted.** `a = 3 %`, the usual value for oil (NOAA's GNOME: 1 to 4 %, 3 % for fresh oil), and mixing by a random
walk of 10 m²/s (GNOME's default for coastal seas).

**Cases.** Every day from 17 May to 12 July 2010 with a readable outline, if there is one 72 h later too; the same for
24 and 48 h. Start and answer are taken at 18 UTC, the middle of the American day; the outlines are composites of a
day's images, so this may be wrong by some hours. The well (28.738° N, 88.366° W) goes on leaking: over 72 h, a share
of the particles as large as three days are of the slick's assumed age of ten days is released there evenly.

Added on 2026-12-27 before the first run: particles that touch land are taken out, since the outlines show oil on the water.

**Forecast footprint.** The cells of 0.05° with the most particles, as many as cover the area of the *starting* outline.
The later area is not used, because a forecast would not know it.

**Primary result.** At 72 h, the median paired difference in overlap (shared area divided by joint area) between the model
and *persistence*, which is the outline staying where it was. 95 % interval from resampling blocks of five days.

**Secondary.** The distance between the middle of the forecast and of the observed oil, against persistence; the
same at 24 and 48 h; currents alone; wind alone; and overlap for `a` from 0 to 5 %, which is a look at the
same data and not a test.

## Known limits, fixed in advance

* Persistence is hard to beat for a slick that is fed from one place: it stays around the well whatever the sea does.
* Outlines depend on the images of the day (cloud, wind, satellite passes). Their area changes by a factor of three
  within days for that reason alone. Booms, burning, skimming and dispersants are not modelled.
* ERA5 and both HYCOM products have seen observations of their time. These are hindcasts, not forecasts.
* Two windows of ten days for the drifters, one summer in one sea for the oil.
