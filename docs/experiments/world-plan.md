# What may be said about cities and about the whole Earth

28 December 2026, branch `exp/one-world`. These are rules for language, not a test that can be passed or failed: nothing here predicts anything. They were followed while the scenes were made and written down here at the end of that work, not before it. (Where the project tests a prediction, the rules come first: `arrivals-plan.md`, `adrift-plan.md`.)

## The ground

| | |
|---|---|
| Source | DeltaDTM v1.1 (Pronk et al. 2024): Copernicus DEM with buildings and trees removed, corrected with ICESat-2 and GEDI. Cells of 1 second north-south, up to 30 m high ground |
| Its error | mean absolute error 0.45 m; 91 % of cells within 1 m |
| Zero | the geoid EGM2008, not the sea at that place |
| What that hides | the real sea stands on average some 0.3 m above the geoid, in South-East Asia up to 1 m. So the page's cities look *higher* than they are |

1. **Whole metres only.** The error is about half a metre, so nothing finer than a metre is said of the ground, and shares are given in hundredths of the picture, not of the city's borders.
2. **"Lies lower than", never "will be flooded".** Ground lower than a level is not flooded by it: dykes, walls, gates and slopes stand between. The page has no flood model for these six cities and says so by its words.
3. **A dyke is said in the same breath.** Amsterdam's scene shows that it lies low *and* why it is dry. "Take the dykes away" is drawn in the colour of a what-if.
4. **No ranking of danger.** The six cities stand in an order that tells a story: one that lives below the sea, two that sank, one that shut a gate, one that was built on water, one that has read the sea longest. By the share of ground lower than two metres Venice would come before Jakarta. A true ranking would need tides, storms, defences, money and people, each with its own error. We have not made one, and the page does not claim one.
5. **Land that sinks and sea that rises are kept apart.** A tide gauge feels both. Jakarta's and Shanghai's numbers are about the ground.
6. **Each city has one subject**, and the subject has a source outside the elevation data.

| City | Subject | Source |
|---|---|---|
| Amsterdam | lives lower than the sea | [PBL](https://www.pbl.nl/en/correction-wording-flood-risks-for-the-netherlands-in-ipcc-report): 26 % of the country lies below sea level |
| Jakarta | the ground sinks faster than the sea rises | [Jakarta Post, January 2026](https://www.thejakartapost.com/indonesia/2026/01/13/jakarta-sinks-deeper-as-subsidence-worsens-flood-risks), figures of BRIN |
| Shanghai | it sank, and almost stopped | [review, 2019](https://pmc.ncbi.nlm.nih.gov/articles/PMC6696418), [IAHS 2020](https://piahs.copernicus.org/articles/382/831/2020/) |
| Venice | a hundred years of high tides, and a gate | [ISPRA, tides of 110 cm and more, 1924 to 2025](https://indicatoriambientali.isprambiente.it/en/node/5087); [MIT, March 2025](https://mit.gov.it/comunicazione/news/mit-con-il-centesimo-sollevamento-del-mose-altro-salvataggio-per-venezia) |
| Mumbai | seven islands made into one | [TIFR](https://theory.tifr.res.in/bombay/physical/geo/7islands.html) |
| New York | the sea, read since 1856 | PSMSL gauge 12, 2.94 mm a year |

Left out for lack of what the scene would need: street-level flood maps for cities outside the United States that may be redistributed. Aqueduct Floods and CoastalDEM were looked at; the first is too coarse for a street (1 km), the second may not be passed on. So the *street* one can stand in is still in one of the five American towns, for which NOAA has maps made with laser heights. That is a limit of open data, and New York leads there.

## The tides of Venice

A flash is one tide of 110 cm or more in the town, 1924 to 2025. Which day of the year it was is not in the table; the flashes of a year are spread evenly over it. Since 2020 the gates keep tides out: solid strokes are tides in the town, hollow ones tides at sea.

## The climb, and the sea at any height

7. **The climb is geography.** Heights from ETOPO 2022 in cells of a quarter degree, drawn 14 times too tall, and the page says so. A quarter degree cannot show a summit or a valley: Everest (8 849 m) and Lhasa (3 650 m) carry their surveyed heights.
8. **Three kinds of level, never mixed:**
   * −130 m, twenty thousand years ago: *reconstructed* from corals and old shores ([Lambeck et al. 2014](https://pmc.ncbi.nlm.nih.gov/articles/PMC4234583)).
   * +70 m, all the ice there is: *an upper limit*, thousands of years away ([USGS](https://www.usgs.gov/faqs/how-would-sea-level-change-if-all-glaciers-melted)). In the same breath stands what is expected by 2100: some decimetres to about a metre, two metres cannot be ruled out ([IPCC AR6](https://sealevel.nasa.gov/ipcc-ar6-sea-level-projection-tool/)).
   * above 70 m: *no such water exists*. From there the scale is magenta, the colour of a thought experiment, and the page says how many oceans it would take.
9. **Bathtub and nothing else.** A level is one height everywhere on today's ground. Under so much water the floor would sink, coasts would move and gravity would shift; none of it is computed.
10. The shares of land and the oceans of water are counted from the page's own heights, by the page (`hypsometry` in `web/src/climb.js`; test "planet: on the heights of the page").
