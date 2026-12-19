# Audit of `exp/pelagos-futures`

2026-12-19. Neon's branch (`d65cd4d`) proposed new layers and interactions with a research report. Its
numbers were recomputed here from the sources with separately written code before anything was used.
The branch was **not merged**. Scripts: [`verify_futures.py`](../../scripts/verify_futures.py),
[`fetch_layer_sources.py`](../../scripts/fetch_layer_sources.py); methods in `pelagos/airsea.py`,
`pelagos/stretching.py`, `pelagos/diagnostics.py`; tests in `tests/test_instruments.py`.

**In short: the arithmetic is right almost everywhere. Three of its interpretations are not.**

| Finding on the branch | Recomputed | Verdict |
|---|---|---|
| Sea height matches HYCOM | 45 points fetched again: rms 1.07 cm, largest 3 cm | confirmed |
| Currents follow the slope of the sea, r = 0.774 | r = 0.774 from 520 797 points | confirmed, with a limit below |
| Wind power 5.27 TW, 6.02 over still water | 5.28 and 6.07 TW at twice the resolution | confirmed |
| That loss is "eddy killing" | 63 % of it falls on the ten-day mean current | **wrong label** |
| FTLE values | r = 1.000, largest difference 0.0007 per day | confirmed |
| Dye gathers on backward FTLE ridges | it does not, in 232 drops | **wrong** |
| FTLE predicts where drifter forecasts fail | correlation 0.25 [0.10, 0.40] | **not shown to add anything** |
| Elevation is SRTM15+ V2.5.5 | it is v2.7 | corrected |

## Wind power and the moving sea

Wind stress depends on the wind *relative to the water*, so a current that runs with the wind is pushed
less. Over ten days the model ocean receives 5.28 TW; the same wind over still water would give 6.07 TW.
The difference, 13 %, holds under three drag laws (12.6 to 13.0 %).

The difference can never be positive: it follows from the formula, and is not a discovery about the data.
And most of it is not about eddies. Of the total, 63 % falls on the ten-day mean current, 21 % lies within
10° of the equator and 5 % poleward of 60°. Studies with coupled models do find that this feedback weakens
eddies ([Renault et al. 2016](https://open.uct.ac.za/items/aaa68858-bf5e-4815-8e8d-f65a94851a69), for
California). Ten days of two unconnected products cannot show it, so Pelagos calls the quantity what it is:
the power *taken back because the water moves*.

Left out: sea ice, waves, gusts, and wind detail below 1°. HYCOM was not driven by this ERA5 wind.

## Stretching (FTLE)

The finite-time Lyapunov exponent says how fast neighbours part over 72 hours. The branch read its backward
form as "lines where material gathers", and an earlier prototype asked visitors to see dye collect there.
We poured 232 patches of dye and looked:

* Dye does not move onto backward ridges. Its mean rank on the field went from 0.558 to 0.557.
* The long axis of the dye is barely aligned with them: 38° in the median, where chance gives 45°.
* Forward stretching at the place of release **does** predict how far a patch is drawn out: rank
  correlation 0.80.

So the stop is called "Where water parts", shows the forward field, and makes only the claim that held. The
backward field is in the notes with the result of this test beside it.

Against 171 real drifters, high FTLE goes with larger forecast error, but how far the *model's own* buoy
moved predicts the error better (0.38). With that accounted for, 0.16 [0.003, 0.31] is left. It is not used.

## Sea height and currents

Away from the equator, the slope of the sea and the Earth's rotation explain 61 % of the variance of the
model's surface current (78 % where it exceeds 0.5 m/s). Both fields come from the same model, so this
shows the model obeys the balance it was built with. It is not evidence about the ocean.

## Seafloor and geoid

* Much of the mapped seafloor is *inferred from satellite gravity* where no ship has sounded. Matching
  seafloor against gravity therefore partly compares a thing with itself.
* The source grids are smoothed (78.6 km Gaussian filter for the 15′ geoid), which flattens narrow features.
* The low in the geoid south of India is not a hole. It is level there, and nothing flows into it.
* The earthquakes are one month of one catalogue. They show where the plates bend, not how often they break.

## What was taken, changed and left

| Taken | Changed on the way | Left for now |
|---|---|---|
| geoid, elevation, sea height | one averaged file each, checked by hash, loaded when needed | free-air gravity: says little that the seafloor does not |
| FTLE and dye | dye moved from a panel to holding the water; claim corrected | f/H contours: needs more explanation than it repays |
| wind power, relative wind | twice the resolution; renamed | dashboards of live feeds |
| cross-sections | from a chart beside the globe to a cut in the globe | the rendering code, which was written again |
