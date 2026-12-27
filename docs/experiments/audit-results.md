# Was our test of the oil models sound? An audit

27 December 2026. Rules: [audit-plan.md](audit-plan.md), fixed before scoring, with two additions (D3 and I) that are marked there and were also fixed before they were run.
Earlier results are kept as they were. Tools: [research/audit](../../research/audit/README.md). Numbers: `audit-*.json` beside this file.

## In short

**The sentence "established oil models do not beat staying put" should not be used. It is not shown either way.**

* What stands: on the 2010 outlines, by our score, no model came out measurably ahead of an outline that stays where it is. That includes **NOAA's own forecasts of 2010**, made with other currents and by other people.
* What does not follow: that the models are at fault. The 2010 outlines could not even tell our currents from currents a hundredth as strong. By the rule set beforehand (at least four of five spoiled inputs must be caught; **three were**) they lack the power for this question.
* No error in the engines, the inputs or the arithmetic explains the result. We found one mistake in the arithmetic, with no measurable effect.
* The best-supported explanation is **wrong currents, shared by all three engines**. Our currents put NOAA's drifters of that summer 53 km off after 72 h (42 km near the spill). Made-up truths show that currents wrong by 40 km take away nearly all of a perfect model's lead: 0.49 falls to 0.04.
* So your suspicion was right: that the engines agree says nothing about whether they are right. They share the currents.

## What was tested, and what came out

| | Test | Result |
|---|---|---|
| **A1** | HYCOM fetched by a second route (NetCDF subset service), five times | same to 0.0003 m/s; hours, depth (0 m), scale and north–south right. **Passed** |
| **A2** | ERA5 against 7 buoys, 9037 readings | correlation 0.92, best with the clock as it is; every swap, turn and flip is much worse. **Passed** (not independent: ERA5 takes in buoys) |
| **A2** | HYCOM against 28 NOAA drifters, 1673 readings | correlation 0.73, best with the clock as it is; every spoiled version is near or below 0. **Passed**. The difference is still 0.37 m/s rms |
| **A3** | Wind and currents recorded in the published run of Hole et al. | July wind: correlation 0.98, same clock. Currents: 0.47 (another ocean model, so no pass or fail) |
| **A4** | Coast: currents carried 12 km into land, then zero | 0.9 % of particle positions touch a made-up value; fewer than 1 in 20 000 a zero. Leaving it out, or carrying it everywhere, moves a particle by 0.02 km on average and the score by 0.000 |
| **A5** | Our OpenOil reader against OpenDrift's own | **A mistake found.** See below |
| **B** | Steps of 60, 30, 15 and 5 minutes | Adrift: the median overlap moves by at most 0.002. PyGNOME and OpenOil, six days: single scores move by up to 0.018, about what other random numbers do |
| **B** | 1000, 4000, 16 000 particles; cells of 0.025, 0.05, 0.1° | 16 000 gains 0.007 over 4000. 1000 is too few (−0.025). Cells of 0.1° give 0.015 more, just over our limit of 0.01 |
| **C1** | Particles that do not move, through the same score | 0.254, the outline itself 0.249. **The baseline was fair.** Models minus the unmoving particles: −0.032 to −0.036, every interval below zero |
| **C2** | Other ways to draw a footprint | Every cell with a particle: gap −0.003 to −0.027, no longer clear of zero against the outline. Half the first density: −0.066 to −0.075. Traced backwards: −0.062. **No way of drawing puts a model ahead** |
| **D1** | Made-up truth, then wrong hours and missing pieces | a right model with right currents wins by 0.45; with 12 h of error and half the slick unseen still by 0.13. **The score can see a good model** |
| **D2** | Spoiled inputs on the real outlines | caught: current turned round, u and v swapped, ten days off. **Not caught: wind turned round (+0.032 [−0.008, 0.051]) and currents a hundredth as strong (−0.042 [−0.071, 0.002], which scores *better*)** |
| **D3** | A truth made with wrong currents | same particle 11, 21, 40 km apart after 72 h: lead of the model 0.28, 0.17, **0.04** |
| **E** | Transport, place, area, shape one by one | below |
| **F** | Only outlines whose images and hours are known | 3 pairs near 72 h and 2 near 24 h: too few. Adrift was behind in all five |
| **G** | NOAA's forecasts of 2010, 46 days | 72 h: 0.264 against 0.239 for staying put, +0.036 [−0.010, 0.093]. 24 h: −0.011 [−0.064, 0.027] |
| **H** | The published run of Hole et al. | explained to 0.002 m/s and run again; below |
| **I** | The release | no well oil: −0.008; three times as much: 0.000; every particle alike instead of by mass: 0.000 |

### The qualities one by one, after 72 h

| | Staying put | Adrift | PyGNOME O-C | OpenOil O-C |
|---|---|---|---|---|
| Transport: drifters of 2010, km off (129 cases) | 64.1 | **53.3** (16 km better [3, 27]) | same currents | same currents |
| The same north of 27° N (51 cases) | 44.9 | 41.7 (4 km better [−20, 19]) | | |
| Middle of the slick: error against staying put, km | – | +5.9 [−8.8, 11.9] | −5.9 [−12.5, 4.0] | −7.1 [−12.4, 5.2] |
| Its movement north–south, correlation | – | **0.80** | 0.78 | 0.78 |
| Its movement east–west, correlation | – | 0.48 | 0.46 | 0.39 |
| Shape alone, middles laid on each other | **0.250** | −0.026 [−0.067, −0.006] | −0.035 | −0.048 |
| Area | the seen area is 0.43 to 1.81 times that of three days before (middle 80 %) | held fixed by the score | held fixed | held fixed |
| Coast (surveys, [events-results.md](events-results.md)) | **0.867** | 0.836 | 0.797 | 0.847 |

