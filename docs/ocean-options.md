# Ocean surface-current options

Survey for Milestone 1, 2026-12-18. "Verified" means checked directly against the
provider's server or repository on that date; everything else is from documentation or
search results and must be re-checked before it is relied on.

## Data products

| Product | Kind | Grid / time step | Coverage | Access | Licence | Notes |
|---|---|---|---|---|---|---|
| **HYCOM GOFS 3.1** (`GLBy0.08/expt_93.0`) | analysis (data-assimilative model) | 0.08° lon × 0.04° lat, 40 depths, **3-hourly** | Dec 2018 – ~Sep 2024 | public OPeNDAP, **no account** | public HYCOM data; cite HYCOM consortium | **Verified**: `uv3z` has `water_u`/`water_v` (int16, scale 0.001 m/s), first time 2018-12-04, 16 809 steps. Covers our Jan 2022 case. |
| **HYCOM ESPC-D-V02** | analysis + 8-day forecast | 1/12° | 2024-08-10 – present | public THREDDS/OPeNDAP | as above | Successor of GOFS 3.1; catalogs found, variable layout not yet checked. |
| **Copernicus Marine GLOBAL_ANALYSISFORECAST_PHY_001_024** | analysis + forecast | 1/12°, daily and **hourly** surface currents (`uo`, `vo`) | rolling recent period + ~10-day forecast | free account, `copernicusmarine` toolbox | Copernicus Marine licence (free, attribution) | Best candidate for a live external ocean forecast. Credentials stay on the user's machine. |
| **GLORYS12V1** (GLOBAL_MULTIYEAR_PHY_001_030) | reanalysis | 1/12°, daily | 1993 – near present | free Copernicus account | Copernicus Marine licence | Standard training data for AI ocean models (XiHe, WenHai, GLONET, LangYa). |
| **MULTIOBS_GLO_PHY_MYNRT_015_003** | observation-based (altimetry geostrophy + modelled Ekman) | 1/4°, hourly / daily, 0 m and 15 m | 1993 – present | free Copernicus account | Copernicus Marine licence | The closest thing to an "observed" global surface current field. |
| **OSCAR v2.0** (NASA PO.DAAC) | observation-based | 1/4°, daily | 1993 – present | free NASA Earthdata login | NASA open data | Independent observation-based reference. |
| **NOAA RTOFS Global** | operational forecast | 1/12° | rolling, ~8-day forecast | AWS Open Data `noaa-nws-rtofs-pds`, **no account** | US government open data | **Verified** bucket is listed publicly. Alternative live forecast without credentials. |

## Pretrained AI ocean models

| Model | Weights | Licence | Resolution | Hardware | Fit |
|---|---|---|---|---|---|
| **WenHai** (`Cuiyingzhe/WenHai`) | ONNX in repo | **none declared** (verified) | 1/12°, daily, 23 levels | large GPU (2041 × 4320 inputs) | Uses ERA5 surface wind as forcing via bulk formulae: directly relevant to our research question. |
| **XiHe** (`Ocean-Intelligent-Forecasting/XiHe-GlobalOceanForecasting`) | Baidu netdisk | **none declared** (verified) | 1/12°, daily | large GPU | Weights hosted outside GitHub. |
| **LangYa** (`iocaswolfteam/LangYa_v1_0`) | linked from repo | **none declared** (verified) | 1/12° (GLORYS-trained), daily | tested on 16 GPUs | Uses ERA5 as atmospheric input. |
| **GLONET** (Mercator Ocean) | not confirmed public | unknown | 1/4°, daily | — | Unverified. |

A repository without a licence grants no right to use or redistribute the weights. Before
using any of these we need written permission from the authors or a licence added
upstream. None of them runs on this laptop (16 GB RAM, Intel Iris Xe, no CUDA).

## HYCOM pipeline investigation (2026-12-18)

Implemented in `pelagos/ocean/` and `scripts/fetch_hycom.py`; facts below were checked
against the server, and parsing is tested on saved real responses.

* **Coverage for our case is complete.** The time axis runs 2018-12-04T12 to
  2024-09-05T09 every 3 h with only five gaps (2019 ×4, 2020-10-25), none in 2022. Every
  GraphCast time from 2022-01-01T06 to 2022-01-11T06 has an exact HYCOM field, so no
  temporal interpolation is needed.
* **Not every field is an analysis.** `tau` cycles 12, 15, 18, 21, 0, 3, …: the daily
  12 UTC analysis has tau 0, and the 3-hourly fields between are 3–21 h model steps
  from the latest analysis. We therefore label HYCOM `analysis` (not `reanalysis`), and
  store `tau_hours` per step in the artifact.
