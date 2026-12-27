# Where is the coast? An audit

27 December 2026. Numbers in [geography.json](geography.json); tools in [research/geography](../../research/geography). Nothing on the site was changed.

## What was built (December 2026)

One set of shapes now serves the picture and the landing: `scripts/build_coast.py` packs Natural Earth 1:10m into `web/data/shore/coast.bin.gz` (0.6 MB, fetched
only near a coast). `pelagos/coast.py` and `web/src/coast.js` turn it into the same land cells of about 1 km around the place one looks at; the globe draws them,
and dye, oil, people and rafts stop at them. In all six hard places every cell and every landing is the same in Python and the browser (`tests/test_coast.py`,
`web/tests/drift-tests.js`). Trails of the currents are cut at the same coast.

Still so: far away the globe shows the 1:50m coast; the glow along the coasts uses the 0.05° grid; there are no borders; inlets narrower than about 1 km are closed;
and the sea data themselves end some 10 to 25 km before many coasts, where the nearest current is carried on. The rest of this page is the audit as it was written before.

## In short

* You were right. The globe draws one coast (Natural Earth 1:50m) and lands oil on another (1:10m, 0.05° cells). In the Aegean alone 3100 km² are drawn as land where oil floats, and 5800 km² are drawn as sea where oil lands.
* The biggest visible fault is missing islands: 1:50m draws 1 of the 176 Maldivian islands that 1:10m has. The landing grid has them, at 43 times their size.
* A finer texture for the whole globe is the wrong cure: 134 MB at 16 384 pixels and still 2.4 km per pixel.
* **Chosen: one source, 1:10m, for both; the globe as it is from afar, and one local window of 0.01° cells near the visitor, used for the picture and for the landing.** Built as a prototype: 20 to 55 ms and 1.4 MB for the world. Python and the browser agree in every cell of six places.
* It makes the picture honest. It hardly changes the results: 98 of 100 paths end the same way.

## How far off is it?

Against 12 959 places where people stood on the shore (US Gulf coast):

| | Median, km | Within 1 km | gzip, kB |
|---|---|---|---|
| **1:50m, drawn now** | 1.94 | 32 % | 147, part of 414 |
| **1:10m** | 0.63 | 69 % | 1014; 829 at 0.002°; 469 at 0.01° |
| GSHHG intermediate | 0.27 | 92 % | 848 |
| GSHHG high | 0.17 | | 3084 |

GSHHG is more exact and its licence is the LGPL. It can be used, but 1:10m is in the project already, is in the public domain, and the difference (0.4 km) is far below the 10 km and more by which the drift itself is wrong.

## Hard places

| | Found |
|---|---|
| **Islands** | not drawn: 1990 of 2148 below 1 km², 1846 of 2840 of 10 to 100 km², 90 of 1154 of 100 to 1000 km², none larger. Aegean 68 of 111, Philippines 111 of 180, Bahamas 55 of 89, Tuvalu 10 of 13 |
| **Straits** | landing grid: Bosporus and Kanmon closed. Drawn texture, desktop: also Dardanelles, Messina, Øresund, Magellan; phone: also Gibraltar, Bonifacio, Tsugaru, Great Belt. In the window of 0.01° only Bosporus and Kanmon stay closed |
| **Date line** | land is right on both sides; **11 false lines** are drawn along 180° |
| **Poles** | both sets agree. The Ross Ice Shelf is sea in both |
| **Holes, topology** | Caspian right. Great lakes count as land in both. 7 of 1422 rings cross themselves, without visible effect |
| **Edges of the texture** | 9.8 km per pixel on a desktop, 19.6 on a phone: this is why colour runs over the coast when one looks closely |

## What else was tried

| | Why not |
|---|---|
| larger textures everywhere | 34 MB at 4.9 km per pixel, 134 MB at 2.4 |
| 1:10m shapes drawn everywhere | the page loads about 6 MB; this adds 0.8 to 1 MB for everyone and helps only near the coast. It loads when someone comes close instead |
| landing by exact shapes instead of cells | cells of 0.01° (1 km) already sit far below the error of the drift |
| landing at 0.01° for the whole world | 0.05° against 0.01°: ashore 7.0 % against 7.9 %, landing places 2.1 km apart at the median. Not worth 25 times the data; the window gives it where one looks |

## Borders between countries

Natural Earth 1:50m: 390 lines, 31 kB. That is cheap. The question is not size: **35 of the 390 are marked disputed, indefinite, a line of control or undetermined**, and the source asks to verify them.
Suggested: off by default; only near the coast where something lands; disputed lines dashed; the source named. Names of places already say which coast it is. Not needed for the showcase.

## Limits

Measured against surveys on one coast. The window is 12° wide; paths that leave it land on the 0.05° grid. The trails of the current still cross small islands, because the ocean model has no land there. Both sets treat a coast as fixed; tides and mudflats are not in them.