* **The models do know something.** The middle of the slick moves north and south when they say so (0.8). They are wrong by enough elsewhere to lose it in the overlap.
* **Area is the loudest thing in the outlines and no model here is allowed to answer it.** The seen area often halves or nearly doubles in three days, at least partly because other images were taken.
* **Concentration cannot be checked.** The outlines say oil or no oil.

## What we found, by kind

### Confirmed mistakes

| | Effect |
|---|---|
| Our OpenOil reader took the grid spacing from the first gap, which HYCOM stores rounded. Places drifted by up to **0.8 km** in the deep file and 0.2 km in the 1/100° surface; the main 1/25° file of 2010 had none | none measurable: scores move by at most 0.012 (15 minutes instead of an hour: 0.015). Repaired; now within 0.0001 m/s of OpenDrift's reader. The same error, up to 0.6 km, sat in the 1/25° file used for GLAD |
| We took every outline to be a picture at 18 UTC. Of 45 days with an outline only 24 can be traced to their images; their mean hours run from 4 to 24 UTC and **only 10 lie within three hours of 18 UTC** | alone it costs a right model about half its lead (12 h off: 0.45 → 0.21). It cannot explain all of the result |
| We wrote that no model beat staying put as if that were about the models | withdrawn, here and in the other texts |

### Approximations (known, measured, not to blame)

Currents carried over the coast; all well oil put on the surface at the well (in the published run it came up within 6 h for half and 18 to 36 h for nine in ten, 7 to 8 km from the well at the median and 20 to 30 km at the 90 % mark); slick oil starts fresh and equally thick; an hour's step; ERA5 and a reanalysis instead of forecasts.
The rising of the oil is the one of these we did not run through our own score.

### Limits of the evaluation

* The outlines are pieces: each day shows what its satellites happened to cross. Without the edges of the images "no oil" and "not looked at" cannot be told apart. The archive folder for them turned out empty at the level we read.
* Neighbouring days overlap in time and weather: 48 starts are about ten independent cases, of one spill.
* A footprint of fixed area cannot be right on days when the seen area halves.
* Overlap punishes a shape that is right but 30 km off exactly as hard as one that is wrong.

### Open questions

* **How much is currents, how much is the outlines?** Both are each enough to remove most of a lead. We can show that, not divide the blame. A spill with tracked currents would settle it.
* Whether better currents rescue the model on oil. Averaged finer currents did better on drifters in 2012 and 2016, not clearly.
* Whether NOAA's lead over Adrift (Adrift minus NOAA −0.071 [−0.131, −0.018]) is skill or size: NOAA's areas are 1.8 times the seen ones, and drawing Adrift wider gains it 0.02 as well.
* Mapping river fronts, droplet sizes and dispersants: not tested.

**Supported by evidence:** wrong currents are present and large enough; hours and gaps cost about half; the outlines cannot catch two of five spoiled inputs.
**Speculation:** that currents are *the* cause; that river fronts or rising oil would close the gap; that images missing the slick's edge favour staying put.
**Ruled out, as far as we can see:** units, scaling, clocks, swapped axes, depth, filling at the coast, step size, too few particles, an unfair baseline, the way of drawing the footprint, the amount of well oil.

## The published run

[Hole et al. (2019)](https://doi.org/10.3390/jmse7100329) left the output of two runs in the open: 107 730 and 146 200 particles, every six hours, with the forcing each one met.

* **Taken apart:** every step on the surface is the current times 1.000 plus the wind times 0.030, with 0.001 to 0.002 m/s left over. So these files moved by 3 % of the wind in steps of six hours. The paper describes 2 % and Stokes drift; the files hold no Stokes drift.
* **The archived May run has no wind.** Its recorded wind averages 0.000 m/s with a spread of exactly 0.100 and no likeness between neighbours: that is the random "wind uncertainty" of 0.1 on a wind of zero. ERA5 had about 3.6 m/s there. We cannot say whether the figures in the paper came from this file.
* **Run again** in OpenOil 1.14 from their start, on the currents their particles recorded, seven days: after 72 h the middle of our slick is **1.3 km** from theirs, with particles having gone 43 km. By the rule set beforehand (a tenth of the distance gone) it is reproduced. Single particles end 18 km apart, because their run adds random noise, and the two slicks overlap by 0.55. The middle itself moved only 5 km, so this is a weaker test than it sounds.

This reproduces the arithmetic of the published run. It does not reproduce its forcing: the ocean model of the paper is not in the archive.

## What changes for Pelagos

1. Say: *"On the 2010 spill neither our model nor NOAA's forecasts could be shown to beat an outline that stays put. The satellite outlines are too patchy to say why."* Not: "the models fail".
2. Do not tune anything against these outlines. They reward currents a hundredth as strong.
3. The oil of 2010 can be shown with its images and their hours, not as one outline a day at 18 UTC.
4. For drift, drifters are the test that works: there the model was better than staying put.
