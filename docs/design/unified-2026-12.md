# One observatory from three concepts

December 2026, branch `exp/unified`. The three concepts (`exp/concept-armillary`, `-atlas`, `-section`) were
reviewed by the owner and are unchanged. This says what was taken from each, what was decided on the way and
what it costs. What each field means is in [instruments.md](../instruments.md). How the
page writes, marks and answers is in [language.md](language.md).

> **The Earth fills the window. Its own edge carries the controls. Everything else is a place one goes to and comes back from.**

## What came from where

| From | Kept | Changed |
|---|---|---|
| Armillary | choices drawn as pieces of the Earth's edge, any colour with any shape and movement | the closed ring is gone; it cost a third of the globe. The serif gave way to lettering of our own |
| Atlas | the globe larger than the window, named places with values | no scrolling lists; every instrument has its name on the page |
| Section | the chart, the crosshair, the curated lines, CSV | no longer a page of its own; it opens beside the globe and closes back into it |
| Sounding line | the weight on a line | one instrument among others |

## Decisions

**Arcs instead of a ring.** The choices stand on the right edge of the globe (`arcs.js`). They follow the globe's
projected outline: its size, its place, its curvature. One kind is open, the others are folded and say what they are
set to. Rows are laid out by height, not by angle, so they keep their distance however the arc is bent. What was
pressed stays under the pointer while its kind unfolds, and for a quarter of a second nothing else can be pressed.
Close to the surface the arcs fold and move to the edge of the window.
*Cost:* the names are outside the globe, so the globe cannot be quite as wide as in Atlas.

**The left edge is a figure.** The mean along each circle of latitude stands on the outline where that latitude
reaches it (`corona.js`). It needs no axis. It is only shown where it can be read, between about 40° north and south
of the middle of the view.

**Names are part of the globe.** Places appear if they have something to say about the colour shown, the more
important first, never on top of each other or of the controls (`hotspots.js`). They do not catch the pointer: a drag
or a long press that begins on a name belongs to the sea beneath. Only a tap goes there.

**One movement.** Every journey of the camera is one flight (`flightPath` in `camera.js`, after van Wijk and Nuij):
rise until both places are in sight, cross, come down, at an even apparent speed. A slanting arrival is part of the same
movement. A new goal on the way is taken without a stop; a touch ends any flight. With reduced motion there are none.

**The map is the same Earth.** The globe turns to the middle of the oceans and unrolls into the equal-area map; the
shader moves the same vertices. Sea level falls, heights rise and the geoid swells in the same way. Nothing is
swapped for a picture of itself.

**Section as a mode.** "next" goes through the curated lines one after the other, and the Earth does not turn on its own
while a section is open. The transect leaves the globe, straightens and becomes the upper edge of the chart, and goes
back on leaving. The divider moves between 34 and 66 %. The crosshair can be led from the chart or from the globe. What was
shown before, including the hour and the slant, comes back exactly.

**Experiments are places to play, not slides.** Each has five scenes one can enter in any order. A line on the page
always says what can be done now and what has just happened, and whether one is looking at a *thought experiment*,
the *model*, or something *measured*. Every gesture has a button that does the same. The force diagram is fed with the
numbers that move the float; its white arrow can be pulled to ask "what if". Wrong guesses are kept in the picture and the reply
belongs to the guess.
The three rafts offered were chosen by letting 412 rafts go: the one in the fastest water travels 304 km
and is 25 km wide after three days, a slower one is drawn out to 264 km.

**The voyage watches the globe, not a button.** (On `exp/one-world` it became the journey, `travel.js`; see [world-2026-12.md](world-2026-12.md).) It goes on where one left it; "sail on" leads to the next station not seen
yet, and after the last one to those left out. The Earth stays put at a station, and a station that stops the clock
(North Atlantic) gives it back. Eight stations, each with something to find, guess or do, with
the real instruments. A station is seen when the thing has happened. One can leave and come back.

## Not done, and why

* **A lens for comparing.** A round window showing the reference inside the forecast was considered. Differences between
  the two are the size of a storm, larger than a lens; the divider shows them whole, and the error as a colour shows where.
* **Progress in browser storage.** A test says that the public page stores nothing. So the progress stands in the
  address (`#voyage=124.5`). It survives a reload and works as a bookmark; a visitor who types the plain address starts anew.
* **Autoplay.** The globe turns slowly until touched. Nothing else moves the camera by itself.
* **The guided journey file format** of the sounding prototype is gone from this branch, with its notes and sheets. The
  prototype keeps it (`feat/sounding`).

## Checked

On the development laptop (Intel Iris Xe, Chrome, 2026-12-19):

* 300 unit tests, 1 skipped. 112 browser tests, on the graphics chip and on software rendering. Nine failure cases
  (damaged data, missing code, no WebGL2, a lost graphics context) on both.
* `scripts/check_desktop.py` works through the observatory, a section, both experiments and the voyage with a real mouse at
  1440 × 860, 1180 × 720 and 1920 × 1080. `scripts/check_phone.py` does it with touch on nine phone sizes from
  320 × 568 to 430 × 932, upright and lying, and four of them again with text at 150 or 200 %.
* Graphics time per frame at 1440 × 900, measured on the chip, with the Atlas concept in the same session as control:

| View | Atlas | this page |
|---|---|---|
| currents | 4.7 ms | 5.0 ms |
| hills of the sea, with currents | 13.3 ms | 12.1 ms |
| seafloor | 9.7 ms | 8.7 ms |
| shape of level | 9.3 ms | 6.8 ms |

The light on the shapes became a third cheaper by stepping in degrees instead of turning directions back into places;
the picture differs by at most 3 of 255 steps, and by up to 17 in a few pixels at the pole.

* Frames: 16.7 ms (60 a second) is the middle value in nearly all views. The hills of the sea fall to 30 a second on this
  laptop when it is warm. So did Atlas. A window full of shaded globe leaves little room on integrated graphics.
* First picture: 1.9 to 2.1 s on the desktop, 3.4 s on an emulated phone at 20 Mbit/s. An hour of tests before had slowed the
  laptop: the old prototype needed 2.5 s in that state, and 1.2 s when it was cold.

## Limits

* Checked in Chrome only, with emulated phones. No physical phone, no Safari, no Firefox.
* The voyage and the experiments need WebGL2 and the layers; without them they say so and the rest goes on.
* With text at 200 % on a small phone the sheets have to be scrolled.
* All data are from January 2022. The page says "not live" wherever it names them.
