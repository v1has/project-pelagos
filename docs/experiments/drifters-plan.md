# Analysis plan: does an evolving ocean predict drifters better than a frozen one?

Written on 2026-12-18, before any model track was compared with a drifter.

**Question.** Release a particle in HYCOM currents where a real drifter was. After three days,
is it closer to the drifter if the currents keep changing than if they are held at their
state at release? The second is what a persistence forecast of the current would do.

**Data.** HYCOM GOFS 3.1 velocity at 15 m, 0.24° point samples. NOAA Global Drifter Program
6-hourly positions, 2022-01-01 06 UTC to 2022-01-11 06 UTC.

**Drifters used.** A position at every step; drogue at 15 m and still attached at the end of
the window; every position error at most 0.05°; HYCOM has data at the start; and, for a
regional field, a start at least 2° inside its edge.

**Cases.** Three releases per drifter, at 0, 72 and 144 h, each followed for 72 h from the
drifter's observed position.

**Methods.** Evolving currents; frozen currents; staying put.

**Primary result.** At 72 h, the median over cases of (error frozen − error evolving) in km.
95% interval from 10 000 bootstrap resamples of drifters, not cases, because cases from one
drifter are related. Evolving is better only if the interval excludes zero.

**Secondary results.** The same at 24 and 48 h; evolving against staying put; the fraction of
cases where evolving wins; the same with the 0 m field, to see what depth matching changes.

**Spread.** Eight neighbours released 10 km around each start. Report how often the drifter is
within the farthest neighbour's distance of the centre track, and the rank correlation of
spread with error. This tests whether spread says anything about error. It is not
assumed to.

**Missing tracks.** A case counts at a lead only if every method still has a position there.
The number dropped is reported.

**Known limits, fixed in advance.** One 10-day window in one season. HYCOM assimilates ocean
observations, so this is a hindcast with analysed currents, not a forecast test. The field is
0.24° samples every 6 h of a 0.08° model, which weakens eddies and inertial motion. Drogued
drifters still slip slightly with the wind.
