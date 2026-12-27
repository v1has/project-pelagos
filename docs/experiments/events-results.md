# Three tests on real events: results

27 December 2026. Rules fixed beforehand in [events-plan.md](events-plan.md). Tools in [research/events](../../research/events/README.md); numbers in `events-*.json`.

| | Question | Answer | Kind |
|---|---|---|---|
| **C1** | Does Adrift say better than nearness to the well which coast was oiled? | **Yes**: +0.117 [0.012, 0.215] | retrospective, new observations |
| **C2** | Better than the oil staying where it was seen? | **No**: −0.032 [−0.077, 0.008] | the same |
| **C3** | And from the leaking well alone, without knowing the slick? | **No**: −0.061 [−0.247, 0.102] against nearness | the same |
| **N** | Four slicks and four buoys in the North Sea, hours | **the model fails on the slicks** and is of some use for the buoys | independent, one day |
| **T1** | Arrival of the tsunami of 2011 at 214 places | **Yes**: 3.4 % off at the median | independent |
| **T2** | The same for 2004, 185 places | better than one speed everywhere, but **fails our limit** of 5 % (8.2 %) | independent |

## C. Which coast was oiled, 2010

15 178 surveys on foot ([SCAT, NOAA 0163818](https://accession.nodc.noaa.gov/0163818)), 238 places of about 10 km, 129 of them oiled. The number is the chance that an oiled place ranks above one that was not (0.5 is guessing).

| Near the well | Staying put | Adrift | PyGNOME as made | OpenOil as made | Adrift from the well alone |
|---|---|---|---|---|---|
| 0.72 | **0.87** | 0.84 | 0.80 | 0.85 | 0.66 |

* Adrift reached every oiled place, and also 74 of the 109 that were not oiled. Staying put reached 66 of them. Both say "danger" too often.
* Adrift at 1/20° and at 1/100° coast score the same: a finer coast does not make a better answer here.
* **C3 matters most for Pelagos.** A visitor's spill from one point is this case. Of all runs from the well alone oil needed 17 days to land at the median. So three days from one point is an experiment, not a statement about which coast is in danger.

## N. Oil let go on purpose, North Sea 2015

[NORSE2015](https://doi.org/10.18710/OXBB8M): in 7.5 hours the slicks moved 1.3 to 1.5 km. Adrift moved them 10 to 11 km too far, OpenOil 11 to 13, the current alone 5.
[Röhrs et al. (2018)](https://os.copernicus.org/articles/14/1581/2018/) studied the same day: part of the oil was mixed down and went the other way with the tide-like swing of the water. Our currents have no tides, and our oil floats.
The buoys did better: after 72 h Adrift was 6.5, 23 and 28 km off, having gone 20, 49 and 52.

**So: no claim for hours, for shelf seas with tides, or for oil in wind and waves.**

## T. When did the wave arrive?

A long wave travels at √(g × depth). With the depth of the sea on a 0.1° grid and nothing else, the whole ocean takes about a second on one processor core.

* **2011:** 214 tide gauges and buoys, median error 11 minutes, 3.4 %. With one speed for all: 13.4 %. More than five hours away: 2.5 %. Close to Japan it is about 20 minutes late, because the real source was hundreds of kilometres long and ours is a point.
* **2004:** in the Indian Ocean (51 places) 3.9 %, 12 minutes; elsewhere 17 %, always early. *Looked at afterwards, not in the plan.* Far from the source the recorded time may be the first wave someone could see and not the first to come; that is our reading, not shown.
* No heights and no flooding. Arrival is the easy half.

## Afterwards

* An extra look not in the plan: OpenOil in the North Sea with and without mixing, no difference.
* PyGNOME's status 3 was taken to mean "on land", from what those particles did; the name was not looked up in its source.
