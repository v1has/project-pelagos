# Results: three things that reach a shore

28 December 2026, branch `exp/planetary-lab`. The rules were written first: [arrivals-plan.md](arrivals-plan.md). Numbers: `arrivals-wave.json`, `arrivals-wave-page.json`, `arrivals-spills.json`.

| | Asked | Came out | |
|---|---|---|---|
| W1 | height of the 2011 wave within a factor 1.35 (median), 80 % of buoys within 2 | **1.33, and 91 %** of 33 buoys | passed, narrowly |
| W2 | better than a ring that knows no sea floor | 1.33 against 1.39; difference of the logarithms −0.044, 95 % −0.348 to 0.094 | **not shown** |
| W3 | first crest within 3 % of the travel time | **2.25 %** | passed |
| W4 | the page's solver equal to Python's: heights 5 %, times 2 minutes | heights within 2.7 % (median 0.7 %); one buoy of 35 is 46 minutes off | **missed by one buoy** |
| O1 | oil: closer than saying it stays put, nine spills | **10.8 km farther** off, 95 % 1.3 to 22.1; closer at 4 of 9 | **failed** |
| L | totals equal to the agencies' | closures within 1.02 % of NOAA's table; birds and turtles: see below | partly checked |
| S | what is wet stays wet as the sea goes up | at most 0.28 % exceptions in one step | passed |

## W. The wave

Source from USGS, made from earthquake waves alone. 35 buoys had a usable record; two were left out by the rules (54401, 55013), 33 scored. Computed over seen, median: 0.97, so no lean to either side.

* **W2 matters most.** The picture in the page shows beams, drawn by the sea floor. The physics says so and the buoys do not contradict it, but 33 buoys cannot tell the model from a plain ring *that was fitted to the other buoys*. The page says this where it shows the beams.
* **Smaller cells.** At 0.1° W1 is 1.24, W3 2.05 %, W2 still not shown (−0.116, −0.431 to 0.012). Heights at the buoys change by 14 % in the median and 39 % at most, so the 0.2° cells of the page are not fine enough for the height to be final.
* **The one buoy of W4** (46411): two crests of almost equal height; one solver calls the first, the other the second "the first above half". The rule was not changed afterwards.
* **The worst buoy** (55012) felt 62 cm, computed 3 cm. It was kept. We do not know the reason.
* **What the page therefore says:** hours, heights in the open ocean, and a buoy's record beside the computed one. For coasts it shows only heights measured by people there (NCEI). A wave started somewhere else is called a thought experiment.

## O. Oil on nine spills

Outlines from satellites, 2019 to 2022, 49 pairs 12 to 84 hours apart, nine spills. HYCOM had no data for two more pairs (Qatar, 2 November 2020; Syria, 7 September 2021).

* The model as shipped ends **farther** from the later outline than the first outline itself: +10.8 km, 95 % 1.3 to 22.1. The median angle between where it says and where the oil went is 67°, a guess has 90°. Overlap is worse too (−0.056).
* First run, 48 pairs: +10.8 km (1.3 to 22.1). One more pair arrived after a repeated download; the result did not change.
* Without natural seeps, which keep running at one place: +4.3 km (−2.2 to 14.4), seven spills. By the plan too few for a verdict.
* **Why this is not "models fail".** Several of these sources kept running, which favours staying put; the rule said so beforehand. An outline is not all the oil. Analyses at 1/12° do not place single eddies. NOAA's own forecasts are corrected daily by people who fly over the spill; ours are not.
* Wind alone was often nearer. That was a look, not a test, and nothing was changed because of it. It would need new spills to find out.

**What the page therefore does:** 72 hours from anywhere is kept, because it was asked for and because it teaches something true: *the same place, twelve hours later, may end elsewhere*. It answers with "so many times out of 14", never with one coast. It says beside the result
that the model did no better than staying put on nine real spills, that it takes no oil away, and that two established models keep 64 and 41 of 100 parts after three days ([oil-models-results.md](oil-models-results.md)).
A small count is no promise of safety: all 14 starts share one January.

## L. What was found in 2010

| | in the records | on the map |
|---|---|---|
| Birds collected dead, US Fish and Wildlife Service | 5 811 with a day and place, 24 without. Oil seen on 1 501, none on 3 699, not said for 611 | dots, orange where oil was seen |
| Turtles, NOAA, to 19 October 2010 | 1 066: 546 dead, 520 alive | same |
| Dolphins and whales | 98, all dead | same |
| Waters closed to fishing | 37 outlines, largest 2 June: 229 270 km² | outline by day |

* **An error found here, and corrected.** From August on, some of NOAA's closure files also hold the waters *opened again* that day. The first version drew both, up to 11 000 square miles too much. Now only shapes that add up to NOAA's printed table are drawn; a test compares all 33 days with a printed area. The file of 2 May has no degrees and is left out.
* **Not fully checked.** The wildlife report of January 2011 counts 6 124 birds collected dead. This set, made later for the damage assessment, has 5 835 (5 % fewer) and we found no explanation, so the 2 % rule is **not met** for birds. The page names its set. The official end reports could not be read from their archive.
* *Found* is not *killed*. The Trustees estimate 51 600 to 84 500 birds killed. The page shows both numbers.

## S. The sea itself

NOAA's maps at 21 heights (0 to 10 feet, every half foot) for five towns. Nothing between them is estimated; the older room did that.

| Land under water in NOAA's maps | 3 ft | 6 ft | 10 ft |
|---|---|---|---|
| Norfolk | 4.9 % | 13.8 % | 40.9 % |
| New Orleans | 5.4 % | 6.6 % | 7.2 % |
| Miami | 11.3 % | 35.3 % | 73.4 % |
| Honolulu | 1.0 % | 6.0 % | 11.7 % |
| New York | 1.0 % | 7.0 % | 15.5 % |

* Percent of the land *in the picture*. The pictures differ in size and in what they show, so towns must not be ranked by this table. New Orleans stays dry behind its walls because the map takes the walls as they stand. It says nothing about a storm or a pump that fails.
* Against the three maps kept from the earlier room (Norfolk), 0.05 to 0.12 % of points differ: NOAA has renewed its map since.
* **Tide gauges of the world:** 828 trends read, 492 kept (at least 30 years, reaching 2015, standard error at most 1 mm a year). 417 rise, 75 fall. They are relative to the ground and not corrected for its movement; PSMSL asks not to use them for planning, and the page repeats that.
  The gauges stand where harbours were, mostly in the north: this is no mean of the ocean.

## Checks

28 December: 163 browser tests and 391 Python tests pass (1 skipped); the three stories and the rooms were walked at six window sizes, the old page at three and at twelve phone settings, with failures and offline. All in one headless Chrome on one laptop. Not tried: Firefox, Safari, a phone in the hand, a person.

## Looked at and not built

* **Flooding by a tsunami.** Needs the shape of every bay and street, and a different set of equations. Nothing in the page hints at it.
* **Sea-level rise outside the United States at street level.** Free world-wide heights are good to about 2 m; the question is about steps of 15 cm. The gauges stand in for it.
* **Fitting the oil model on 2010, or changing wind drift to what did better on the nine spills.** Both would use up the test.
* **Ageing of oil in the page.** Two established models disagree by half; showing one number would hide that.
* **July buoys.** The second test of drift needs ERA5 for July 2022, a large download, not made here.
