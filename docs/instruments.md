# What each view shows, and what it cannot

One entry per stop of the sounding line, from the top down, then the instruments. The same limits are in the
page under *notes*. The line at the top of the page names the source of what is drawn at that moment. Only
two things here are measured directly: the earthquakes, and the buoys in the lab.

| View | Comes from | Kind | Time |
|---|---|---|---|
| wind | GraphCast_small, run by Pelagos; ERA5 as reference | prediction; reanalysis | 1–11 Jan 2022 |
| touch | ERA5 wind with HYCOM currents, computed by Pelagos | derived | mean of those ten days |
| currents | HYCOM GOFS 3.1 | model analysis and short forecasts | as wind |
| parting | HYCOM currents, computed by Pelagos | derived | 3–6 Jan |
| hills | HYCOM GOFS 3.1 surface elevation | model analysis | 5 Jan, 12 UTC |
| seafloor | SRTM15+ v2.7 | compiled from soundings and satellite gravity | no date |
| release lab, lost at sea | HYCOM currents and ERA5 wind, drift computed by Pelagos | experiment; held against buoys (measured) | 1–11 Jan 2022 |
| the oil of 2010 | NOAA/NESDIS outlines, SCAT surveys, NOAA's forecast maps; HYCOM and ERA5; Pelagos, PyGNOME, OpenOil | seen, forecast of the time, and computed, each named | April–August 2010 |
| level | EGM2008 | gravity model | no date |

## The views

**Wind.** A single ten-day forecast, not a record of what blew. Its error grows with time; compare it with
the reference to see where.

**Touch: where the wind pushes the sea.** Power per area, wind stress times surface current, with the wind
taken relative to the water. Amber: the wind feeds the current. Blue: the current works against it. The two
fields come from separate systems, so this is a diagnostic and not a coupled simulation. No sea ice, waves
or gusts.

**Currents.** Trails follow the flow of one moment, far faster than water moves. They show direction, not
paths over days; dye and the lab do that. The grid is 0.24°, so eddies smaller than about 50 km are missing.

**Parting: where water parts.** The finite-time Lyapunov exponent over 72 hours. Over 232 test drops it
ranked how far dye was drawn out (correlation 0.80). It is not a map of where water collects, and bright
threads are not walls. Motion finer than the grid is missing and would stretch more.

**Hills.** The sea's height above the model's own level, drawn up to 250 000 times too tall. Its zero is a
choice of the model, so only differences mean something. Water moves *along* the slopes because the Earth
turns; near the equator that balance fails.

**Seafloor, and the falling water.** Elevation averaged over 0.2° (22 km), or 0.6° (67 km) on phones, which
rounds off trenches and peaks: the Challenger Deep is about 10 900 m deep, and 10 219 m in the 0.1° grid we started from.
The level falls everywhere at once, so seas that would be cut off drain as well. It is today's seafloor. At
−120 m, about the level 20 000 years ago, the land itself has since risen or sunk in places.

**Level.** The geoid: the surface a still ocean would take. Drawn about 12 000 times too tall. Nothing flows
down its slopes, because by definition it has none.

## The instruments

**Dye.** 2 400 specks (1 000 on phones) carried by the currents with the tested RK4 integrator. No mixing,
sinking, waves or push of the wind on the surface. "Long × wide" is four standard deviations along the
patch's axes. A drop that touches land stops being drawn and is counted. At *hills* the currents stand
still, and the label says so. In the wind, smoke follows the 10 m wind at 10 m: a tracer, not real air.

**The cut.** A vertical wall along the great circle between two places. How many times too tall it is drawn is
part of the sentence beside it, and *true scale* removes it. The blue of the water only means depth. **Pelagos
has no data below the surface**, and the wall must not be read as temperature or current. At true scale it
shows earthquakes of magnitude 4.5 and above within 200 km, from one month (USGS); the text says when some lie deeper than the wall reaches. *Copy as CSV* gives the
profile with its source.

**Release lab.** Something lost at sea (below), single particles, forecast against reference, and the drifter experiment
([results](experiments/drifters-results.md)).

Checks behind these statements: [audit](experiments/futures-audit.md).

## Release lab: lost at sea

**What happens to something lost at sea?** Oil, a person or a life raft is let go on any sea and followed for 72 hours. Magenta specks: the best guess.
Dashed line: the area that holds 90 % of the paths once the model's own errors are allowed for. Orange: stretches of coast that paths touch,
larger where more do. Beside it, dashed in orange, goes the water it began in: the distance between the two is the wind.

* It is an experiment on January 2022 and not a forecast. No tides, no evaporation, no response at sea, no small bays.
* Of 825 buoys that nothing was fitted on, 85 of 100 ended inside the line that is meant to hold 90.
* "31 of 100" means 31 of 100 paths of this model, not a chance of 31 % in the world.
* It opens from the dye too: pour dye, let oil, a person or a raft go at the same place, then ask *how sure?*. The distance between the two is the wind.

All numbers: [experiments/adrift-results.md](experiments/adrift-results.md).

## What happened in 2010?

The oil of the Deepwater Horizon. White is what satellites saw, with the hour; orange is shore where people found oil; violet is NOAA's forecast of 2010; green is
computed today; magenta did not happen. Neither our model nor NOAA's forecasts could be shown to beat an outline that stays put, and the page says so.
How it was made and what it leaves out: [events.md](events.md).
