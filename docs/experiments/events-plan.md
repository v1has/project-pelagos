# Plan: three tests on real events

Written on 27 December 2026, before any score below was computed. What was seen so far: the fields and value lists of the files, not where or when anything happened.
Changes after that are listed at the end, with the reason. Nothing is tuned on any of these.

## C. Which coast was oiled? Deepwater Horizon, shoreline surveys (SCAT)

NOAA NCEI accession 0163818: teams walked the shore and wrote down oil or no oil, by date. Never used here before. The spill has been used, so this is **retrospective**; the observations are new to us.

* **Places:** cells of 0.1°, about 10 km, with at least one survey from 8 May to 31 July 2010 (both dated layers).
* **Oiled:** at least one survey in that time with oil on the surface of the shore, *Light*, *Moderate* or *Heavy*. *Very light*, tar balls only and no oil count as not oiled.
* **Model:** the runs already made (`data/oil/runs`), 52 starts, 17 May to mid-July, 72 h each, unchanged: Adrift O-A, OpenOil O-C, PyGNOME O-C. Exposure of a place: particles that ended on land within 15 km of it, over all starts.
* **What has to be beaten:** (a) nearness to the well; (b) *staying put*: on how many of the start days the outline seen from space came within 15 km of the place.
* **Score:** AUC: how often an oiled place gets a higher value than one not oiled. 0.5 is chance.
* **Question C1:** is Adrift's AUC higher than that of nearness to the well? **C2:** higher than staying put? 97.5 % intervals each, from drawing blocks of 0.5° of longitude, since neighbouring places share their fate. "Yes" only if above zero.

## N. Four slicks at sea, NORSE2015

DOI 10.18710/OXBB8M, CC0. Four oils let go in the North Sea on 10 June 2015, outlined from an aircraft's radar for eight hours; four buoys for up to six days. **Independent.**

* From the outline of about 05:47 UTC to every later one: distance between the middle of the outline and that of the model. Reported at the last outline.
* Adrift as published: HYCOM 1/12° current (no tides), ERA5 wind, 3 % of the wind for oil and 1 % for buoys. Beside it: staying put; wind only; current only.
* Four slicks a kilometre apart on one day are one case. **No verdict, no interval:** a look at whether the model is of use at this scale at all.

## T. When did the wave arrive? Tōhoku 2011 and Sumatra 2004

NCEI/WDS Global Historical Tsunami Database: arrival times at tide gauges and other places. **Independent.**

* **Model:** first arrival with the speed of a long wave, √(g·depth), over SRTM15+ at 6 arc-minutes. Nothing else: no wave height.
* **Source:** 2011: the epicentre of USGS. 2004: a line along the rupture, 3.3° N 95.9° E – 6° N 94.3° E – 9° N 92.6° E – 13.5° N 92.9° E, all at once.
* **Places:** records with a travel time, not marked doubtful, at least 500 km from the source, with water in the model within 30 km. One value for each place of 0.25°: the median.
* **What has to be beaten:** a straight way at one speed, that of 4000 m of water, 198 m/s.
* **Question T1 (2011) and T2 (2004):** is the median error, in percent of the travel time, smaller than with one speed? 97.5 % intervals from drawing blocks of 10° by 10°. **Good enough to show a visitor** if, besides, the median error is at most 5 %.

## What follows from it

A capability is proposed for the showcase only as far as its test carries it. Where a simple baseline does as well, the page has to say so, or not show the model as knowing more.

## Added after test C, before running it

The runs of test C start from outlines seen from space. A visitor's own spill has none. So:

**C3.** Oil let go **only at the well**, one particle after another from 17 May to 13 July 2010, followed until it lands, leaves the data or 16 July comes. Adrift, 1/25° currents, 3 % of the wind, nothing else changed;
exposure and score as in C. Is its AUC higher than nearness to the well? 95 % interval, "yes" only above zero. The oil before 17 May is missing from it, because the currents fetched begin there. Retrospective.
