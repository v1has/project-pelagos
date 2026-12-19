# Where the sea on the map has no data

**Question.** The globe shows no currents in the Caspian Sea. Is the water calm, is it land to the model, did something fail to load, or is there no data?

**Answer.** There is no data, at the source. HYCOM GOFS 3.1 does not contain the Caspian Sea.

| check | result |
|---|---|
| our artifact, 0.24° sampling | 0 of 745 Caspian cells have a value, the same at all 41 steps |
| HYCOM server, full 0.08° resolution, same time | `water_u`, `water_v`: 34 680 of 34 680 cells are the fill value; `surf_el` and `water_temp` as well |
| share of cells with data, server against ours, 12 other seas | equal within about 3 points (Black Sea 71/73 %, Baltic 27/28 %, Red Sea 23/23 %, Persian Gulf 41/42 %), so sampling does not lose seas |
| wind and seafloor at the same place | present, so nothing is wrong with the drawing |

We found no HYCOM document that states this. It is what the server returns.

## Four different things that can look the same

| | how often | how the viewer tells |
|---|---|---|
| **outside the model** | 0.91 % of the map's water: the Caspian (395 000 km²), the sea under the Antarctic ice shelves (more than 700 000 km²), Lake Maracaibo, some river mouths and narrow straits | fine hatching on the globe; in words at a place |
| **calm water** | a speed below 1 cm/s at one moment: 0.94 % of values. Averaged over ten days: 0.21 % of cells; exactly zero in one cell | has a number, and the word "calm" |
| **land in the model** | where the model's coast differs from the map's by a cell or so | "the model's coast is here, a little off the map's" |
| **not loaded, or failed** | | "loading", or the error by name |

The hatching marks map water more than one cell (0.24°) away from any value (`pelagos/coverage.py`, layer `coverage`). Nothing is filled in: no interpolation across a gap, no borrowed values.

The Great Lakes are drawn as land, as the base map has them; the model does not contain them either.
