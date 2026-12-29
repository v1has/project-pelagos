# How Pelagos writes, marks and answers

December 2026, branch `exp/unified`. The state before this pass is commit `84800c0`: bone serif, gold accents, thin
outlined buttons, numbered circles. The owner asked for a language of Pelagos' own. Functions, data and wording of
the science did not change.

> **A chart already has a language for what is wet, what is solid, what is certain and what the navigator added.
> Pelagos uses that one.**

## The rules

| Rule | Where it comes from | In Pelagos |
|---|---|---|
| Water slopes, solid ground stands upright | lettering on nautical charts | names of waters slope on the globe; titles are sentences and all stand upright, thin for wind |
| A name follows its water | ours | the faster the current at a place, the further its name leans and the heavier its line; the speed stands beneath it |
| What can be pressed is a piece of scale | the scale bar in the margin | a word on a small divided bar. Hollow: can be taken. Filled: is taken. White: the way on, one at a time; in the story always at the lower right, filling as the time runs |
| Magenta is the visitor's ink | chart corrections and tracks are printed or drawn in magenta | choices, transects, guesses, needles of the arcs; nothing that Pelagos says by itself |
| Blue on land is low ground | blue is shallow water on a chart | ground lower than a level that is named beside it; not a flood |
| A wave is cream above and blue below | none | crest cream, still water black, trough blue; the same two hues in the light on its slopes ([one world](world-2026-12.md)) |
| Colour comes from the data | | no accent colour. All other colours are ramps, and each has its key |
| Solid, dashed, dotted | surveyed, approximate and supposed coastlines | *measured*, *model*, *thought experiment*, always with the words |
| A lead shows where one is | the weight of a sounding line | scenes of an experiment, the sounding line, the crosshair of a section |

## Four things that follow from them

**A slider shows what was changed.** Where a thing has a true value (how fast the Earth turns, how steep the slope
is), that value has a longer line and the magenta runs from there to the needle. Nothing coloured means: as it is.

**The journey is a section.** Its progress is the real seafloor between the eight stations, read from the layer the globe
shows (`scripts/build_route.py`, 155 values, 3 620 to 9 500 m at the stations). A station that has been seen has its
line down to the bottom. The legs are drawn equally long; in truth they measure between 627 and 7 318 km.

**The clock is a scale too.** One part is one day.

**Answers start at the hand.** A bar fills from the point where the pointer met it. A new title is cut in: it starts as
a hair and grows to its weight. With reduced motion both are simply there.

## The lettering

`web/fonts/pelagos.woff` is drawn for this page by `scripts/build_lettering.py`: one line of even width, bowls that
lean like waves, 169 characters, 43 kB, no outside source. It has two axes, weight (100 to 700) and slope (0 to
24°), and neither changes how much room a word takes. So a name can lean further as the current grows without pushing
at its neighbours. `web/src/hand.js` turns speeds into slope and weight.

Headings are not set in it. Its round line ends look soft when large, so headings use Geologica at its sharpest cut
(`web/fonts/geologica-latin.woff2`, 46 kB, SIL Open Font License 1.1), upright. Names on the globe, values and running
text stay in our own lettering.

## What was tried and left

* *Words held between two points of a pair of dividers.* Handsome, but one could not tell a chosen thing from a
  free one without colour.
* *Words hanging from a line, the chosen one with a weight.* Clear for places along a way, which is where it stayed, and
  clumsy for a plain button.
* *Names bent along the current.* Considered, not built: the paths in eddies are tighter than a word is long.

## What it costs

* The slope of a name is a feeling, not a reading. The number beneath it is the measurement.
* A drawn typeface has been tested less than one that thousands use: small sizes on low-resolution screens are its weak side.
* The ramp of the forecast error passes through a rose that is not far from magenta. It always stands beside its key.
