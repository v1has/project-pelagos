# What becomes of oil: what the page may say

29 December 2026, written before the scenes were wired into the story. The runs are those of branch `research/oil-transport-investigation` (2e8fc40), [report 09](../research/oil-transport/09-colab-real-model-results.md) there. Pelagos adds no model of its own; `scripts/build_fate.py` only copies numbers, and `web/data/shores/fate.json` names the checksum of every file they came from.

## The questions

1. The satellites lost sight of the oil of 2010. Where can oil go? (the sea, cut open)
2. How well is that known? (two established models, side by side)
3. Has anybody tried it? (NORSE2015: oil let out on purpose, and watched)
4. So what may one say about "where would it go from here"? (the 72 hours that were there before, now with a reason for their doubt)

## Rules

1. **Four voices, never mixed.** Orange: seen (radar outlines). Turquoise: a model's word, with the model's name on it. Magenta: what the visitor lets happen. Pale gold: oil inside a model's picture; each speck is one of 1 000 cubic metres.
2. **Two models are two answers, not a range.** No "between 2 and 58", no band, no average, no bar with ends. Nobody has shown that the truth lies between them, and one of them, or both, may be wrong. The research notes call the pair an envelope; the page does not.
3. **Not the oil of 2010.** The runs are of 1 000 cubic metres of a generic oil in water of 25 degrees with a steady wind. The page says so.
4. **Numbers only where the runs have them**: 0, 4, 8, 12 m/s; 24, 48, 72 hours. Between two times the specks move evenly, which is drawing. There is no wind between the four steps.
5. **Above 12 m/s nothing is shown.** PyGNOME's account does not close there (at 20 m/s up to 41 of 100 parts are missing, booked as neither afloat, evaporated nor dispersed). At 12 m/s with light oil 3 of 100 are missing; those specks are not drawn, and the numbers on the page do not add up to 100. The page says why.
6. **Depth is drawn, not computed.** The runs kept how much is mixed in, not how deep. The page says so where it is seen. The same holds for the shape of the patch, the height of the vapour and the waves on the two blocks of sea (`block.js`): of all that, only the numbers of specks are the models'. The blocks have no scale for that reason. Both are drawn by the same rule, with the same waves for the same wind, so that nothing differs but the models.
   The North Sea is a chart that lies on the water and is looked at from the side. A bar of length on the page would be wrong in such a view; at first the water therefore carried squares of 2 km. Since 29 December a bar with a mark for the north lies on the water itself, in the same perspective, and the three distances that matter stand in the picture in kilometres. The waves, the moon, the sheen of the oil and the light of the radar are drawn, and the page says so; the outlines are the measured ones.
7. **"Mixed in" is not "gone" and not "harmless".** It is said that no satellite sees it. What it does to life down there is not in these data, and not claimed.
8. **Water in the oil.** Both models let light oil take up water until nine parts of ten are water, so what floats is ten times the volume of its oil. Ship's fuel (bunker C) takes up none in these runs. This is a property of the oils in the models' library, not a measurement.
9. **NORSE2015 is a miss, and is told as one.** The oil moved 0.8 to 1.4 km between the first and the last picture. The models end 7.5 to 9.1 (PyGNOME) and 5.0 to 8.4 km (OpenOil) from it. *It stays where it is* would have been closer for all four slicks.
10. **The reason given is no bigger than the evidence.** The ocean data have no tide; drifting buoys there show one that explains 68 and 83 % of the error in speed of two of them. But a tide added afterwards did not bring the model tracks closer, and the page says that too. Letting waves press oil under brought OpenOil from 9.1 to 5.0 km for the plant oil and from 9.0 to 6.5 for the lightest mixture; for the two heavier ones it changed nothing.
11. **Four slicks on one day are one case.** No percentage of skill is drawn from it.
12. Tests against drifting buoys are not brought in as proof for oil. Buoys are not oil.
13. The slick that both models are shown for is *plant oil* (Radiagreen ebo, 0.2 cubic metres), not crude. The bundled event of the research branch calls it "light crude" in one place; the release record of the experiment says otherwise.

## Left out, and why

* **Oil on the shore.** In the 72-hour hindcasts the share stranded cannot be used (OpenOil reports none where first contact is known; PyGNOME ran without a coast). Shore stays with the records of 2010: 15 177 walks along it, and where they found oil.
* **Other real spills** (Wakashio, Hebei Spirit, Emirates, Cyprus): all models with currents are poor there, for want of coastal currents. A map of them would look like knowledge.
* **The bundled North Sea event** itself: its outlines are rounded to 0.01 degree (1.1 km, and the slicks are 1 km long), and the time step of OpenOil's track is stored as 0. The scene uses the outlines of the original archive and the tracks as they left the runs.
* **"Weathering envelope"** as a term or a picture: rule 2.
