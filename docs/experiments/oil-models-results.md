# Adrift, PyGNOME and OpenOil on the same oil: results

27 December 2026. Rules fixed beforehand in [oil-models-plan.md](oil-models-plan.md); steps to repeat it in [research/oil/README.md](../../research/oil/README.md).
The real packages were installed and run: PyGNOME 1.1.23 and OpenDrift/OpenOil 1.14.13. Nothing of the site was changed for this.

> **Read with the [audit](audit-results.md) of the same day.** The numbers below stand. The reading "the models do not beat staying put" does not: the outlines of 2010 are too patchy to tell a good model from a poor one,
> and wrong currents, which all three engines share, are enough to explain the result. One mistake was found and repaired in our OpenOil reader; it moved scores by 0.012 at most.

## In short

1. **Given the same currents and wind, the three engines are the same.** After 72 h the same particle is about half a kilometre apart in two of them.
2. **No model beat an outline that stays where it is** on the oil of 2010. That includes OpenOil with 1/100° currents, waves, mixing and weathering.
3. **Neither OpenOil nor PyGNOME was measurably better than Adrift** at saying where the oil goes. Differences below about 0.04 in overlap cannot be seen with 48 days of one spill.
4. **The currents matter more than the engine**, but even that was not settled: on two sets of drifters the finer model came closer, and no interval was clear of zero.
5. **What the established models add is the fate of the oil**: how much evaporates and mixes in. Adrift has none of that. PyGNOME's answer for three crude oils fits in 2 kB.

**Recommendation: keep Adrift for the drift, and take the ageing of the oil from NOAA's PyGNOME and ADIOS, computed beforehand.** Use OpenOil offline, as a second opinion.

![Differences to staying put](oil-models.png)

## What kind of test each one is

| Test | Kind |
|---|---|
| O, P: the oil of 2010 | **Retrospective.** This spill was used before, by us and by Hole et al. Nothing was tuned here, but it is one spill |
| G: GLAD drifters, 2012 | **Independent** for the 1/25° against 1/100° question, fixed before scoring |
| L: LASER drifters, 2016 | **Independent**, fixed before the data were fetched |

All use reanalyses: currents and wind worked out afterwards, with observations. A forecast would do worse. Drifters test the water movement, not oil.

## Can our data be fed to them?

Yes. HYCOM GOMu 1/25° and ERA5, as Pelagos already fetches them, go into both packages through their own NetCDF readers once written with standard names (`forcing.py`).
The NESDIS outlines give the start and the score. Also free, and added: HYCOM-TSIS 1/100°, ERA5 waves and Stokes drift, temperature and salinity.

## The oil of 2010

48 starts, 72 h. Overlap is shared area over joint area. "Against staying put" is the paired difference with its 95 % interval; below zero is worse.

| | Overlap | Against staying put | Days better, of 48 | FSS, 25 km | Middles apart, km |
|---|---|---|---|---|---|
| **Staying put** | **0.249** | | | 0.604 | 40.4 |
| *Same conditions, 1/25°* | | | | | |
| Adrift | 0.198 | −0.033 [−0.067, −0.011] | 14 | 0.545 | 39.0 |
| PyGNOME | 0.206 | −0.035 [−0.068, −0.008] | 14 | 0.543 | 38.8 |
| OpenOil | 0.204 | −0.036 [−0.069, −0.010] | 14 | 0.544 | 38.9 |
| *Their own oil physics, 1/25°* | | | | | |
| PyGNOME | 0.199 | −0.041 [−0.067, −0.007] | 13 | 0.557 | 31.8 |
| OpenOil | 0.194 | −0.039 [−0.072, −0.001] | 16 | 0.556 | 33.6 |
| *The same, 1/100° currents* | | | | | |
| Adrift | 0.204 | −0.028 [−0.064, −0.017] | 11 | 0.527 | 32.5 |
| PyGNOME | 0.194 | −0.034 [−0.065, −0.018] | 10 | 0.504 | 34.6 |
| OpenOil | 0.186 | −0.042 [−0.072, −0.014] | 11 | 0.520 | 28.6 |

The order is the same after 24 h (0.391 against 0.32 to 0.33) and 48 h (0.288 against 0.24 to 0.25). The middle of the slick came closer in several cases, but none of those intervals is clear of zero.

**The three fixed questions** (98.3 % intervals):

| | Difference in overlap | |
|---|---|---|
| OpenOil at its best against staying put | −0.042 [−0.077, −0.012] | **worse** |
| OpenOil at its best against Adrift as published | +0.010 [−0.027, +0.050] | no difference shown |
| PyGNOME at its best against Adrift as published | +0.005 [−0.030, +0.045] | no difference shown |

"At its best" means with the best inputs, not the best score. "No difference shown" is not "the same".

### One thing at a time, from the full OpenOil run

Paired difference in overlap at 72 h to the full run. Looks, not verdicts.

