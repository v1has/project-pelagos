# Interaction: the sounding line

> This describes an earlier page, kept on `feat/sounding`. The sounding line lives on as one instrument of the
> observatory described in [unified-2026-12.md](unified-2026-12.md).

The page before this had a panel on each side, a bar of buttons, a legend, three dropdowns and a
provenance block, and each new layer would have added to them. This is what replaced it, and why.

> **Tap to ask. Hold to pour. Pull the mark to cut. Lower the line.**

## Three ways, tried on the real data

Each prototype in [`web/prototypes/`](../../web/prototypes/) runs the real renderer and layers. Open
`/prototypes/?p=porthole`, `?p=line` or `?p=rooms` on the local server. They are not published.

![The three prototypes: porthole, line, rooms](prototypes.jpg)

| | Porthole | **Sounding line** | Rooms |
|---|---|---|---|
| Idea | a lens on the globe shows another Earth under the pointer | one line at the edge lowers you from wind to gravity | a named door for each view |
| Good | comparing two things at one place | change is continuous: the sea *drains*; one control | everything is named and one click away |
| Bad | hides the pattern, and all these fields are about pattern; a finger covers it; draws the Earth twice | the order is fixed; names must be found | a menu again; jumps; grows with every layer |
| On a phone | poor | good: one thumb at the edge | seven buttons do not fit |

The line won because of the stretch between *hills* and *seafloor*. There its position **is** the water
level. No menu has an equivalent of stopping at −120 m and seeing the coast of the ice age.

It is also a true order, from ten metres up to the shape of gravity, and named for a real instrument: a lead
on a rope was how the depth of the sea was measured until the 1920s.

## What is on the screen

| Always | When it matters | When asked |
|---|---|---|
| the Earth | time, if the view has any | values of a place |
| one title and a sentence or two | the level of the water, as it falls | notes: scales, options, limits, sources |
| where the data come from and that they are not live | what became of the dye | release lab |
| the line | depths beside a cut | the guided journey |

Left alone for eight seconds, the line and the clock dim.

**One voice.** Only one text describes the scene, at the lower left. The most particular thing speaks: a
journey's step, then the cut, then the falling water, then the view.

**Numbers in sentences.** How many times too tall the surface is drawn is a number in the text that can be
dragged. Exaggeration is the easiest thing to be misled by, so it is never in a settings panel.

**Instruments belong to places.** Dye, the cut and the values appear next to the place one has touched, and
go when it is let go. Nothing that cannot be used is shown: no dye on the seafloor, no clock on a geoid.

**True scale is one click away.** In the cut the ocean is a tall blue wall. At true scale it becomes a film
along the top, and the earthquakes deep below it come into view.

## Gestures

| | Mouse | Touch | Keys |
|---|---|---|---|
| turn | drag | one finger | |
| closer | wheel | two fingers | |
| ask | click | tap | |
| pour dye or smoke; longer is larger | hold | hold | *pour dye* at the place |
| cut | drag the mark of a place | the same | *cut here* at the place |
| change the view | drag, click or wheel on the line | drag or tap | ↑ ↓, Home, End |
| set the water level | drag | drag | Shift with ↑ ↓ |
| time | drag | drag | space, ← → |
| put away | Escape, one thing at a time | × or tap the globe | Escape |

A hold begins after 380 ms without movement, and a second finger calls it off. With *reduced motion* set in
the system, the line jumps, the globe does not turn by itself and flights are immediate.

## Phones

The line runs down the right edge, the words and time are at the bottom, and the globe has the rest. Names of
the stops show only while the line moves. Notes, lab and values are sheets. Ocean, wind and elevation use
coarser grids, and the text states the averaging. Details: [visualization.md](../visualization.md#phones).

## Not solved

* Nobody but its makers has used this yet. Whether people find the line and the hold by themselves is the
  first thing to test.
* The order of the line fits seven views. Around ten it would need grouping.
* A screen reader hears the stop, the water level and the text, but not the picture.
* Only emulated phones have been checked.
