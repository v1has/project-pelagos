# Attribution and third-party terms

Pelagos code is MIT-licensed (see `LICENSE`). It depends on, reuses ideas from, or
displays data from the works below. Their terms apply to those parts.

## Models and code

* **GraphCast / WeatherNext** — Google DeepMind. Code: Apache 2.0. Model weights:
  the README at our pinned commit (tag v0.2) states **CC BY-NC-SA 4.0**; the current
  repository README (2026-08-06 update) states the weights licence was replaced by terms
  that permit commercial use. The GraphCast_small checkpoint file itself embeds
  **CC BY-NC-SA 4.0** (verified 2026-12-18 by loading it). Pelagos is non-commercial
  research, which is within both, and always credits Google DeepMind. The licence string
  embedded in the checkpoint (`ckpt.license`) is copied into every artifact manifest so
  each output carries the exact terms it was produced under. Not an official Google product; GraphCast outputs
  are not endorsed by any meteorological agency and do not replace official warnings.
  Weights are downloaded at run time and never committed to this repository.
  Lam, R. et al. (2023). *Learning skillful medium-range global weather forecasting.*
  Science 382, 1416–1421. doi:10.1126/science.adi2336 · arXiv:2212.12794.
  Repository: https://github.com/google-deepmind/weathernext (pinned commit
  `08cf73625c9d12bd9aaa038868bcb2fe488f2a22`).

## Data

* **ERA5** — Hersbach, H. et al. (2020), Q. J. R. Meteorol. Soc. 146, 1999–2049.
  Contains modified Copernicus Climate Change Service information. Accessed through the
  GraphCast example dataset.
* **HYCOM** — HYCOM consortium, GOFS 3.1 (GLBy0.08/expt_93.0), https://www.hycom.org;
  "Approved for public release. Distribution unlimited." `web/data/layers` holds its
  sea-surface height at one time, and two quantities Pelagos computed from its currents.
* **NOAA Global Drifter Program** — 6-hourly interpolated drifter positions and drogue
  records, Lumpkin, R. and Centurioni, L. (2019), NOAA National Centers for Environmental
  Information, doi:10.25921/7ntx-z961. CC BY 4.0. `web/data/drifters.json` holds a subset:
  positions of quality-controlled drifters in January 2022, beside Pelagos model tracks.
* **Drifters without a drogue** — the same NOAA record. `web/data/adrift/buoys.json`: 852 of them, 1–11 January 2022.
* **Oil of the Deepwater Horizon** — NOAA/NESDIS Satellite Analysis Branch, daily composite outlines, May–August 2010,
  archived as NCEI accession 0163807, https://accession.nodc.noaa.gov/0163807. A work of the US government.
  `web/data/events/dwh-2010` holds the outlines of 229 single images, simplified.
* **Shoreline surveys (SCAT) of the Deepwater Horizon** — NOAA, NCEI accession 0163818, https://accession.nodc.noaa.gov/0163818. A work of the US government. Same folder, gathered by cells.
* **NOAA's trajectory maps of 2010** — NOAA Office of Response and Restoration, https://response.restoration.noaa.gov/node/817. Two of them, traced from the published files. Same folder.
* **PyGNOME** 1.1.23 (NOAA, public domain) and **OpenDrift/OpenOil** 1.14 (Dagestad, K.-F. et al. 2018, Geosci. Model Dev. 11, 1405–1420; GPL-2.0) — two runs of each by us.
  Only the paths they gave are shipped, none of their code. NOAA and MET Norway have not looked at them.
* **What the spill did to people and animals** — Deepwater Horizon Natural Resource Damage Assessment Trustees (2016), final assessment, chapter 4; US Chemical Safety Board.
* **HYCOM Gulf of Mexico reanalysis** — GOMu0.04/expt_50.1, https://www.hycom.org. `web/data/events/dwh-2010` holds
  six days of it, with ERA5 wind (Copernicus, as above).
* **Natural Earth** 1:10m land, small islands, states and provinces, populated places — public domain, https://www.naturalearthdata.com.
  `web/data/shore` holds the shapes of land and lakes (`coast.bin.gz`), a 0.05° mask and names made from them.
* **Windage and leeway** — oil: NOAA GNOME technical notes. Person and life raft: Allen, A. A. (2005), *Leeway Divergence*, US Coast Guard
  CG-D-05-05, values as tabulated in OpenDrift (`OBJECTPROP.DAT`); the report itself was not consulted. No code was taken.
* **SRTM15+ v2.7** (seafloor and land) — Tozer, B. et al. (2019), *Global Bathymetry and
  Topography at 15 Arc Sec: SRTM15+*, Earth and Space Science 6, 1847–1864,
  doi:10.1029/2019EA000658. https://topex.ucsd.edu/WWW_html/srtm15_plus.html. Pelagos ships a
  0.2° average. OpenTopography lists version 2.5.5 under CC BY 4.0; for 2.7 we found no
  separate licence statement and follow the same terms.
