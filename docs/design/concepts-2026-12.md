# Three concepts for the Pelagos page

Written 2026-12-19, for review. Nothing here is merged, pushed or deployed. The sounding prototype
(`feat/sounding`, `04f3113`) is unchanged.

The review of the sounding page asked for a middle ground: layers that combine freely, numbers and
legends where they help, direct navigation, lessons one takes part in, and the sounding line as an
instrument and not as the way through the page. These are three different answers, not three skins.
They share one engine (`exp/foundation`), so any part of one can move into another.

## How to open them

| Concept | Branch | Local server in `.claude/launch.json` |
|---|---|---|
| A, Armillary | `exp/concept-armillary` | `concept-armillary`, port 8771 |
| B, Atlas | `exp/concept-atlas` | `concept-atlas`, port 8772 |
| C, Section | `exp/concept-section` | `concept-section`, port 8773 |

Each branch is the foundation plus one commit. Worktrees are in `.worktrees/`.

## The three answers

**A. Armillary: the globe is the dial.** Every instrument is an arc around the Earth. Right: eleven
colours, from the air down to gravity. Left: the shape of the surface and what moves on it. Lower
left: the scale, with the spread of values over the Earth and a needle at the place under the hand.
Bottom: time, with the error of the forecast growing along it. Above: ten named combinations. Close
in, the ring becomes an eyepiece. Phone: one large wheel under the thumb.

**B. Atlas: the caption is the control.** The Earth runs off the page beside a large title. One
sentence says what the globe is ("The Earth as the shape of the sea, drawn 100 000 times too tall,
coloured by sea height. Over it moves the currents."), and its underlined words open lists, so the
sentence is always true of the picture. Eleven places stand on the globe with their present value.
Ten plates below can be opened, or laid over the present one. Phone: a deck of cards for plates,
places and experiments.

**C. Section: everything along one line.** A great circle on the globe is laid out as seven aligned
traces, from the wind down to the shape of level. The sounding line hangs through all of them:
sideways it goes along the section, and its lead chooses what colours the globe. Both ends can be
carried anywhere on Earth. Phone: the tape is pulled along under a fixed line, and the Earth turns.

## Compared

| | A, Armillary | B, Atlas | C, Section |
|---|---|---|---|
| First impression | a fine instrument | the Earth, then a sentence | a globe and a scientific chart |
| Share of the screen for the globe | medium | largest | smallest |
| Combining layers | fastest, everything in sight | through words or plates | through the names of the traces |
| Numbers | scale, spread, mean by latitude, forecast error | scale, spread, value at each place | most: seven quantities along a line, CSV |
| Sounding line | taken out from the corner | taken out from the corner | is the reading line of the chart |
| Without any knowledge of the sea | good | best | needs a little patience |
| For a researcher | good | fair | best |
| Weakest point | many small labels at once | fewer numbers side by side | the globe is no longer alone |

## Shared by all three (`exp/foundation`)

- **Free combination.** One colour, one shape, and wind and currents moving over it, in any mixture.
  Where two choices belong to different moments or systems, the page says so instead of forbidding it.
- **Two experiments.** "Does water run downhill?": the visitor predicts the drift of a float on a
  slope of the Gulf Stream, switches the Earth's turning on little by little, and compares the result
  with the model current and with 50 real buoys. "Which raft will be torn apart?": three rafts, a bet,
  three days of current.
- **Missing data is drawn as missing.** HYCOM has no data in the Caspian Sea: its own
  full-resolution grid is empty there, and so are all 41 steps of our copy. So it is not calm water,
  not our land mask and not a drawing error. Such water is hatched and named. Nothing is filled in
  ([coverage.md](../experiments/coverage.md)).

## Checked

- 298 Python tests, and 106 browser tests on this machine's graphics and on a software renderer.
- Each page in a real browser at 1920×1080, 1440×860, 1180×720, 390×844 and 360×640: every view, a
  mixture with both winds, a place, dye, a cut, the release lab, both experiments, keys, and a layer
  that fails to load. Text that collides, leaves the screen, or is too small to touch counts as a fault.
- The captions of C were compared with the data along each section. Across the Gulf Stream the
  surface is steepest at 405 km and the current strongest at 396 km. Two captions were rewritten.

Speed, one machine (Intel Iris Xe), median of three runs. The phone is emulated, not a phone.

| | Sounding | A | B | C |
|---|---|---|---|---|
| First picture, desktop at 50 Mbit/s | 1.3 s | 1.4 s | 1.4 s | 1.7 s |
| First picture, phone at 20 Mbit/s | 2.9 s | 2.4 s | 2.6 s | 3.2 s |
| Loaded by full detail, desktop | 6.0 MB | 6.0 MB | 6.1 MB | 11.0 MB |
| Loaded by full detail, phone | 2.3 MB | 2.3 MB | 2.3 MB | 5.1 MB |
| Frames per second, typical | 60 | 60 | 60 | 60 |

C loads more because it reads every quantity along its line.

B drops some frames in one view (hills of the sea, slowest 5 % at 33 ms). A did so in several views until
it stopped drawing the part of the globe hidden behind its ring; it was measured again after that. B, C
and the sounding page were measured just before that change, which does not touch how they draw.

## Not done

- **A phone held sideways.** All three fall back to the desktop layout there, which does not fit. The
  sounding page does handle this. It should be designed for the chosen concept only.
- Larger text settings were not checked on the concept pages.
- No physical phone and no outside visitor has tried any of them.

## Recommendation

Take **B as the page** and put **C into it as an instrument**: "draw a section" on any place opens the
aligned traces beside the globe, with the sounding line as their reading line. B is the clearest for a
first visit and leaves the Earth the most room; C is the strongest scientific tool of the three. From
A, keep the eyepiece and the forecast error drawn along the time control.