| Changed | Overlap | Middles, km |
|---|---|---|
| No Stokes drift | +0.002 [+0.000, +0.009] | −1.2 [−4.7, +1.4] |
| 3 % wind in place of waves and 2 % | +0.000 [−0.002, +0.003] | +0.7 [+0.0, +1.8] |
| No mixing into the water | −0.001 [−0.007, +0.003] | +0.7 [−0.3, +1.4] |
| No evaporation, dispersion or emulsion | +0.001 [−0.004, +0.009] | +2.1 [−1.6, +3.8] |
| No new oil from the well | −0.009 [−0.017, −0.002] | +0.8 [−0.2, +3.5] |
| 1.74 times the new oil, as in the paper | +0.000 [+0.000, +0.000] | +0.0 [+0.0, +0.0] |
| Heavy fuel oil in place of light crude | −0.001 [−0.004, +0.001] | +0.4 [−0.0, +1.0] |
| Random walk of 10 m²/s added | +0.005 [+0.001, +0.009] | +0.1 [−1.5, +1.0] |

**Nothing moves the score by as much as 0.01**, while the distance to staying put is 0.04. New oil from the well helps a little, and so does more random walk; with eight intervals looked at, one or two clear of zero mean little.
More oil from the well changes nothing in the usual day because the score ranks cells, and those near the well were counted already.

### Why staying put is hard to beat

The well kept feeding the same place, and the outline is drawn by people from satellite pictures that see different parts of the slick from day to day.
An outline of yesterday carries both; a model carries neither. This is our reading, not something measured here. We found no published comparison of this spill with staying put.

## The published simulation