* **EGM2008** (geoid) — Pavlis, N. K. et al. (2012), J. Geophys. Res. 117, B04406,
  doi:10.1029/2011JB008916; U.S. National Geospatial-Intelligence Agency. Both grids were
  taken from the data server of the Generic Mapping Tools,
  https://www.generic-mapping-tools.org/remote-datasets/, where no licence is stated for them.
* **USGS earthquakes** — U.S. Geological Survey, ANSS Comprehensive Catalog of Earthquake
  Events and Products, https://earthquake.usgs.gov/data/comcat/. `web/data/layers/quakes.json`
  holds one month of it: place, depth and magnitude, 4.5 and above.
* **Natural Earth** — 1:50m coastline and land, public domain,
  https://www.naturalearthdata.com; taken from github.com/nvkelso/natural-earth-vector at
  commit ca96624a56bd078437bca8184e78163e5039ad19 (blob hashes checked) and packed into
  `web/assets/basemap.bin` by `scripts/build_basemap.py`.
* **Geologica** — typeface of the headings, copyright 2020 The Geologisk Project Authors
  (https://github.com/monokromskriftforlag/geologisk), SIL Open Font License 1.1; the licence
  stands beside the file in `web/fonts/geologica-OFL.txt`. Latin part as served by Google Fonts (v5), unchanged.
* **The earthquake of 11 March 2011** — finite-fault solution, U.S. Geological Survey, https://earthquake.usgs.gov. Seafloor movement after Okada, Y. (1985), Bull. Seism. Soc. Am. 75, 1135–1154, computed by Pelagos.
* **The wave as it was measured** — DART buoys, and heights at coasts from the Global Historical Tsunami Database, NOAA National Centers for Environmental Information, https://www.ncei.noaa.gov/products/natural-hazards/tsunamis-earthquakes-volcanoes/tsunamis. Works of the US government.
* **Animals found in 2010** — birds: US Fish and Wildlife Service, *DWH NRDA Collected Dead Birds*, https://catalog.data.gov/dataset/dwh-nrda-collected-dead-birds. Turtles, dolphins and waters closed to fishing: NOAA/NCEI, https://www.nodc.noaa.gov/deepwaterhorizon/.
  Areas checked against NOAA Fisheries, *Size and Percent Coverage of Fishing Area Closures*. Works of the US government. `web/data/shores/life.json`.
* **Oil let out on purpose, North Sea, 10 June 2015** — Brekke, C. et al. (2020), *The Norwegian Radar Oil Spill Experiment in 2015 (NORSE2015)*, DataverseNO, doi:10.18710/OXBB8M, CC0 1.0. The outlines were drawn by hand on UAVSAR radar pictures (NASA/JPL); see Jones, C. E. et al. (2016), doi:10.1002/2016JC012113.
  Changed: thinned to 12 m, in metres from the place of the plant oil. `web/data/shores/fate.json`
* **What becomes of oil** — runs of PyGNOME 1.1.23 and OpenOil 1.14.13 with generic oils of the ADIOS database, and of both for NORSE2015 on HYCOM currents and ERA5 wind, made by us on branch `research/oil-transport-investigation`. Same file; written by `scripts/build_fate.py`.
* **Oil slicks 2019–2022** — iMAGINE oil spill set, Zenodo 11354663, https://zenodo.org/records/11354663, CC BY-NC 4.0. Used to test the drift only; no outline is in this repository or in the page.
* **Earlier spills** — ITOPF tanker spill statistics, https://www.itopf.org, and NOAA IncidentNews, https://incidentnews.noaa.gov. Names, places, years and rounded amounts only.
* **Tide gauges of the world** — Holgate, S. J. et al. (2013), *New Data Systems and Products at the Permanent Service for Mean Sea Level*, J. Coastal Research 29(3), 493–504, doi:10.2112/JCOASTRES-D-12-00175.1; Permanent Service for Mean Sea Level (PSMSL), 2026,
  relative sea-level trends, table extracted from the database on 19 January 2026, https://psmsl.org/products/trends/. Not corrected for the movement of the land; PSMSL asks not to use them for planning.
* **Sea-level maps of five towns** — NOAA Office for Coastal Management, *Sea Level Rise Viewer*, https://coast.noaa.gov/slr. Tide gauges, trends and flood days: NOAA CO-OPS, https://tidesandcurrents.noaa.gov. Streets and water: US Census Bureau, TIGERweb. Works of the US government.
* **Ground of six cities** — DeltaDTM v1.1, Pronk, M. et al. (2024), *DeltaDTM: A global coastal digital terrain model*, Scientific Data 11, 273, doi:10.1038/s41597-024-03091-9; data https://data.4tu.nl/articles/21997565, CC BY 4.0.
  Changed: averaged onto 640 × 640 cells and rounded to 25 cm. Produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved. `web/data/cities/`
* **Streets of six cities** — © OpenStreetMap contributors, https://www.openstreetmap.org/copyright, Open Database License 1.0, taken on 28 December 2026 and thinned. The street part of `web/data/cities/*.bin.gz` is a derived database under the same licence.
* **Lights of the Earth at night** — NASA Earth Observatory / Black Marble, through NASA GIBS, https://earthdata.nasa.gov/gibs. `web/assets/night.jpg`
* **High tides of Venice, 1924–2025** — ISPRA, https://indicatoriambientali.isprambiente.it/en/node/5087: *Elaborazione ISPRA su dati ISPRA e Centro Previsioni e Segnalazioni Maree del Comune di Venezia*. Numbers per year in `web/src/climb.js`.
* **Copernicus Marine** (planned) — E.U. Copernicus Marine Service Information,
  product DOIs recorded per artifact.

## Used for the comparison of oil models only (`research/oil`, not part of the site)

- OpenDrift/OpenOil 1.14.13, MET Norway, GPL-2.0 (Dagestad et al. 2018, https://doi.org/10.5194/gmd-11-1405-2018). Installed from conda-forge and called; none of its code is in this
  repository.
- PyGNOME 1.1.23, NOAA Office of Response and Restoration, Unlicense; ADIOS Oil Database through `adios_db` 1.2.7, CC0.
- HYCOM-TSIS 1/100° Gulf of Mexico reanalysis, COAPS/FSU, https://www.hycom.org/data/gomb0pt01/gom-reanalysis, doi:10.7266/N7X63JZ5.
- From GRIIDC (CC0): GLAD drifters, Özgökmen (2013), doi:10.7266/N7VD6WC8; LASER drifters, D'Asaro et al. (2017), doi:10.7266/N7W0940J; output of Hole et al. (2019), doi:10.7266/n7-11g0-cq20.
- Hole et al. (2019), The DeepWater Horizon Oil Slick, https://doi.org/10.3390/jmse7100329.

## Used for tests and audits only (`research/events`, `research/audit`, `research/geography`, not part of the site)

- NOAA NCEI: shoreline surveys 0163818 and satellite outlines 0163807 of the Deepwater Horizon; NCEI/WDS Global Historical Tsunami Database, doi:10.7289/V5PN93H7. US government.
- NOAA OR&R: trajectory forecast maps of 2010. NOAA NDBC: buoy winds. NOAA Global Drifter Program: drifters of 2010. US government.
- NORSE2015, doi:10.18710/OXBB8M, CC0. SRTM15+, Tozer et al. (2019), doi:10.1029/2019EA000658.
- GSHHG 2.3.7, Wessel and Smith (1996), LGPL: to measure other coasts against; none of it is in this repository.

## Python dependencies

Installed from PyPI, not vendored. Versions are those verified on 2026-12-18.

| Package | Version | Licence |
|---|---|---|
| numpy | 2.5.5 | BSD-3-Clause (and bundled permissive licences) |
| xarray | 2026.2.0 (pinned for graphcast) | Apache-2.0 |
| pandas | 3.1.2 | BSD-3-Clause |
| netCDF4 | 1.7.5.1 | MIT |
| h5netcdf | 1.9.0 | BSD |
| psutil | 7.2.2 | BSD-3-Clause |
| jax / jaxlib | 0.12.1 | Apache-2.0 |
| dm-haiku | 0.0.17 | Apache-2.0 |
| jraph | 0.0.6.dev0 | Apache-2.0 |
| chex | 0.1.92 | Apache-2.0 |
| dm-tree | 0.1.10 | Apache-2.0 |
| dask | 2026.11.0 | BSD-3-Clause |
| scipy | 1.18.1 | BSD-3-Clause |
| trimesh | 5.2.5 | MIT |
| rtree | 1.4.1 | MIT |
| typing_extensions | 4.16.0 | PSF-2.0 |
| pytest (dev) | 9.2.0 | MIT |
| graphcast (pinned commit) | 0.2 | Apache-2.0 |

All are compatible with distributing Pelagos under MIT.

## Visualization references (studied, not copied)

* `cambecc/earth` (Earth Nullschool) — MIT — visual language of particle flow on a globe.
* `mapbox/webgl-wind` — ISC — GPU particle state in textures.
* `TheBeachLab/maplibre-wind-gl` — MIT — particles on a globe projection.
* `brendan-duncan/earth_explorer` — MIT — WebGPU Earth rendering.

If any code from these is adapted, the file will say so and carry the original notice.
