# What Pelagos should show

27 December 2026. Rests on [review.md](review.md), [dye-and-adrift.md](dye-and-adrift.md), [geography.md](geography.md), [events.md](events.md), [audit-results.md](../experiments/audit-results.md) and [events-results.md](../experiments/events-results.md).

## Recommendation

**"Let something go."** One gesture for everything that drifts, on an honest coast, and one true story to test it against: the Gulf of Mexico, 2010.

> Hold the sea. Paint pours in and moves. *What if it were not water?* Oil, a person, a raft: the same place, another way.
> Then: *does this ever happen like that?* The Gulf, 2010: what satellites saw, what people found on the beaches, what our model and NOAA's own said, and why nobody can prove which was right.

One experience with a beginning (play), a middle (compare) and an end (doubt). Most of it exists. It adds one thing nobody else shows to laypeople: how far a model may be trusted.

## Five directions, weighed

| | Ocean experiments | Pollution and coasts | Past disasters | Preparedness | Observatory of all |
|---|---|---|---|---|---|
| **Credible?** | drift: yes, tested on drifters | coast: better than nearness, not than staying put; from one point: **no** | seeing: yes. Computing: tsunami arrival yes, oil open | **no**: ten days of one January | only as good as its weakest part |
| **Useful?** | teaches | would be, if it held | strong: what happened, to whom | most of all, and most dangerous if wrong | unclear |
| **New?** | the gesture is | WebGNOME, TAP, WITOIL, OOSA exist | model beside record beside doubt: we found none | TAP exists | no single thing |
| **Understood at once?** | yes | yes, too easily: a glowing coast reads as a warning | yes, with a story | needs explaining | no |
| **Beautiful?** | the best we have | good | good, must stay sober | maps | mixed |
| **Static, free?** | runs now | runs now | about 70 kB per model run | many runs beforehand | the most data |
| **Five minutes?** | 2 minutes | 2 | 2 to 3 | no | no |
| **In time?** | mostly built | built | the oil: half built. Others: no | no | no |

**Taken:** the first, with one event of the third as its test. The second lives inside it. **Not taken:** preparedness (would claim what we cannot support) and the observatory as a goal for now (it is where this leads, not what to show).

## Where I disagree with the brief

* **Do not lead with coastal exposure.** From a single point three days long our model told oiled coasts from clean ones no better than distance does. The glow along the coasts should be named "paths of this model in January 2022" or go.
* **Do not lead with "established models fail".** We withdrew it.
* **Tōhoku is the better science, the oil spill the better story now.** Arrival times hold to 3.4 %, but it is a new instrument, and one unfinished instrument more is what you asked me to avoid. It should be the next.
* **No borders, no Amphan surge, no sea level** before the showcase.
* **24 hours, not 72, should be the default for oil**; 72 stays for a drifter or a raft.

## Done means

Measured on 27 December 2026 in a container without a graphics card, unless it says otherwise. The last column is honest about who still has to look.

