# Visualization architecture (Milestone 3)

> The page was rebuilt on 2026-12-19 around one control, the sounding line:
> [design/interaction.md](design/interaction.md) for how it is used, [instruments.md](instruments.md) for
> what each view means, [architecture.md](architecture.md#the-page-in-parts) for its parts. Below is how the
> renderer works, with the design notes of Milestone 3. Where those notes describe panels, a layer list or
> an always visible legend, the rebuilt page replaces them.

Status, 2026-12-18: **first implementation in `web/`**, running on real artifacts
(GraphCast wind, ERA5 reference, HYCOM currents). Synthetic fields are used only inside
`web/tests` and are never shipped or shown as forecasts.

## As built (differences from the design below)

* Flat module layout: `web/src/{main,artifact,sample,geo,gl,shaders,globe,particles,
  camera,colormap,mat4}.js`. No `ui/` or `export/` modules yet.
* Until Milestone 5, field textures were `RGBA32F` (u, v, valid, 0) rather than `RG32F` + `R8` mask: one
  texture per step, the same manual four-fetch bilinear, and simpler bookkeeping.
  They are now RG16I and streamed; see [architecture.md](architecture.md#streaming).
* Basemap: `web/assets/basemap.bin` (0.5 MB), Natural Earth 1:50m coastline + land
  polygons packed as int16 centidegrees by `scripts/build_basemap.py`; land is rasterised
  once into a 4096×2048 mask texture.
* No web font is bundled yet; the CSS uses the system monospace stack.
* Particle trails are line segments read from a ring of K state layers
  (`TEXTURE_2D_ARRAY`), drawn additively; a segment is skipped when its two ends belong
  to different particle lives (age check), so respawns never draw streaks.
* Particle drift per frame is a visualisation time scale (wind 1,500 s, current
  26,000 s per frame), stated in the legend: trails are streamlines of the
  instantaneous, time-interpolated field, not trajectories in forecast time.
* `scripts/serve.py` serves `web/` and local `artifacts/` on 127.0.0.1 and builds
  `/artifacts/index.json` from the validated manifests.
* Tests: `web/tests/index.html` checks geo, bilinear, time weights, artifact decoding and
  checksum/manifest rejection, and runs the **GPU advection shader against
  `pelagos.advect` RK2** (max deviation 1e-4° over 60 steps). Fixtures come from
  `scripts/make_js_fixtures.py`; CI runs the page in headless Chrome (SwiftShader).
* Not yet built: scripted camera paths and cinematic export.

* Lines on the raised sea: the sea height has no values on land, so the raised surface breaks off at the coast. The globe's
  mesh has a point every 0.5°, coastlines have far more and were raised point by point, so near the shore they left the
  surface by up to 75 km at 120 000 times and lay in pieces on the land. Where the sea is raised and coloured, coast and
  grid are not drawn (`core.js`); the edge of the colour shows the coast.
  Since December 2026 the last values are carried on for about 0.75° in the texture (`carriedOn`, `layers.js`), so that this edge is the coast of the
  map and not that of the model. `samplePair` reads the untouched numbers.

## Release lab, vorticity, ocean map, comparison (v0.1)

These are closed or off by default, and controls appear only where they act.

**Release lab** (`lab.js`, `release.js`, `tracks.js`). Click the globe and follow a particle
for 72 h. Three quantities are kept apart:

| Quantity | Compares | Means |
|---|---|---|
| Separation | two model tracks | how much changing currents, or forecast error, matters here |
| Observed error | a model track and a real buoy | how wrong the track was |
| Neighbours | eight tracks started 10 km away (50 km for wind) | sensitivity to the start point; not an uncertainty estimate |

Tracks use RK4 with 900 s steps on the native grid, and match `pelagos/release.py` to under
a millimetre. Wind tracks are tracers of the 10 m wind, not air parcels. The address bar
holds the release, so a link repeats it.

**Vorticity** (`rossby()` in `shaders.js`, `pelagos/diagnostics.py`). Relative vorticity over
the Coriolis parameter, ζ/f, from centred differences over two grid cells. f keeps its sign,
so positive is cyclonic in both hemispheres. It is not drawn within 5° of the equator, where f
goes to zero and the ratio grows without limit, or beside a missing cell. The two edges are drawn as lines
and the band is named; they are not faded, because dark already means water that does not turn. 5° is this
project's choice, not a standard. The 0.24° samples weaken sharp fronts.

**Ocean map** (`projection.js`). An oblique Lambert azimuthal equal-area projection, centred at
49.56°S 66.95°E. That is the centre of the Spilhaus map, and its opposite point is inland in
Alberta, so the ocean stays in one piece. It is **not** the Spilhaus projection, which is
conformal and square. Areas are true. Shapes stretch toward the rim: about 3 times off Japan
and 12 times at the Gulf Stream, so use the globe there.

**Compare** draws the forecast wind left of a divider and the reference right of it, with one
camera, one clock and the same particle seeds.

The release lab combines Two Drifts (Sol) and twin-forecast tracks (Gemini). Vorticity and the
ocean-centred view started in Gemini's `exp/observatory-prototypes`.

## Goals, in priority order

1. Scientific correctness: every pixel and number traces back to an artifact field, with
   its units, provenance, valid time and lead time visible.
2. A dominant, calm 3D Earth: dark, restrained, precise; physical quantities carry the
   colour, the interface does not.
3. Smooth: 60 fps on a recent laptop at 1080p; usable at 30 fps on a phone.
4. Deterministic when asked: the cinematic exporter renders identical frames for
   identical inputs.

## Stack

* WebGL2, plain ES modules, no framework, no build step (see architecture.md). Served as
  static files; `python -m http.server` is enough locally.
* Required extensions: `EXT_color_buffer_float` (float render targets for particle state;
  supported by all current desktop and most mobile WebGL2 implementations). Fallback for
  devices without it: positions packed into RGBA8 pairs (the `webgl-wind` technique).
* WebGPU is a later upgrade path (compute-shader advection), not a dependency.

## Module layout (`web/`)

```
web/
  index.html                 single page; no external CDN requests
  src/
    main.js                  boot, render loop, state
    geo.js                   mirrors pelagos/geo.py (same frame: +y north, +x at 0N 0E)
    data/artifact.js         fetch → DecompressionStream('gzip') → Int16Array → Float32
                             (validates the manifest with the same rules as Python)
    data/timeline.js         mirrors interp.time_weights; valid time ↔ lead ↔ frame
    data/sample.js           CPU bilinear (mirrors interp.bilinear) for inspection
    gl/                      context, shader/program/texture/framebuffer helpers
    layers/globe.js          sphere, ocean/land shading, graticule, coastlines
    layers/field.js          scalar overlays on the sphere: speed, error, difference
    layers/particles.js      GPU advection + trail rendering (one instance per field)
    camera.js                orbit/zoom with inertia, auto-rotate, scripted paths
    ui/                      timeline, layer panel, legend, inspector, provenance line
    export/                  deterministic frame clock, capture, MP4/GIF encoders
  assets/
    coastlines-50m.bin       Natural Earth (public domain), packed lat/lon line strips
    fonts/                   self-hosted OFL font, e.g. IBM Plex Mono
  tests/index.html           JS unit tests against fixtures generated by Python
```

## Data on the GPU

* Each artifact step becomes an `RG32F` texture (`u`, `v`), `nlon × nlat`, plus an `R8`
  validity mask derived from the missing sentinel (land for ocean fields).
* Two steps are bound at a time with a blend weight from `timeline.js`, so playback is
  continuous between 6-hourly steps. Components are blended linearly, as in
  `interp.lerp_in_time`.
* Sampling is done manually in the shader (four texel fetches, longitude wrap, mask test)
  rather than with hardware filtering. This keeps float textures portable and makes the
  shader the same algorithm as `interp.bilinear`, including "invalid if any corner is land".
* Memory: a 40-step 1° wind artifact is ~21 MB as float32 (both roles). Ocean at ~0.24°
  is ~8.5 MB per step, so ocean steps are streamed: only the bracketing pair plus a
  prefetch window stays on the GPU.

## Particles

* State texture `RGBA32F` per particle: latitude, longitude, age, speed. One
  fragment-shader pass per frame advances it with the great-circle RK2 scheme of
  `pelagos/advect.py`: each step moves along the great circle by |V| dt, and the midpoint
  velocity is parallel-transported back to the start point. There is no latitude clamp
  and no 1/cos(lat) metric, so particles cross the poles. The shader uses its own
  `sinCosP`/`atanUnit` because built-in trig is not accurate enough on every GPU (see
  `docs/bugs/2026-12-18-audit/README.md`).
* Respawn when age exceeds a lifetime, when the start, midpoint or end of a step samples
  as missing (land, or outside a regional grid), or by a small random drop rate that keeps
  density uniform. A respawn tries up to four random positions and keeps the first with
  data. The
  random numbers come from a hash of (particle id, frame index), so exports are
  deterministic.
* Trails are geometry, not screen-space fading: a ring buffer holds the last K positions
  per particle, drawn as line strips with alpha falling along the trail and depth-tested
  against the globe. This stays correct while the camera moves, which screen-space fade
  buffers do not, and exports identically.
* Particle speed on screen = physical speed × a stated time compression. The interface
  always shows it (for example "particles: 1 s ≙ 3 h"), and wind and currents each have
  their own, because currents are ~1/20 of wind speeds.

## Making wind and currents distinguishable

| | Atmospheric wind (10 m) | Ocean surface current (0 m) |
|---|---|---|
| Altitude | drawn just above the surface (r = 1.004) | on the sea surface (r = 1.0005), masked by land |
| Trail | longer, thinner, faster | shorter, denser, slower |
| Colour by speed | pale neutral → warm (0–30 m/s) | deep teal → cyan (0–2 m/s) |
| Legend | m/s, meteorological direction **from** | m/s, oceanographic direction **toward** |

The direction convention differs by discipline; the inspector names it explicitly
("wind from 250°", "current toward 070°") so nobody reads it backwards.

Colour ramps are perceptually uniform, readable for common colour-vision deficiencies,
and stated with their numeric range in the legend. Error fields use a separate diverging
ramp centred on zero (for prediction − reference speed) or a sequential ramp (for vector
error magnitude).

## Views and controls

* Layers: wind, currents, both; scalar overlay none / speed / error; per-layer opacity.
* Comparison: prediction · reference · prediction − reference. A key toggles A/B with no
  camera change; the overlay shows the error field at the current valid time.
* Timeline: valid time (UTC) and lead (+h) always shown; play/pause, ×0.5–×8, scrub,
  step ±6 h; the lead-time RMSE curve from the manifest sits under the scrubber as a thin
  sparkline, with a marker at the current lead.
* Inspector: click or tap → ray–sphere hit → lat/lon (`geo.xyz_to_latlon`) → values from
  `sample.js`: u, v, speed, direction, prediction vs reference, error, and a small
  speed-vs-lead chart for that point.
* Camera: drag to rotate, wheel/pinch to zoom, inertia, idle auto-rotate, double-click
  to fly to a point.
* Closest view: about 170 km from top to bottom of the screen, globe or ocean map (the 0.24° currents
  then have about six cells in view). Closer in, particles start only around the view, drift less per
  frame, and all layers sink towards the surface so they do not slide against the coast. The legend
  gives the drift in use and says that detail between grid points is interpolated, not modelled.
* Release lab: a release flies to the start and then frames both tracks (`Camera.frame`), adjusting as
  they are computed. Any drag, pinch or wheel ends that. With no data at the point it stays back.
* Provenance line (top left, one line, small type): model and weights, init time, lead,
  data kinds of each visible layer (`local prediction · reanalysis`), run mode
  (`historical`; `live` only if the manifest says so), and "research visualization — not
  an official forecast".

## Visual identity

Near-black background without decoration, so that the data's own colours are the only ones; one ink, magenta, for
what the visitor chose, moved or put. Water is written sloping, solid ground upright; what can be pressed is a piece
of graduated scale. The rules and their reasons are in [design/language.md](design/language.md). The Earth is shaded
only lightly (land a hair lighter than sea).

## Phones

A separate layout, not a smaller desktop. It applies to windows up to 820 px wide and to phones on
their side (`PHONE` in `main.js`, which sets the classes `phone`, `tall` and `land`). Wider touch screens keep the desktop layout but get the same touch handling and drawing.

* **The globe has the screen.** Upright, the choices are a ring around its lower edge, under the thumb (`dial.js`):
  turn it and what comes to rest in the middle is taken, or tap any other. On its side, the ring is the right edge. The globe is
  centred and sized in the space that is left, and moves when a sheet covers part of it (`Camera.shift`, an off-centre
  projection, so picking and drawing stay exact).
* **Sheets** hold the values of a place, the lab, a cut or an experiment, one at a time, from
  below or from the side. In an experiment the way on stays in sight.
* **Honest labels stay on screen:** data sources and "not live", and the key of the colours.
* **Names get out of the way.** They never catch a touch; a tap that lands on one goes there.

| Question | Finding | What was done |
|---|---|---|
| Viewport | `100vh` is the height without the browser's address bar, so with the bar showing, the centre and bottom were off | fixed elements sized from the visible area; bar and header heights measured; safe-area insets |
| Text size | Sizes in px ignore the phone's setting. Chrome may also enlarge single paragraphs. | rem sizes, `text-size-adjust: 100%`, and `<meta name="text-scale">`, which so far only newer Chrome on Android reads. Tabs, ring and figures stop growing where they would no longer fit; sheets grow fully, and from 130 % on they set one thing per row. |
| Pixel ratio | WebGL lines are one device pixel wide: a third to a half of a CSS pixel on a phone | trails drawn as quads 1.2 CSS px wide; release tracks and markers scaled too. At most 2 device pixels per CSS pixel, stepping down to 1.5, 1.2 and 1 if frames stay slower than 25 per second. On a computer the hills of the sea seen from the side are drawn at 1 from the start, and until 3.5 s after leaving them: at 1.25 they ran at 41 to 50 frames a second and slowed the scene after them. |
| Particles | 12,500 wind and 16,400 current particles cover the whole Earth, so close up few were in view | new particles start in the visible part of the globe. Density on screen therefore says nothing about the data; it never did. |
| Memory | Dragging a finger counted as hovering and fetched 4 MB full-resolution slices | touch does not hover |

**Touch.** One finger holds the place it touched. Before, the globe turned 3 to 4 times as far as the
finger moved. Two fingers hold the place between them and scale the height above the surface. North
stays up, so twisting two fingers does nothing. A pinch or a drag is never taken for a tap. Chrome
treats a quick swipe as a fling and drops the next tap, so the globe and the sheet handles claim
their touches. The mouse behaves as before.

Taps, holds and flings are judged by when they happened (`event.timeStamp`), not by when the page got round to them.
Otherwise a page busy for a second loses a tap, or does not notice that a finger had rested long enough to pour dye.

`scripts/check_phone.py` sends real touch events in Chrome's phone emulation at nine sizes from
320×568 to 932 px tall, upright and on the side, and with text at 150% and 200%. It walks through the ring, the
names, the journey folded up and back, every scene of the experiments and of 2010, the section, dye, a cut, the comparison and the
lab. Its finger does not wait for the page, as a real one does not; `--touch` runs the gestures alone.
`scripts/check_desktop.py` does the same with mouse and keyboard in three windows, `scripts/check_opening.py` and `scripts/check_sea.py` on six screens for the opening and the quiet page and the
sea-level room. They need the real
artifacts, so they do not run in CI; `web/tests/touch-tests.js` does. The
thicker trails take 1.6 ms a frame instead of 0.9 on an Intel Iris Xe, and the first view in phone
emulation (median of 5) takes 2.42 s against 2.38 s before. No physical phone has been tested: GPU speed, browser bars and notches are not emulated.

## What the rebuilt page costs

`scripts/bench_viewer.py`, medians of three runs on an Intel Iris Xe, 2026-12-19, v0.1 against commit `5d13241`:

| | First view | Texture memory at start | With every layer opened |
|---|---|---|---|
| Desktop, 50 Mbit/s | 1.40 → 1.33 s | 56 → 54 MB | 71 MB |
| Phone emulation, 20 Mbit/s | 2.68 → 2.43 s | 20 → 18 MB | 31 MB |

Differences in first view this small are within the spread between runs. Every stop holds the screen's 60 frames a
second (95 % of frames within 17 ms). The page draws no faster than the screen, so this shows no frames are
lost, not how much room is left. Phone rows emulate the screen and a slower processor, not a phone's graphics.

## Cinematic export

* Deterministic clock: frame n is at simulation time t0 + n·Δt; no wall-clock input.
  Particles are seeded from a fixed seed and warmed up for W frames before recording, so
  trails exist in the first recorded frame.
* A path file (JSON) defines camera keyframes (lat, lon, distance, with easing; slerp
  between orientations), layer opacity tracks and the mapping from video time to forecast
  lead time. Editing controls are hidden; the provenance line and timestamp stay, in the
  same typography.
* Output: frames from the canvas at the target size (1920×1080, or 1080×1350 for a 4:5
  portrait), encoded in the browser with WebCodecs (H.264) into MP4, and GIF via a small
  MIT-licensed encoder with palette quantisation at reduced size. If an encoder library
  is used it is vendored with its licence and listed in ATTRIBUTION.md.
* A low-resolution preview (e.g. 640×360, 15 fps) is always rendered first; the full
  render happens only after approval.
* Proposed loop (8–12 s): the globe turns slowly over the North Atlantic; wind particles
  from GraphCast run from +6 h to +240 h while the error overlay fades in as lead time
  grows and a lead counter and RMSE sparkline advance. The message without captions:
  *the model is sharp at first and its error grows with lead time, and you can see where*.
  When the HYCOM layer exists, a variant shows wind over the Gulf Stream currents.

## Testing the renderer

* Python writes fixture files (coordinates, bilinear samples including the date line and
  land masks, RK2 trajectories, time weights) from the tested reference implementation.
* `web/tests/index.html` runs the JS versions against those fixtures in a browser; it can
  be driven headlessly from this development environment's browser.
* Shader advection is checked by reading back the particle state texture after N steps
  with a uniform field and comparing with `advect.py`.
* Visual checks are screenshots of known cases (uniform eastward field, solid-body
  rotation) rather than of forecast data.
