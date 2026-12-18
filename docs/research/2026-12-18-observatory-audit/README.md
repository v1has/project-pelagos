# Pelagos — Independent Research, Technical Audit & Observatory Vision

> **Branch status:** Frozen on `exp/observatory-prototypes` (not merged into `main`).  
> **Companion documents:** [Integration guide for Claude](INTEGRATION.md) · [Numerical assumptions & limitations](NUMERICAL_LIMITATIONS.md)  
> **Data used in captures:** Genuine scientific fields from `graphcast-small-era5-2022-01-01` and `hycom-gofs31-surface-2022-01-01-41steps`. No synthetic forecast data is shown.

---

## 1. Strongest Original Discoveries & Capability Proposals

Pelagos already has an unusually disciplined foundation: a mirrored Python/JS/GLSL numerical core, an integrity-verified binary artifact contract (`pelagos-artifact v1`), and a restraint-first WebGL2 instrument aesthetic. That clarity creates rare opportunities where small architectural shifts unlock disproportionate scientific and visual power.

### 1.1 Zero-Copy `RG16I` GPU Field Textures (−88% Client Heap, Mobile Viability)
* **Discovery:** Currently, `web/src/main.js` keeps a 174 MB unpacked `Int16Array` for HYCOM in JS memory, converts each step into a `Float32Array(709 * 1500 * 4)` (`17.0 MB/step` `RGBA32F` on GPU), and holds ~400 MB JS heap on desktop—blocking mobile browsers ([m3-m4-globe-and-ocean.md](../../milestones/m3-m4-globe-and-ocean.md#L68-L74)). Meanwhile, the artifact binary payload is *already* little-endian `int16` `(T, 2, nlat, nlon)`.
* **Proposal:** Upload `Int16Array` directly into WebGL2 **`RG16I` (`gl.RG_INTEGER`, `gl.SHORT`)** textures and evaluate `stored * scale + offset` and `stored == -32768` inside `sampleField` in GLSL.
  * **Numbers:** One 0.24° HYCOM step drops from `17.0 MB` (`RGBA32F`) to **`4.25 MB`** (`RG16I` — **4× smaller VRAM**), eliminating Float32 conversion buffers and making 0.24° ocean playback viable on phones.

### 1.2 Invisible Air–Sea Physics Lenses *(Prototyped on `exp/observatory-prototypes`)*
* **Discovery:** Pelagos displays 10 m wind and 0 m ocean currents simultaneously, noting they are independent fields. Yet the physical relationship between them is already encoded in the joint dataset—and invisible in speed-only overlays.
* **Empirically verified in the shipped Jan 2022 artifacts:**
  * **Ekman Coriolis Sign Flip ($\Delta\theta$):** Across 10 snapshots (`w > 8 m/s, c > 0.15 m/s`), HYCOM currents deflect **`−25.7°` (to the right of wind)** in the Northern Hemisphere (`n = 17,340`) and **`+32.9°` (to the left of wind)** in the Southern Hemisphere (`n = 23,162`).
  * **Wind Work on Surface Currents ($\boldsymbol{\tau} \cdot \mathbf{u}_o$):** During the 2022-01-05 North Atlantic bomb cyclone (`33.17 m/s` ERA5 peak), estimated surface wind power spans **`−0.371 W m⁻²`** (damping opposing geostrophic eddies) to **`+0.962 W m⁻²`** (storm spin-up).
  * **Ocean Relative Vorticity / Rossby Number ($\zeta / |f|$):** Centered spherical finite differences on HYCOM reveal mesoscale Agulhas eddies reaching **`|Ro| = 0.83`** (`p5 = −0.25, p95 = +0.24`), exposing sub-mesoscale filaments invisible in velocity magnitude alone.
* **Resource cost:** Uses already-bound GPU textures—**0 extra bytes downloaded**. See [NUMERICAL_LIMITATIONS.md](NUMERICAL_LIMITATIONS.md) for physical caveats.

### 1.3 Continuous World Ocean via Spilhaus-Aspect Oblique LAEA Projection *(Prototyped)*
* **Discovery:** Traditional 3D globes hide the far hemisphere; equirectangular maps fracture the Pacific and distort Antarctica. Centering an oblique Lambert Azimuthal Equal-Area projection on Athelstan Spilhaus's World Ocean pole (`−49.5637°S, +66.9497°E`) places the antipode (`+49.56°N, −113.05°W`, southern Alberta) inland.
* **Implementation:** Closed-form forward/inverse mapping in [projection.js](../../../web/src/projection.js) and [shaders.js](../../../web/src/shaders.js) renders the connected planetary ocean in one unbroken equal-area disc with all 57,600+ GPU particles and scalar lenses intact.

### 1.4 Lagrangian Twin-Forecast Chaos & FTLE Transport Ridges *(Drifters Prototyped)*
* **Discovery:** Eulerian vector RMSE maps (`|pred − ref|`) understate how forecast errors compound along **Lagrangian transport pathways**.
* **Prototyped:** `Shift+Click` anywhere on Earth ([drifter.js](../../../web/src/drifter.js)) integrates twin air parcels in **GraphCast** vs **ERA5** wind + a **13-float HYCOM ocean patch** using Pelagos's RK2 scheme, measuring great-circle divergence $\Delta(t)$ and patch spread in km.
* **Proposed next:** GPU Finite-Time Lyapunov Exponent (**FTLE**) / Lagrangian Coherent Structures (**LCS**) computed via ping-pong Cauchy–Green strain advection over `±48 h`.

### 1.5 Real-Time No-Credential Feeds, Vertical Levels & Diagnostics
* **Zero-Credential Live Feeds (M5-ready):** NOAA GFS (`s3://noaa-gfs-pds`, `--no-sign-request`), NOAA RTOFS (`s3://noaa-nws-rtofs-pds`), and NOAA NDBC Real-Time Buoys (`https://www.ndbc.noaa.gov/data/realtime2/{ID}.txt`).
* **Vertical Atmosphere & Ocean Slices:** Expose GraphCast's 13 pressure levels (`1000..50 hPa`) and HYCOM's 40 depth levels (`0..5000 m`) via an optional `levels` axis.
* **Bathymetry & Geoid Relief:** Subtle GEBCO seafloor relief + EGM2008 geoid anomaly overlay to explain topographic steering of western boundary currents and the ACC.
* **GraphCast Mesh-Imprint Spectral Diagnostic:** Spherical-harmonic / spatial-spectrum check on the day 1–3 oblique ripples noted in [m2-forecast.md](../../milestones/m2-forecast.md#L90-L92).

---

## 2. Curated Visual & Technical References

| Domain | Reference | Link | Transferable Idea |
|---|---|---|---|
| **Oceanography / GPU Cinema** | NASA SVS — *Perpetual Ocean* (#3827, #5425) | [svs.gsfc.nasa.gov/3827](https://svs.gsfc.nasa.gov/3827) · [#5425](https://svs.gsfc.nasa.gov/5425) | Calligraphic surface-current trails over restrained dark bathymetry. |
| **Satellite Altimetry** | NASA SWOT — *Sea Surface Height Eddies* | [nasa.gov/missions/swot](https://www.nasa.gov/missions/swot/) | Diverging anomaly fields exposing mesoscale eddies invisible in speed plots. |
| **Cartography** | Athelstan Spilhaus — *World Ocean in a Square* | [observablehq.com/@d3/spilhaus](https://observablehq.com/@d3/spilhaus) | Ocean-centered topology tearing only on inland continents. |
| **Fluid Dynamics** | George Haller — *Lagrangian Coherent Structures* | [Annual Review of Fluid Mechanics (2015)](https://www.annualreviews.org/doi/10.1146/annurev-fluid-010313-141322) | Frame-invariant FTLE ridges as the transport skeleton of geophysical flows. |
| **Interactive Explainers** | Bartosz Ciechanowski — *Earth*, *GPS* | [ciechanow.ski/gps](https://ciechanow.ski/gps/) · [ciechanow.ski/earth](https://ciechanow.ski/earth/) | Direct geometric manipulation + compact coupled 2D diagrams (polar compass). |
| **Explorable Explanations** | Bret Victor — *Explorable Explanations* | [worrydream.com/ExplorableExplanations](https://worrydream.com/ExplorableExplanations/) | Interrogating the model inside the visual medium (`Shift+Click` drifter experiment). |
| **Minimalist Flow Art** | Viégas & Wattenberg — *Wind Map* | [hint.fm/wind](http://hint.fm/wind/) | Hairline monochrome restraint giving telemetry the clarity of a precision etching. |
| **Geodesy / Gravity** | GFZ Potsdam ICGEM — *3D Geoid* | [icgem.gfz-potsdam.de](http://icgem.gfz-potsdam.de/) | Radial exaggeration making invisible equipotential surfaces tangible. |
| **Historical Cartography** | Marie Tharp & Bruce Heezen — *World Ocean Floor* | [news.climate.columbia.edu (Marie Tharp)](https://news.climate.columbia.edu/2020/07/24/marie-tharp-connecting-dots/) | Seafloor physiography explaining current steering and ridge dynamics. |
| **Minimal Globe Interfaces** | *Radio Garden* & *Submarine Cable Map* | [radio.garden](https://radio.garden/) · [submarinecablemap.com](https://www.submarinecablemap.com/) | Near-zero UI chrome around a dominant dark sphere. |
| **GPU Fluid & Flow** | Pavel Dobryakov — *WebGL Fluid Simulation* | [github.com/PavelDoGreat/WebGL-Fluid-Simulation](https://github.com/PavelDoGreat/WebGL-Fluid-Simulation) | Ping-pong GPU fragment-shader advection at 60 fps across desktop and mobile. |
| **Astrovisualization** | *OpenSpace* | [openspaceproject.com](https://www.openspaceproject.com/) | Deterministic camera scripting and physically grounded rendering without dashboard clutter. |

---

## 3. Independent Technical Audit

### 3.1 Verification of Recent Globe Winding & Seam Fixes (`6b2c0b8`, `ca7de66`)
* **Mesh Winding (`web/src/globe.js::sphereMesh`):** Confirmed mathematically ($\mathbf{e}_{\text{east}} \times \mathbf{e}_{\text{north}} = \mathbf{n}_{\text{outward}}$) and via vertex-normal dot products: **36,480 outward-facing triangles**, 384 degenerate pole-row triangles, **0 inward-facing**.
* **SwiftShader `atan(-0.0, x)` Seam (`ca7de66`):** Confirmed in headless Chrome/SwiftShader that built-in GLSL `atan(-0.0, +0.5)` returns `+180°` instead of `0°`, creating a 1-pixel meridian seam resolved by comparison-based `atan2s(y, x)`.

### 3.2 Confirmed Findings on `ca7de66` (Fixed on `exp/observatory-prototypes`)
1. **Null Island (`0°N, 0°E`) Startup Streaks (`web/src/particles.js`):** Uninitialized `TEXTURE_2D_ARRAY` history (`null` → zeros) paired with `startAge == 0` particles after frame 0 (`73 / 4,096` particles empirically measured in Chrome). Fixed by explicit `w = -1` sentinel initialization.
2. **Stored XSS in `provenance()` (`web/src/main.js`):** Unescaped manifest strings in `innerHTML`. Fixed with `esc()` (note: `main` commit `4c5e752` later replaced `innerHTML` with `ui.el()` text nodes + CSP).
3. **Non-Periodic Regional Grid Extrapolation (`pelagos/interp.py`, `web/src/sample.js`, `web/src/shaders.js`):** Unconditional longitude wrapping in GLSL and clamping in Python/JS smeared regional boundaries across the globe. Fixed to return `NaN` / `valid=0` outside span.
4. **Ocean Particle 1-Frame Land Penetration (`web/src/shaders.js::ADVECT_FS`):** `nll` was not mask-checked after step, drawing 1 segment into land before respawning. Fixed.
5. **Camera Drag Inertia / Auto-Rotate & Depth Precision (`web/src/camera.js`):** Inertia and 4 s auto-rotate fired while pointer was held still; fixed `near = 0.01, far = 50` wasted depth precision. Fixed with `dragging` lock and tight `near = max(0.05, dist - 1.15)`, `far = dist + 1.15`.
6. **Frame-Rate Dependent Physics & Pinch-Zoom Tap (`web/src/main.js`):** `lifetime` in frames + clamped `dtScale` ran 2× faster on 120–240 Hz displays; 2-finger pinch lifted 1 finger as a tap pick. Fixed with a 60 Hz substep accumulator and `maxPtrs === 1` tracking.
7. **Validator Ceilings & Fail-Open SHA-256 (`web/src/artifact.js`, `pelagos/artifact.py`):** Added `MAX_FIELD_BYTES` pre-inflation check, `valid_times >= 1` / `nlat,nlon >= 2` checks, and fail-closed `crypto.subtle` requirement when `sha256_uncompressed` is present.
8. **Bearing & Timeline Polish (`web/src/geo.js`, `web/src/main.js`):** Calm vectors (`hypot < 1e-6`) return `NaN` instead of `0°`; `fmtDeg` eliminates `360°` vs `0°` inconsistency; arrow keys snap to exact steps; HYCOM `tau` labels distinguish interpolated blends; `webglcontextlost` handled.

### 3.3 Remaining Hypotheses & Measurement Caveats
* **Unweighted Spatial Percentiles (`scripts/evaluate_graphcast.py:117`):** Day 8–10 unweighted `p50/p90/p99` are `4.13 / 9.84 / 15.69 m s⁻¹` vs $\cos(\text{lat})$ area-weighted `3.37 / 9.46 / 15.40 m s⁻¹` (`+0.76 m s⁻¹` polar bias on median).
* **Pole Row Vector Discontinuity (`±90°`):** GraphCast outputs 360 distinct `(u, v)` values at the single pole point (`+90°N` `u` std `0.384 m s⁻¹`) due to rotating local East/North basis vectors.
* **6-Hourly HYCOM Near-Inertial Aliasing:** Linear blending of 6 h ocean snapshots damps near-inertial motion ($T_i = 12\text{ h}/\sin|\phi|$).
* **Missing `RGBA8` Fallback & Mobile Heap:** `web/src/gl.js` requires `EXT_color_buffer_float`; `RGBA32F` + unpacked `Int16Array` consumes ~400 MB JS/GPU memory on desktop.

---

## 4. Real-Data Visual Captures

![Ocean relative vorticity in the Agulhas Retroflection and Mozambique Channel, 2022-01-05 12 UTC](img/preview-1-vorticity-agulhas.jpg)

![Air-sea wind work during the 2022-01-05 12 UTC North Atlantic bomb cyclone](img/preview-2-wind-work-atlantic.jpg)

![Global Ekman wind-current deflection angle showing the Coriolis sign flip across the Equator and inspector polar compass](img/preview-3-ekman-hemispheres.jpg)

![Continuous Spilhaus-aspect Oblique LAEA projection with HYCOM vorticity and 57,600 ocean particles](img/preview-4-spilhaus-world-ocean.jpg)

![Lagrangian twin-forecast chaos (GraphCast vs ERA5 air parcels, Δ = 243 km) and 13-float HYCOM Gulf Stream drifter patch](img/preview-5-lagrangian-chaos-atlantic.jpg)

![Animated sequence: North Atlantic forecast error wave and twin-forecast trajectory bifurcation (+30 h to +202 h)](img/preview-6-observatory-motion.gif)

---

## 5. What Pelagos Should NOT Add

1. **No floating KPI cards, weather icons, city search bars, or 7-day forecast widgets.**
2. **No political borders, road networks, or photorealistic cloud/albedo Earth textures** competing with physical color ramps.
3. **No post-processing bloom, lens flares, starfields, or decorative shaders.**
4. **No in-browser ML inference or client-side API-key forms.**
5. **No multi-pane dashboard grids.** Keep Earth >85% of the viewport; hide advanced tools behind intentional exploration (`Shift+Click`, `field` selector, `P` toggle).
