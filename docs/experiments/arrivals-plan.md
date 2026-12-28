# Plan: three things that reach a shore

Written on 28 December 2026, **before any score below was computed**. Seen so far: names, sizes and columns of the files, and the results of
[events-plan.md](events-plan.md) and the [audit](audit-results.md). Changes made later are listed at the end with the reason. Nothing is tuned on any test.

A wave comes in hours, oil in days, the sea itself in decades. A visitor may see a model only as far as its test here carries it.

## W. The wave of 11 March 2011 in the open ocean

Until now Pelagos had arrival times only (3.4 % off). New: how *high* the wave was, out where it can be known without the shape of every bay.

* **Source:** the finite-fault solution of USGS, made from earthquake waves alone. It has not seen a single tsunami record, so the buoys are an **independent** test. Seafloor moved after Okada (1985), all at once; water follows it.
* **Model:** the linear long-wave equations on the turning sphere, depth from SRTM15+. No breaking, no flooding, no friction. Walls at the coast.
* **Seen:** pressure at the sea floor, DART buoys, tides already taken out by NCEI. From the computed first arrival minus 30 minutes to plus 3 hours. *Height* is the highest crest in that window; *arrival* the time of that first crest: the first local maximum of at least half the window's highest.
* **Left out beforehand:** records with fewer than one reading a minute in the first two hours of the window, or with a gap over 10 minutes there.
* **W1, height:** the median factor between computed and seen (always written as 1 or more) is **at most 1.35, and at least 80 % of buoys are within a factor of 2**.
* **W2, better than knowing nothing about the sea floor:** the baseline is a ring that spreads evenly over a sphere, height falling as 1/√sin(distance), its one free number fitted to the *other* buoys (each buoy left out in turn). The model's median |ln factor| must be smaller, 95 % interval from drawing buoys again.
  The baseline is given the observations, the model is not.
* **W3, time:** median error of the first crest at most 3 % of the travel time.
* **W4, the page's own solver:** the same heights as Python at every buoy within 5 %, and times within 2 minutes, in headless Chrome.
* **Numerics first:** Okada against the check values printed in his paper, and against USGS' own displacement file; still water stays still; volume is kept; a wave over an even depth travels at √(g·h); 0.2° against 0.1° cells.

**If W1 fails**, the page may show when, not how high. **Whatever comes out:** nothing is said about the height at a coast or about flooding. A source moved elsewhere is a thought experiment.

## O. Oil: a second spill, a third, a fourth

The audit ended with "more spills would settle it, more engines would not". The iMAGINE set (Zenodo 11354663) has outlines from satellites, 2019 to 2022, many spills.

* **Cases:** every pair of outlines of the same spill 12 to 84 hours apart, both of at least 1 km², at sea. What makes "the same spill" is taken from the names in the set; where they do not say, the case is dropped. Pairs of one spill are one case for the statistics.
* **Model:** Adrift as shipped. HYCOM GOFS 3.1 analysis at 1/12°, ERA5 or its closest open source, 3 % of the wind for oil. Nothing fitted.
* **What has to be beaten:** staying put.
* **Score:** distance between middles, and overlap as before. **O1:** is the middle closer than staying put? By spill, 95 % interval from drawing spills again. Fewer than 8 spills: reported as a look, no verdict.
* These outlines are CC BY-NC: numbers are published, the outlines stay out of the page.

## L. What was found in 2010

No model. Records of what people picked up or counted, each with its day and place: birds (US Fish and Wildlife Service), turtles and dolphins (NOAA), waters closed to fishing (NOAA).

* Shown only as **found**, never as killed by oil: the records say whether oil was seen on the animal, and animals die without a spill too. The page gives both numbers.
* Records without a day or a place are counted and named, not guessed.
* Totals must agree with those printed by the agencies to within 2 %, or the difference is explained.

## S. The sea itself

* **Maps:** NOAA's sea-level maps at every half foot from 0 to 10. Nothing between two maps is estimated any more; the staff moves in NOAA's steps.
* **Check:** a pixel wet at one level is wet at the next (share of exceptions reported), and connected and unconnected ground stay apart as NOAA draws them.
* **Places** are chosen before their numbers are looked at, to differ in *why* the sea comes: sinking ground, walls and pumps, porous rock, an island, a delta.
* No place outside NOAA's maps gets a street view. The reason is in [adrift-results.md](adrift-results.md#sea-level-rise-looked-at-not-built).

## Changes

*28 December, before any score of W was computed; the files had been read, not compared:*

* The sensor feels the shaking of the ground as well, and what NCEI leaves after the tide still has a slow offset. Both the record and the model are averaged over 2 minutes; the median of the three hours before the window is
  taken from the record; the window never begins earlier than 20 minutes after the earthquake.
* "The computed first arrival" is the moment the model first reaches a tenth of its highest crest at that place within the first 30 hours.
* NCEI's table prints buoy 55023 at 53.58° E, off Madagascar. It stands in the Coral Sea at 153.58° E and is scored there.
* The source file gives the corner of each piece of the fault, not its middle. That was settled by comparison with USGS' own displacement file, not with any buoy.

*28 December, before any score of O was computed; seen by then: hours, places and areas of the outlines (they are how the pairs are found), no model:*

* **The same spill** = same country and same named kind of source in the folder's name (ship, power plant or platform, pipeline, natural seep), outlines no more than 10 days apart in a chain, and middles no farther apart than 1 m/s would carry.
  Outlines of unknown origin (`UO`) are dropped. That leaves nine or ten spills, so a verdict is allowed, but not a strong one.
* **Start:** 400 places spread evenly over the outline. **End:** the mean of the particles still at sea, against the middle (by area) of the later outline. Nothing is added on the way, though several of these sources kept running.
  A running source favours staying put; seeps most of all. So the result is given for all spills and without the seeps.
* **Score of a spill:** the median over its pairs of (km off by the model − km off by staying put); then the mean over spills, 95 % interval from drawing spills again, 10 000 times.
* **Looks, no verdict:** wind alone, current alone, overlap at 0.02° with the area held fixed, and the angle between where the model says it went and where it went.
* Wind: ERA5 through the Open-Meteo archive, hourly, 5 × 5 places half a degree apart. Current: HYCOM GOFS 3.1 (GLBy0.08, expt 93.0), surface, 3-hourly, carried 3 cells into the land as before.
