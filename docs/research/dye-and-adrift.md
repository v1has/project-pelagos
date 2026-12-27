# Dye and Adrift: one gesture

27 December 2026. Numbers in `dye-*.json`. Prototype: `web/prototypes/let-go.html`, not published.

> **Built since.** The gesture is on the real page (`web/src/afloat.js`, `parts.js`), on the 0.24° currents and the shared coast. Dye and oil without wind now end
> within 0.03 to 0.05 km of each other (median; the largest of three places was 0.52 km). This page is the audit that led there; its prototype (`web/prototypes/let-go.html`,
> `research/dye/measure.cjs`) is kept as a record and is no longer kept in step. The rehearsal of today's page is `research/showcase/rehearse.cjs`.

## In short

**They are the same experiment, with and without wind.** Without wind, on the same currents, the two engines end 0.03 km apart after three days in eight seas. They already share the drawing. Only the gesture and the panels are separate, and that is where the visitor meets them.

| | Dye | Adrift | |
|---|---|---|---|
| Engine | `release.js`, Runge–Kutta 4, 30 min | `drift-engine.js`, midpoint, 1 h | same result; keep the second |
| Currents | 0.24° | 0.48° | **not the same:** 1 to 7 km apart after 72 h, 20 km off South Africa |
| Wind, coast, random walk | none | yes | the whole physical difference |
| Drawing | `dye.js`, WebGL | the same class | shared |
| Gesture | hold the sea | open a panel, choose, drag | the dye's is better |
| Doubt | none | crowd of 100 paths | keep, but as a second question |
| At the coast | specks vanish (off South Africa half of them) | specks land | the engine is right |

**One thing to repair:** Adrift uses half the sharpness the dye does. Off South Africa, the place that opens the talk, this moves the answer by 20 km. Both should use 0.24°.

## The prototype

Hold the sea: dye goes in, as today. Then one line asks *What if it were not water?* with three words: **oil, a person, a raft**. The one chosen pours its own colour at the same place and hour, on the same clock. The dye stays, so the difference on the screen *is* the wind.
There is no panel, no slider and no new page. It runs the real page untouched and adds to it from outside.

![Left: oil beside dye. Middle: the Aegean as drawn now. Right: with the local coast](prototype.png)

*Off South Africa, 70 hours: dye in red, oil in orange. Then the same islands today and with the local coast. An emulated phone.*

| | Desktop, small window | Phone, processor slowed four times |
|---|---|---|
| computing | 0.04 to 0.05 s | 0.15 to 0.27 s |
| from press to picture | 2.3 to 2.7 s | 2.7 to 3.5 s |
| frames a second, with and without the prototype | 12 and 13 | – |

All without a graphics card, so these are the slowest they will be. No errors in either.

**Tried and dropped:** all three at once. The raft hid the oil. One at a time beside the dye.

## Four things that must not blur

| | What it is | How it shows |
|---|---|---|
| **Dye** | the water itself | the paint of today |
| **Oil, person, raft** | the water plus a share of the wind; ends on land | another colour from the same place |
| **Ageing** | how much oil is left, from PyGNOME beforehand | the colour thins, one sentence. Light, medium and heavy crude only; diesel fails |
| **Doubt** | many runs with other currents and winds | never as thicker paint. Only after asking *how sure?* |

The spread of the dye is stirring by currents. The spread of the crowd is our ignorance. In paint they look alike, so they must not share a look.

## Limits

* Measured with a software renderer. Frame rates on a real graphics card are not known. In a window of 1440 pixels the software renderer was too slow to finish the check.
* The moving trails of the current still run over the smallest islands: they follow the current's own land mask, not the coast.
* Colours were chosen for contrast on the globe, not tried with visitors.
