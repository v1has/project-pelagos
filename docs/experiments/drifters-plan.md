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

## Added on 2026-12-19: does the 6-hour sampling matter?

Written after the results above were known, and before any 3-hourly track was computed. This is
a follow-up check, not part of the registered analysis. It cannot change the primary result.

**Question.** HYCOM publishes every 3 hours, and the comparison used every 6. Near-inertial
currents turn once in about 14 to 40 h between 60°N and 17°N, so 6-hour steps may blur them.
Does using every 3 hours bring the tracks closer to the drifters?

**Method.** One global 3-hourly 15 m extraction, used twice: at all 81 steps, and with every
second step removed (41 steps). Same 0.24° grid points, drifters, starts, leads and region
(17–63°N, 83–3°W) as before. Only the sampling differs, so the tracks can be compared case by case.

**Main number.** At 72 h, the median over cases of (error 6-hourly − error 3-hourly) for changing
currents, with a 95% interval from 10 000 resamples of drifters. Sampling matters only if the
interval excludes zero. The gains over frozen currents and over staying put are then repeated
with 3-hourly currents.

**Check.** The 6-hourly half must reproduce the published result, because it samples the same
model.