| | Measure | Result | Met? |
|---|---|---|---|
| 1 | 8 of 10 people who never saw it pour dye and then oil within a minute, unaided | nobody has tried | **open: needs people** |
| 2 | dye and oil without wind end within 0.1 km (one engine, one field) | after 24 h at three places: median 0.03 to 0.05 km, 95 of 100 specks within 0.09 to 0.18 km, worst 0.52 km | for the typical speck; not for every one |
| 3 | in the six test places nothing lands on drawn sea and nothing floats on drawn land, but for one cell (1 km) at the edge | 360 ways, all end on a drawn land cell or in drawn water | yes |
| 4 | Python and browser: the same land cells, every one | the same in all six, by checksum | yes |
| 5 | press to picture: 2 s on the presenting computer, 4 s on a real phone | without a graphics card, small window, second time round: oil 1.5 s, raft 2.0 s, *how sure?* 1.9 s, 2010 0.9 s; the first time 2.5 to 5 s, with data to fetch; a full day of dye 5.5 s after letting go. Emulated phone, first time: oil 6 s, a day of dye 21 s | **open: needs those devices** |
| 6 | 30 frames a second with four things afloat on the presenting computer | cannot be measured here (about 2 a second, the same on `main`) | **open: needs that computer** |
| 7 | first load grows by nothing; the fine coast (under 1 MB) comes only near a coast | 12 kB more code before compression (901 to 913 kB); coast 0.6 MB and event 0.9 MB only when needed | nearly |
| 8 | every number on the page is marked seen, computed or what if; the word "forecast" only for NOAA's of 2010 | in the dye box, Adrift and 2010; the wind view keeps the word for GraphCast's forecast, which is one | yes, in what is new |
| 9 | the 2010 scene names the hour of its images and shows NOAA's forecast beside ours | yes; all 229 images have their hour, 37 also the satellite | yes |
| 10 | all present tests pass; no new failure among the browser checks | 361 Python and 140 browser tests; 12 of 12 damaged-file cases; desktop 1440×860 and 1180×720; seven phone settings in full and three more with the gestures alone. Once, at 320×568 with text at 200%, a tap on the ring chose nothing; repeated, it did. Not run: 1920×1080 and three phone sizes (360×800, 430×932, 568×320) | yes, in what was run |
| 11 | the five minutes run twice in a row from a local copy with the network off | played by a script on the assembled site, every other address blocked: twice on a desktop, once as a phone; no error, nothing asked of others | by script yes; **by a person open** |

Again: `python -m pytest`, `python scripts/run_browser_tests.py`, `python scripts/check_failures.py`, `python scripts/check_desktop.py`,
`python scripts/check_phone.py`, `node research/showcase/rehearse.cjs`. On a computer with a graphics card leave out `--angle swiftshader`, and they are much faster.

**Found on the way, and repaired**

* The fine coast shared a texture unit with the raised sea. Where both were on screen the browser refused to draw the trails.
* On a page that stalls, a tap could be lost, and a hold lifted too early was one no longer. Both are now judged by when they happened. The first of these is on the public site too.
* Pressing a place in the 2010 scene assumed that every event has satellite images. An invented tsunami in the tests showed it.
* Ten failures of the phone check (on `main` as well) and several of the desktop check were the checks' own: finger and mouse waited for the page after every step, or a limit was too short for a machine without a graphics card.

## Order of work

**Before the slides (30 December)** — nothing new on the site. Take today's branch; change the two sentences (see [showcase.md](../showcase.md)); record the talk as a film for safety.

**Before the showcase, in this order; stop wherever time ends, each step stands alone**

1. *Done.* Adrift on the 0.24° currents, like the dye. Small. *It changes the numbers in the talk ("41 of 100"): read them again.*
2. *Done.* The gesture: oil, a person, a raft in the dye's own box. Adrift's panel becomes what *how sure?* opens.
3. *Done.* One coast: the local window, for picture and landing. Repair the false lines on the date line.
4. *Done.* The 2010 scene: hours of the images, NOAA's forecast, the surveyed beaches. The figures on people and animals, checked at the source.
5. **Next.** Try it on the presenting computer and on a real phone; ten minutes each with five people. Then freeze.

**After**

* Oil that ages (2 kB from PyGNOME; light, medium and heavy crude).
* Tōhoku: when would the wave reach you? Then 2004 in its own ocean.
* Currents and dates chosen by the visitor; several current models at once, as NOAA did.
* Borders, off by default. Backtracking as a cloud. Litter with PlasticParcels.
* Wakashio, if someone draws the outlines.

**Already under way, and worth finishing for this:** the real drifters (they are the one test the model passes); the wind switch; frozen currents ("what if the sea stood still?"); GraphCast's wind beside ERA5's, which turns "how good is the forecast?" into "where does the raft go under each?".
**Leave alone for now:** the descent, stretching lines, wind power.

## What could make this wrong

* Nobody outside has used it. Point 1 decides more than any score here.
* The date of the showcase is not known to me, so the order above has no dates.
* If the presenting computer has a weak graphics card, step 2 needs fewer specks.