Hole et al. (2019) made their output [public](https://doi.org/10.7266/n7-11g0-cq20). Scored the same way, two cases, so no statistics:

| Overlap after | 30 h | 54 h | 78 h | 102 h | 126 h | 150 h | 174 h |
|---|---|---|---|---|---|---|---|
| **May:** staying put | 0.267 | 0.469 | 0.386 | 0.487 | 0.455 | | |
| published OpenOil | 0.272 | 0.422 | 0.392 | 0.454 | 0.444 | | |
| Adrift | 0.280 | 0.371 | 0.337 | 0.327 | 0.289 | | |
| OpenOil run here | 0.274 | 0.342 | 0.278 | 0.293 | 0.254 | | |
| **July:** staying put | 0.187 | 0.105 | 0.125 | 0.119 | 0.109 | 0.142 | 0.075 |
| published OpenOil | 0.185 | 0.070 | 0.080 | 0.092 | 0.093 | 0.105 | 0.089 |
| Adrift | 0.197 | 0.061 | 0.065 | 0.072 | 0.081 | 0.075 | 0.055 |
| OpenOil run here | 0.186 | 0.056 | 0.057 | 0.087 | 0.111 | 0.118 | 0.089 |

* In May, from the second day on, the published run keeps its overlap better than ours or Adrift, and is about level with staying put. In July it is mostly below.
* The run here has other currents (1/100° HYCOM-TSIS) and puts the new oil in at the surface. It is not a reproduction.
* **The two reference files in the archive do not match the wind drift the paper describes** (2 % and Stokes drift). The movement in the May file follows the current alone; that in the July file fits about 3.1 % of
  the wind. Both hold no Stokes drift. This is about the archived files `shape_Reference_May20.nc` and `shape_Reference_July2.nc` only. The authors' figures may come from others; it would be worth asking them.
* The study's own subject, fronts of the river and droplet size, is not tested by any of this.

## Drifters

Median distance from the real place after 72 h, km.

| | GLAD 2012 (294 drifters, 4731 cases) | LASER 2016 (737 drifters, 8011 cases) |
|---|---|---|
| Staying put | 47.3 | 42.6 |
| 1/25° currents | 50.8 | not run |
| 1/100° currents | 44.1 | 40.8 (every eighth point) |
| 1/100° model averaged to 0.48° | 38.8, a look | **35.5** |
| 1 % of the wind, no currents | not run | 39.3 |

| Fixed question | Difference, km | |
|---|---|---|
| G: 1/100° against 1/25° | −6.7 [−12.5, +0.4], 95 % | not shown |
| L1: averaged to 0.48° against staying put | −7.2 [−21.9, +2.2], 97.5 % | not shown |
| L2: averaged to 0.48° against every eighth point | −5.3 [−8.9, +1.1], 97.5 % | not shown |

* Both sets lean the same way, and neither settles it: 20 starts are few, since drifters let go together move together.
* **A coarser film of a finer model did no worse.** Eddies a model puts in the wrong place cost more than leaving them out. That would suit Pelagos, whose currents are on a 0.48° grid already.
* **Drifters that had lost their drogue** ride higher, nearer to how oil moves. On the 3906 such cases of LASER the averaged currents came to 33.5 km against 50.5 for staying put: −17.0 [−31.3, −9.6].
  That is the clearest gain here, but it was a look beside the test, so it is a question for the next set and not a result.
* Adrift, PyGNOME and OpenDrift again gave the same distances to within 0.5 km. Stokes drift or 1 % wind made no measurable difference on GLAD.

## How much oil is left

Median over 52 starts, 72 h, *Light Louisianna Sweet* of the ADIOS database, for the oil in the first outline:

| | Left | Range over the starts |
|---|---|---|
| PyGNOME | 64 % | 62 to 65 % |
| OpenOil | 41 % | 4 to 53 % |

OpenOil has 47 % evaporated and 14 % mixed into the water. **Two established models, the same oil and the same weather, and they are more than 20 points apart.** Nothing here can say which is right. One number without the other would be false precision.

### A table small enough for a page

`ageing.py` runs PyGNOME for 4 oils, 11 steady winds and 3 temperatures, and a page reads the ageing along each path from the table. Checked on 48 real wind histories the table had not seen:

| | |
|---|---|
| Size | 2 kB |
| Usual error in the share afloat after 72 h | 1.6 points of 100 |
| Largest: light crude, medium crude, heavy fuel oil | 5.6, 3.3, 2.3 points |
| Largest: diesel | **34 points. It fails; leave diesel out** |

These are errors against PyGNOME, not against real oil. The table is for 1000 m³ let go at once. **The amount matters**: for the light crude at 8 m/s, 43 % is afloat after three days from 10 m³, 62 % from 1000 m³ and 67 % from 100 000 m³.
So the amount needs to be one more side of the table, or one amount has to be stated.

## What it costs

| | Adrift | PyGNOME | OpenOil |
|---|---|---|---|
| Installed | in the page | 0.7 GB | 2.1 GB |
| One 72 h run, 5200 particles, one core | 0.5 s | 2 to 4 s | 3 to 16 s |
| Memory with 1/100° currents | | | 2 to 3 GB |
| Runs in a static page | yes | no | no |
| Licence | MIT | public domain (NOAA), ADIOS CC0 | GPL, version 2 |

All data used are free. Neither package runs in a browser: both are Python with compiled parts and hundreds of packages. Rewriting OpenOil in JavaScript would mean copying GPL code or recreating the
equations, which is what this work was meant to avoid.

**Licence.** PyGNOME and ADIOS put no conditions on Pelagos. OpenOil's *code* should stay out of the site. Its *results* are numbers, and we see nothing in the way of publishing them with credit. That is a reading, not legal advice.

**Hosting.** GitHub Pages allows a site of [1 GB and about 100 GB of traffic a month](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits); the site here is 9.5 MB. Standard GitHub Actions runners are
[free for public repositories](https://docs.github.com/en/billing/concepts/product-billing/github-actions), which this one is, with [6 hours for a job](https://docs.github.com/en/actions/reference/limits). All 52 starts of the
full OpenOil took about 14 minutes of one core. **No workflow was written or tried.** HYCOM's server is the slow part: up to 40 minutes, and it broke off several times.

**Size of a finished run** (`tracks.py`, `weight.py`; three days, every third hour, places to within 60 m north to south, share left and fate):

| | |
|---|---|
| 1200 particles | 70 kB |
| 4000 particles | 220 kB |
| Currents, 8° by 8° around the well, 6-hourly: 0.24°, 0.08°, 0.04° | 0.02, 0.13, 0.36 MB |

## How to bring it into Pelagos

| Step | What | Weight for a visitor | Ready? |
|---|---|---|---|
| 1 | **Adrift stays the live engine.** Anywhere, any day, at once | none | yes |
| 2 | **Oil that ages.** PyGNOME's table, read along each path: particles fade as oil evaporates and mixes in. Light, medium and heavy, one more side for the amount. Named "worked out with NOAA's PyGNOME, not measured" | a few kB | prototype passes for three oils; needs the amount, the browser part and a test against Python |
| 3 | **Three models, one spill.** For one or two days of 2010: Adrift, PyGNOME and OpenOil beside the outline observed, played from files | about 70 kB each | format measured; needs a script and a view |
| 4 | **Better currents for the Gulf only,** from the 1/100° model averaged to 0.48° | as now | not yet: the gain is not shown, and this model covers only the Gulf and past years |
| 5 | A manual workflow that rebuilds 2 and 3 with fixed versions, checks them and hands over the files | none | not started |

Steps 2 and 3 follow what Pelagos does with GraphCast and HYCOM: the heavy model runs elsewhere, the page carries its result, and the source is named.

**Not recommended:** a server; Python in the browser; a JavaScript copy of OpenOil; replacing Adrift; or calling any of this a forecast.

## Limits

* One spill, 48 days that depend on each other, and outlines that are themselves uncertain.
* Oil goes in at the surface. Rise from the well, droplet sizes and the river's fronts are not in it.
* Currents under the surface only to 30 m. No tides. No landfall was compared with a real one.
* OpenOil had no sea floor; a few particles in its runs sank past it. Few enough not to move the scores.
* Neither model's oil budget was checked against anything observed.
* The finer currents were taken at every second point (0.02°) and every third hour.
* `pelagos.ocean` does not try again when HYCOM breaks off in the middle of an answer. `fetch.py` here does; the same would help there.

## What would settle it

More spills with outlines on several days, and more independent starts of drifters. More engines would not.