* **Fields are instantaneous** (`field_type "instantaneous"`), not daily means, which
  suits comparison with instantaneous GraphCast output.
* **Grid** is -80…90 N at 0.04° and 0…359.92 E at 0.08° (no data south of 80 S).
* **Licence:** global attributes state "Approved for public release. Distribution unlimited."
* **Transfer cost:** OPeNDAP sends Int16 as 32-bit XDR and the server does not compress,
  so a 0.24° global surface u+v step is ~8.5 MB and the 41-step case ~350 MB. At this
  workstation's current link (~3 KB/s at times) that is impractical; it runs in Colab or on
  a normal connection. A strided subset is point-sampled (aliases small eddies), which is
  acceptable for display; research use must block-average full-resolution data.
* **The server is slow per connection, not to respond.** Time to first byte is ~1 s, but
  each connection delivers only ~3–30 KB/s; a single 8.5 MB global field timed out (300 s)
  even from Colab. Parallel connections add up (6 connections ≈ 3–5× one). The fetcher
  therefore requests each field as latitude bands over 8 connections with per-band
  retries; on real data this returned byte-identical fields 2.8× faster locally.
* **Windows caveat:** the netCDF-C library in the netCDF4 wheels fails HTTPS OPeNDAP with a
  CA-certificate error, so Pelagos uses its own small DAP2 reader (`pelagos/ocean/dap2.py`)
  on Python's HTTPS stack.

### End-to-end pipeline check (not a scientific result)

`scripts/fetch_hycom.py --start 2022-01-01T12 --end 2022-01-01T12 --lat-stride 25
--lon-stride 12` fetched one real field at ~1° (0.5 MB, 293 s on this link) and wrote a
valid artifact (`analysis`, tau 0, index 8985). Plausibility checks only: land/missing
fraction 0.31; speed median 0.18, p99 0.94, max 2.58 m/s; the fastest cells sit in the
Agulhas retroflection, Kuroshio Extension, Brazil–Malvinas confluence and the Somali
Current (flowing south-west, as expected in the January monsoon); mean equatorial Pacific
flow is westward and the Antarctic Circumpolar Current eastward; land points are NaN.
This artifact is a pipeline check, kept out of Git and not used in any figure.

### Full extract for the forecast window (2026-12-18)

41 fields at 0.24°, covering 2022-01-01 06 UTC to 2022-01-11 06 UTC, were fetched on
GitHub Actions in 69 min and verified. See
[milestones/m3-m4-globe-and-ocean.md](milestones/m3-m4-globe-and-ocean.md), which
includes the 6-hourly sampling caveat for near-inertial motion.

## Recommendation

1. **Historical laboratory (M4):** HYCOM GOFS 3.1 surface currents for 2022-01-01 to
   2022-01-11, sampled every 6 h to match GraphCast valid times, strided to ~0.24° on the
   server side (about 4 MB per time step, ~170 MB for the case). No credentials, already
   verified to cover the dates. Labelled `analysis`, with per-step `tau_hours`.
2. **Independent reference:** add OSCAR or MULTIOBS as an observation-based layer once
   the user has created the (free) account; the credentials stay in the user's environment.
3. **Live observatory:** Copernicus 001_024 hourly currents (account) or RTOFS
   (no account) as `external_forecast`. Never as `local_prediction`.
4. **Research (M6):** build our own small models on GLORYS12 or HYCOM at reduced
   resolution (persistence, ocean-only, ocean + wind); see `docs/research-plan.md`.
   WenHai is the most relevant published comparison because it already conditions on
   ERA5 wind, but it cannot be used until its licence is clarified.

## Sources

- HYCOM data server: https://www.hycom.org/dataserver, catalog
  https://tds.hycom.org/thredds/catalogs/GLBy0.08/expt_93.0.html,
  ESPC-D-V02: https://www.hycom.org/dataserver/espc-d-v02/global-analysis
- Copernicus Marine 001_024: https://data.marine.copernicus.eu/product/GLOBAL_ANALYSISFORECAST_PHY_001_024/description
- NOAA RTOFS on AWS: https://noaa-nws-rtofs-pds.s3.amazonaws.com/index.html
- OSCAR: https://podaac.jpl.nasa.gov/dataset/OSCAR_L4_OC_FINAL_V2.0
- WenHai: https://github.com/Cuiyingzhe/WenHai ·
  XiHe: https://github.com/Ocean-Intelligent-Forecasting/XiHe-GlobalOceanForecasting ·
  LangYa: https://github.com/iocaswolfteam/LangYa_v1_0
- Survey context: https://www.nature.com/articles/s41612-026-01444-2,
  https://pmc.ncbi.nlm.nih.gov/articles/PMC11885467/
