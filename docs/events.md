# Past events: how they are made, and how to add one

An event lets a visitor walk through something that happened. There is one so far: the oil of the Deepwater Horizon, 2010 (`?lesson=dwh-2010`). The buttons of the page lead to the scenes of the story instead (`gulf.js`); this one is kept at its address for its comparison of models.
It is data that a general player reads. A test (`test_the_player_knows_no_event_in_particular`) fails if a word about one event gets into the player.

## Three sorts of scene

| Scene | What one does | What it may show |
|---|---|---|
| `observe` | lets time run; presses a place to ask how often something was seen there | only what somebody looked at, with its hour |
| `reconstruct` | guesses, then compares: what was forecast then, what models say now, staying put, and what came | both ends are real observations; it must carry a verdict |
| `experiment` | changes the wind or the current, or lets go somewhere else | our model only, and it says that this did not happen |

## Voices

Every layer has one. It fixes the colour and the word beside the title.

| Voice | Colour | Means |
|---|---|---|
| `seen` | white; orange for shore where people found oil | an image with its hour, a survey with its date |
| `forecast` | violet | issued at the time; needs who made it and when |
| `computed` | green | worked out afterwards by a named model |
| `field` | thin arrows | currents and wind that drive the page's model; not a result |
| *what if* | magenta | the visitor's own change; never in a file |

A layer without a source, a forecast without its maker and hour, a computed layer without its model, a reconstruction without a verdict and an
event without limits are refused, in Python and in the browser, by the same rules.

## The parts

| File | What it does |
|---|---|
| `pelagos/events.py` | the format: writes, checks and reads `web/data/events/<id>/event.json` and `event.bin.gz` |
| `web/src/event-data.js` | the same rules in the browser |
| `web/src/event-draw.js` | how each kind of layer is drawn, and what it answers when a place is pressed |
| `web/src/event-models.js` | models that run in the page; an experiment names one |
| `web/src/event.js` | the three sorts of scene |
| `scripts/build_event_dwh.py` | builds the event of 2010 |
| `tests/test_events.py`, `web/tests/event-tests.js` | the shipped event, 17 kinds of bad file, and an invented wave with gauges that runs in the same player |

## Adding Tōhoku 2011

1. **Gather and check** the observations: arrival times at gauges and buoys (NOAA NCEI), with their sources.
2. **Compute** arrival times with a model for waves. `research/events/waves.py` has one: its median error was 3.4 % for 2011.
3. **Write** `scripts/build_event_tohoku.py`: a `stations` layer (seen and computed hours at each gauge), and scenes. `tests/test_events.py`, `wave()` is a small example.
4. **List it** in `web/src/lesson-list.js` with `event: "tohoku-2011"` and the names of its scenes.

An `observe` scene of stations needs no new code. Two things do:

* The wave front itself is a new kind of layer: a reader in `event-data.js`, a drawing in `event-draw.js`, a line in `KINDS` on both sides.
* `reconstruct` compares outlines, and `experiment` moves things that float. Both would need their own version for a wave. An oil model must not be bent into one.

## The event of 2010

    python research/audit/fetch.py images maps        # and what research/oil/README.md and research/events/README.md list
    python research/events/dwh_starts.py              # which three days, and why
    PELAGOS_STARTS=… PELAGOS_RUNS=… python research/oil/run_gnome.py      # and run_openoil.py, in their own environments
    python -I scripts/build_event_dwh.py              # about half a minute; 0.9 MB

**How the three days were chosen.** Before looking at any model: both ends must rest on images taken within six minutes of each other that explain at least
80 % of the day's outline, about 72 hours apart, with a readable map from NOAA for the end. Two cases passed: 28 to 31 May and 31 May to 3 June. Both are shown.
They were not chosen because a model did well or badly, and no score is given for them.

**What the page concludes** is the [audit's](experiments/audit-results.md) finding over 46 days. Neither our model nor NOAA's forecasts could be shown to beat an
outline that stays put, and the outlines are too patchy to say why. This is not a validation, and it is not evidence that oil models fail.

**Limits**

* An image shows only the strip it crossed. No oil drawn does not mean no oil.
* The outlines were drawn by analysts at NOAA. The hour of all 229 comes from the name of the file in the archive. Only 37 of those names
  tell the satellite; for the others the page shows the hour alone.
* The shore was walked where people could go. The page keeps a place marked once oil was found, and does not show that it was cleaned.
* NOAA's map is all the oil it drew (light, medium and heavy) as one outline, read from the published PDF file.
* Our model lets 0.3 of the first amount leak out over three days. That is an assumption, not a measured rate.
* Burning, skimming and dispersants are in no model here.
* The page links to `audit-results.md` on `main`, so that one link works only once this branch is merged.
