# Five minutes with Pelagos

A proposal for the campus showcase, to be cut and changed by whoever speaks. Slides are due on 30 December.
It was written for the version before One world; the scenes it names are on the public site, some under other names.

**One sentence.** Pelagos lets anyone run an experiment on the sea, and then shows how far the experiment can be trusted.

## The talk

| Time | On the screen | What is said |
|---|---|---|
| 0:00 | the globe, currents moving | "This is ten days of the real ocean, as a model saw it in January 2022." |
| 0:25 | fly to Cornwall, **hold the sea** west of it | nothing for five seconds, then: "Dye. It goes where the water goes, and here the water hardly moves." |
| 0:50 | *What if it were not water?* **oil** | "Same place, same hour. After one day the oil is some 26 kilometres away. The difference is the wind." |
| 1:15 | **a raft** | "A life raft, after three days: some 80 kilometres. A search in the wrong place finds nobody." |
| 1:45 | **how sure?** | "One path is a guess, so we follow hundreds. Of 100 oil paths from here, 30 reach land." |
| 2:10 | **no wind** | "Without wind: one." |
| 2:30 | **is this true?** → *any one* | "This buoy was real. The model knew only where it began. The line should hold 90 of 100 buoys. It holds 85, so we do not call it calibrated." |
| 3:00 | **real oil, 2010** → let it run | "White is what satellites saw, each with its hour. Orange is shore where people found oil. Eleven people died. More than fifty thousand birds." |
| 3:40 | *three days*: ask the room where the oil will go, press there | "Violet is what NOAA said at the time. Green is our model today. White is what came." |
| 4:15 | leave the verdict on the screen | "Over that summer neither our model nor NOAA's forecasts could be shown to beat an outline that stays put. The satellite outlines are too patchy to say why. So we do not know, and the page says so." |
| 4:45 | back to the globe | "A pretty map of danger is easy. We want one that tells you when not to believe it." |

Read the numbers off the screen: they depend on where you press. Those above are for 49.6° N, 7° W, the place *off Cornwall* opens.
If time runs out, leave out the raft and the buoy.

## Slides

Five are enough, and most of the time the page itself should be on the screen.

1. Pelagos, and the sentence above.
2. *(live)* If anything fails: a screen recording of the same steps.
3. What goes in: currents (HYCOM), wind (ERA5), the wind's share (NOAA). What does not: tides, evaporation, response at sea.
4. 85 of 100 buoys, where it should be 90 · 2010: not shown to beat staying put. Both in the same size.
5. What comes next, and the address.

## Say, and do not say

| Do say | Do not say |
|---|---|
| "30 of 100 paths of our model" | "a 30 % chance" |
| "an experiment on January 2022" | "a forecast", "real time" |
| "NOAA's forecast of 2010" | "forecast" for anything of ours |
| "coasts that paths touch" | "coasts that will be hit" |
| "tested on 825 buoys" | "validated for oil" |
| "could not be shown to beat staying put" | "oil spill models do not work", "even NOAA's model fails" |
| "this did not happen" (magenta) | "this is what would have happened" |

**If asked how ours did in 2010:** "Worse than staying put, by this score: 19 % overlap against 24 %. NOAA's had 26 %, which is too close to 24 to call."

**On sea-level rise**, since an organiser asked: "We looked. The best free elevation data for the whole world can support steps of about two metres, and most
projections for this century are below that. A slider would have drawn noise as flooded towns, so we did not build it." The numbers are in
[adrift-results.md](experiments/adrift-results.md#sea-level-rise-looked-at-not-built).

## Before the day

* Try it on the very computer and projector. It was tested in an emulator and with a software renderer only.
* **Run it from a local copy**, so that the hall's network does not matter. The five minutes fetch about 90 MB of sea and wind. Once, with a network:

      git switch claude/focused-lovelace-fn3xf8
      pip install -e .
      python scripts/publish.py site --fetch --out runs/site       # fetches the published data, about 100 MB, and checks it
      python -m http.server 8000 --bind 127.0.0.1 --directory runs/site

  Then open http://127.0.0.1:8000 and switch the network off to be sure.
* Record the fallback video.
* Straight to a place: add `?lab=afloat` or `?lesson=dwh-2010` to the page's address.
