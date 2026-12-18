# Attribution and third-party terms

Pelagos code is MIT-licensed (see `LICENSE`). It depends on, reuses ideas from, or
displays data from the works below. Their terms apply to those parts.

## Models and code

* **GraphCast / WeatherNext** — Google DeepMind. Code: Apache 2.0. Other materials:
  CC BY 4.0. Model weights: terms stated in the weathernext README (updated 2026-08-06
  to permit commercial use) and embedded in each checkpoint (`ckpt.license`, copied into
  every artifact manifest). Not an official Google product and not endorsed by any
  meteorological agency.
  Lam, R. et al. (2023). *Learning skillful medium-range global weather forecasting.*
  Science 382, 1416–1421. doi:10.1126/science.adi2336 · arXiv:2212.12794.
  Repository: https://github.com/google-deepmind/weathernext (pinned commit
  `08cf73625c9d12bd9aaa038868bcb2fe488f2a22`).

## Data

* **ERA5** — Hersbach, H. et al. (2020), Q. J. R. Meteorol. Soc. 146, 1999–2049.
  Contains modified Copernicus Climate Change Service information. Accessed through the
  GraphCast example dataset.
* **HYCOM** (planned M4) — HYCOM consortium, GOFS 3.1 analysis, https://www.hycom.org.
* **Copernicus Marine** (planned) — E.U. Copernicus Marine Service Information,
  product DOIs recorded per artifact.

## Visualization references (studied, not copied)

* `cambecc/earth` (Earth Nullschool) — MIT — visual language of particle flow on a globe.
* `mapbox/webgl-wind` — ISC — GPU particle state in textures.
* `TheBeachLab/maplibre-wind-gl` — MIT — particles on a globe projection.
* `brendan-duncan/earth_explorer` — MIT — WebGPU Earth rendering.

If any code from these is adapted, the file will say so and carry the original notice.
