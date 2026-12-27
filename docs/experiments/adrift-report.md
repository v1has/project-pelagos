# Adrift: report, December 2026

> On the oil of 2010, read with the later [audit](audit-results.md): the comparison is right as a number, but those outlines cannot decide whether a model is good.

Branch `claude/focused-lovelace-fn3xf8`. The public site and `main` are untouched. Science in detail: [adrift-results.md](adrift-results.md).
A proposal for the talk: [showcase.md](../showcase.md).

## What was built

A new experiment, *Where would the oil go?*, in four scenes. It opens from the bar at the lower right or with `?lesson=adrift`.

| Scene | What one does | What it shows |
|---|---|---|
| **the sea** | press any water, or one of four places | the glow: from where oil reaches land within three days |
| **three days** | drag the starting point; oil, a person or a life raft; no wind, no current, a sea held still; another day; another share of the wind | specks, the 90 % line, the coasts touched by name and hour, and the run before the change as a thin line |
| **real buoys** | press one of 852 buoys, or test them all | where the model allowed it to be, and where it went |
| **a real spill** | the wind's share; a good, a middling and a bad day | the oil of 2010 against the model, with the score of "it stays where it is" beside it |

Under it, usable for other scenarios:

| Part | Files |
|---|---|
| drift engine, the same in Python and JavaScript | `pelagos/drift.py`, `web/src/drift-engine.js` |
| coasts of the world, 0.05°, with 1 579 named regions and 2 003 towns, 0.25 MB | `pelagos/shore.py`, `web/src/shore.js`, `scripts/build_shore.py` |
| currents and wind around a place, from the files the site already streams | `web/src/drift-data.js` |
| what can be said about a run | `web/src/adrift-run.js` |

Something else adrift is one entry in `THINGS` with a source for its share of the wind. No new library reaches the page. Three (shapely, pyshp, pyproj)
are needed only to rebuild the data.

## What was found

* **Buoys (test on data that nothing was fitted on):** 84.5 % [82.8, 86.2] inside the 90 % line after 72 h. The threshold fixed beforehand was 85 %. Missed, narrowly, and said so.
* **Oil of 2010:** the model does *worse* than an outline that stays put, on 34 of 48 days. Said on the page, in the last scene.
* It is therefore a laboratory for asking "what if", and not a tool for saying what will happen.

## What was rejected

| Idea | Why |
|---|---|
| **Sea-level rise** | the best open global elevation supports steps of 1.8 m or more; most projections for 2100 are below that. Numbers in adrift-results.md |
| "Calibrated" or a percentage as a chance | the test does not allow it |
| Evaporation and weathering of oil | needs the kind of oil and a checked formula; it would have added numbers nobody could test here |
| Containers, nets and other debris | drift like a buoy with another share of the wind. Easy to add, but no tracks to test on were found in the time |
| Tracing backwards ("where did this come from?") | the engine can do it and is tested; the page has no scene for it. The best next step for its price |
| A ranking of coasts by vulnerability | needs people, habitats and shore types. The glow shows only how often paths touch land |
| Full currents at 0.24° | no better on buoys (30.0 against 28.3 km), four times the bytes |

## Checks

| Check | Result |
|---|---|
| Python tests | 320 passed, 1 skipped |
| Browser tests | 128 passed, 0 failed (software renderer) |
| Damaged and missing files (`check_failures.py`) | all 10 cases pass, one of them new |
| Python against browser | same positions; the oil scores within 0.02 and 0.04 |
| January fit run again after the last change | same numbers |
| Desktop 1440 × 860, phone 390 × 844 (`check_desktop.py`, `check_phone.py`) | **not clean here:** 3 desktop and 10 phone checks fail, exactly the same ones on untouched `main`; none is in Adrift. See below |

**Speed**, on a shared 4-core machine without a graphics card:

| | desktop | phone emulation, CPU 4 × slower |
|---|---|---|
| a new run of three days | 76 ms | 170 ms |
| one step of dragging the start | 25 ms | 50 ms |
| marks per picture | 0.5 ms | 2.3 ms |
| to open the experiment | 0.4 MB | 0.4 MB |
| three days of sea and wind, once | about 7.7 MB | about 7.7 MB |
| the oil of 2010 | 0.96 MB | 0.96 MB |

Frames per second say nothing here, because the pictures were drawn by the processor. **Not tested: a real graphics card, a physical phone, Safari, Firefox, people.**

## Bugs and limits met on the way

| What | State |
|---|---|
| A flight back to the whole globe ended too far out on phones when the sheet changed its height on the way (`core.js`, `setRoom`): 12.7 instead of 7.7 radii | fixed. It is on the public site too |
| The check scripts could not run on the published data, only on a local build (`serve.py`) | fixed |
| With a third experiment the hint covered the bar at the lower right | fixed: the hint stands higher |
| The bar has room for these four entries. A fifth will not fit at 1180 px | open |
| `make_js_fixtures.py` gives other last digits on another machine; so the new fixtures are in a file of their own | open |
| `check_phone.py` and `check_desktop.py` are not part of CI | open |
| In this container, with a software renderer, `main` and this branch fail the same checks. Desktop: back from the section, dye by holding, unrolling the globe. Phone: one-finger drag, pinch, tap, the ring. Slow drawing explains some of it (a similar failure of an arrow gesture went away with more time); for the phone gestures the cause was not found | open: **try these by hand on a real phone** |
| Low windows (720 px, as on many projectors): the panel of *three days* is taller than the window | the buttons now stay in sight; the list of coasts has to be scrolled to |
| In headless Chrome with phone emulation, screenshots miss the upper part of the globe; the picture itself is whole | not ours; read the canvas instead |

## Known limits

No tides. No landfall checked against a real one. Two windows of ten days, one spill. HYCOM and ERA5 are hindcasts. The line is too narrow in fast water, and
the first example, off South Africa, is in very fast water. Shares differ by a few of 100 between desktop and phone, which follow 400 and 260 paths.

## For the owner to decide

1. **Merge before the showcase, or show the branch?** A local copy is enough for the talk. Merging puts it on the public site.
2. **Is the last scene too harsh?** It ends the experiment with a failure. I think that is its strength.
3. **The first place.** South Africa looks best; Cornwall teaches the wind best.

## What to do next, in this order

1. Look at it on the computer and projector of the day, and on one real phone.
2. Watch three people use it without help. Do they drag? Do they find "no wind"?
3. Record the fallback video.
4. After the showcase: backwards tracing as a scene; a second spill for the test, with the direction of drift as the question fixed beforehand; tides; wider doubt in fast water, fitted on
   January and tested on a third window.
