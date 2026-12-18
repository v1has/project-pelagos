# Milestones 3–4: interactive globe and ocean-current integration

Status, 2026-12-18: **first working version.** The globe plays the verified 10-day
GraphCast wind forecast (M2) together with 41 HYCOM surface-current fields for the same
window, synchronised in time. The two are independent fields shown together. This is
not a coupled atmosphere–ocean simulation.

## Ocean artifact: `hycom-gofs31-surface-2022-01-01-41steps`

| | |
|---|---|
| Source | HYCOM GOFS 3.1 (GLBy0.08/expt_93.0) `uv3z`, surface level, from tds.hycom.org OPeNDAP |
| Produced by | GitHub Actions `artifacts` workflow, job `hycom-41steps`, run 50305891236, commit `7b1caba…` |
| Time | 2022-01-01 06 UTC → 2022-01-11 06 UTC, 6-hourly, 41 instantaneous fields |
| Grid | every 6th row and 3rd column of the native grid → 709 × 1500, 0.24°, 80°S–90°N |
| Storage | int16 at 0.001 m s⁻¹, 82 MB gzip (174 MB raw) |
| Provenance | `analysis` kind. Only the 12 UTC fields are true analyses (tau 0). The 18, 00 and 06 UTC fields are 6, 12 and 18 h model forecasts from that analysis. The tau is stored per step and shown in the timeline |
| Fetch time | 69 min, 86–362 s per field (the server is slow per connection; tiled parallel fetch) |

### Checks (all passed)

* **Integrity.** Checksums verify, and the manifest validates.
* **Times.** All 41 times are exact 6-hourly instants. Every GraphCast valid time is in
  the set, so no time interpolation is needed to compare the two.
* **Tau labels.** tau = 0 exactly at 12 UTC.
* **Land mask.** The mask is identical at every step (30.6 % of cells).
* **Speed range.** Median 0.18 m s⁻¹, p99 0.95 m s⁻¹, maximum 3.2 m s⁻¹.
* **Known currents have the right direction** (10-day box means):
  * Gulf Stream (36–40°N, 72–60°W): u +0.28 m s⁻¹, eastward.
  * Equatorial Pacific South Equatorial Current (2°S–2°N, 170–110°W): u −0.42 m s⁻¹,
    westward.
  * Antarctic Circumpolar Current (50–58°S, 0–60°E): u +0.12 m s⁻¹, eastward.
  * Agulhas (33–38°S, 22–30°E): flows south-west.
* **No jumps at analysis times.** The step-to-step RMS change is nearly the same at every
  step (0.164–0.172 m s⁻¹).

### Caveat for interpolation and for the M6 experiment

The step-to-step RMS change (0.16 m s⁻¹) is about half the RMS of the field itself
(0.30 m s⁻¹). The 6-hourly samples are coarse compared with near-inertial motion, whose
period is about 12 h / sin(latitude), and that motion is strongest in wind-forced
surface currents. Linear interpolation between 6 h snapshots therefore smooths and
aliases that motion.

The viewer states that it interpolates linearly. For the wind-conditioning experiment,
this matters in two ways:
* The 3-hourly native HYCOM output should be used.
* Persistence and other baselines must be scored on the same instants.

## Viewer (web/)

These preview stills are real data, captured from the viewer at 1536 × 730 with controls
hidden (`?export=1`) and playback paused.

> **Correction (2026-12-18).** The stills first published with this report were wrong. The
> globe mesh was wound inward, so back-face culling drew the far hemisphere's inside: the
> scalar overlay and land shading came from the antipode, while coastlines, particles and
> the inspector were correct. The stills below were recaptured after the fix. See
> [the bug report](../bugs/2026-12-18-globe-winding/README.md).

| | |
|---|---|
| ![](img/m3-north-atlantic-wind-currents.jpg) | North Atlantic, valid 2022-01-03 18 UTC (+60 h). Wind forecast trails (warm = strong) over the Gulf Stream, its rings and the Brazil–Malvinas confluence (cyan) |
| ![](img/m3-agulhas-currents.jpg) | Currents only, with the speed field, valid 2022-01-05 06 UTC. Agulhas retroflection eddies and Mozambique Channel rings |
| ![](img/m3-pacific-wind-error-day8.jpg) | Wind with the \|pred − ref\| vector-error field at +192 h (2022-01-09 06 UTC), 0–12 m s⁻¹ as in the M2 error maps. Errors concentrate in the storm tracks |

Performance (Intel Iris Xe laptop GPU, Chrome):
* **Data download.** The 7.8 + 7.9 MB wind files and the 82 MB ocean file load from
  localhost in under 0.2 s.
* **Ocean steps.** Uploading one ocean step to the GPU takes about 9 ms. The viewer keeps
  4 steps on the GPU, which is enough for continuous playback at 6 h per second.
* **Frame rate.** About 32 fps in the app's browser pane, whatever layers are on. That
  pane caps the frame rate, so this is not the rendering cost.
* **Memory.** The JS heap is about 400 MB with both artifacts loaded. That is fine on a
  desktop and too much for phones.

## Known limitations / next steps

* The ocean artifact is too heavy for public hosting and mobile. A web derivative is
  needed: a coarser grid or a regional cut, or per-step files streamed on demand.
* Cinematic export (M7) is not built. These stills are screenshots, not the
  deterministic exporter.
* Particle drift per frame is a visualisation time scale, shown in the legend. Trails
  are streamlines of the interpolated field, not water-parcel trajectories.
* Only one forecast case and one ocean window exist so far.
