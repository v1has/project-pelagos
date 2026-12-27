# What others have built, and what can be checked

27 December 2026. Read for this phase; what came from an abstract or a summary only is marked °.

## In short

* Good tools for **professionals** exist and are free. None of the ones below is made for someone who has never seen a drift model, and none tells its visitor how often it was wrong. That is the open place, and it is where Pelagos already stands.
* Serious services do two things we do not: they **start again from observations every day**, and they use **several current models at once**.
* Planning tools do not ask *where will it go* but *how often would it go there*. That question suits a page without a server: it can be computed beforehand.

## Existing products

| | What it does | What it means for us |
|---|---|---|
| [WebGNOME](https://response.restoration.noaa.gov/webgnome), NOAA | sets up and runs a spill step by step; needs [an application server](https://gnome.orr.noaa.gov/doc/introduction.html) | do not rebuild it. Link to it for real work |
| [TAP](https://response.restoration.noaa.gov/tap) and its web version, NOAA | statistics of hundreds of GNOME runs: which shore is threatened, from where, how soon ([fact sheet](https://response.restoration.noaa.gov/sites/default/files/TAP-fact-sheet-2023.pdf)) | the same idea as our glow along the coasts. TAP uses many seasons; we have **ten days of one January**, so ours is not a risk map |
| [WITOIL](https://witoil.cmcc.it/), CMCC ([Liubartseva 2016](https://nhess.copernicus.org/articles/16/2009/2016/nhess-16-2009-2016.html)) | MEDSLIK-II on request in a browser, with uncertainty | runs on their servers |
| [INCOIS OOSA](https://oosa.incois.gov.in/OOSA/aboutOOSA.jsp) ([report](https://services.incois.gov.in/documents/TechnicalReports/ESSO-INCOIS-ISG-MOG-TR-03-2017.pdf)) | GNOME for the Indian Ocean and the coast guard | the same |
| [PlasticParcels](https://joss.theoj.org/papers/10.21105/joss.07094) | plastic of many kinds in Parcels: sinking, fouling, waves | for litter we would take this, not invent it. Years, not days |
| [TsunamiLab](https://inria.cl/en/tsunamilab), [joshburkart/tsunami](https://github.com/joshburkart/tsunami) | tsunamis one can play with in a browser | shows that it runs in a page, and that it is no longer new |

## Papers

| | Found | For us |
|---|---|---|
| [French-McCay et al. 2021](https://www.frontiersin.org/articles/10.3389/fmars.2021.618463)° | their model oiled about 2600 km of shore, surveys about 2100 | total length can agree while places do not. We tested places |
| [Nixon et al. 2016](https://repository.library.noaa.gov/view/noaa/13772)° | 2113 km oiled of 9545 surveyed | the shore record is good enough to score with |
| [Röhrs et al. 2018](https://os.copernicus.org/articles/14/1581/2018/) on NORSE2015 | mixed-down oil and floating oil went different ways; water content had to be adjusted to match | a surface model must not speak about hours |
| Brekke et al. 2021, [10.1029/2020JC016499](https://munin.uit.no/handle/10037/20491)° | several radars and OpenOil together | the area seen depends on the sensor. Our audit found the same in 2010 |
| [MEDSLIK-II, 2013](https://gmd.copernicus.org/articles/6/1871/2013/gmd-6-1871-2013.pdf) | starting again from observations, about daily, is needed | "72 hours" is long. 24 hours would be the more honest default for oil |
| [Breivik et al. 2025](https://www.sintef.no/en/publications/publication/0198cc435a4c-9cb8252a-b617-4bf7-9672-81f348ebd55c/), Bayesian backtracking° | running back needs many runs and a prior, not one line backwards | "where did this come from?" is a fine later question. Not as a line |
| [Hole et al. 2019](https://doi.org/10.3390/jmse7100329) | see [audit-results.md](../experiments/audit-results.md) | reproduced its arithmetic; its archived May run holds no wind |

## What can be checked with open observations

| Claim | Observations | State |
|---|---|---|
| water carries things there | NOAA drifters, GLAD, LASER | **checked**, better than staying put |
| oil goes there | outlines of 2010 | **cannot be settled** with these outlines |
| this coast gets oiled | shore surveys of 2010 | **checked**: better than nearness, not better than staying put |
| slicks over hours | NORSE2015 | **checked: fails** |
| oil of this kind ages so | PyGNOME and ADIOS | compared with another model only |
| a tsunami arrives then | tide gauges | **checked**: 3.4 % for 2011; 2004 fails outside its own ocean |
| a storm surge is this high | Amphan, gauges | not tried: needs tide, surge and shallow-water depths together |
| people and rafts drift so | leeway tables | published values, not tested by us |
