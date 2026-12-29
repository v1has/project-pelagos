# Architecture

Written at Milestone 1, updated 2026-12-19. Sections marked *planned* do not exist yet.

## Principles

1. **Compute, storage and visualization are separate.** They share one contract only:
   the forecast artifact (`docs/data-format.md`). The browser never runs a model and
   the model never knows about the browser.
2. **Every field carries provenance.** `observed`, `reanalysis`, `external_forecast`
   or `local_prediction` (`pelagos/provenance.py`), plus `historical` / `live` run mode.
   The interface shows them; it cannot relabel them.
3. **Reproducible by default.** A config file plus a pinned code commit plus
   checksum-verified public inputs reproduces an artifact byte for byte
   (gzip `mtime=0`, deterministic quantisation).
4. **Credentials stay where the compute runs.** The web app holds no third-party
   secrets. A user's cloud or Copernicus credentials live in their own notebook,
   machine or provider account, never in Pelagos.

## Components

```
                  ┌──────────────────────── compute (any of four modes) ───────────────────────┐
 configs/*.toml ─►│ pelagos.forecast   GraphCast runner  ─┐                                    │
                  │ pelagos.ocean      ocean pipelines   ─┼─► pelagos.artifact (writer) ─► dir │
                  │ pelagos.metrics    verification      ─┘                                    │
                  └─────────────────────────────────────────────────────────────────────────────┘
                                                   │ manifest.json + *.i16.gz
                                                   ▼
                  ┌──── publishing (pelagos/publish.py, owner only; publishing.md) ─────────────┐
                  │ validate → web derivative → tar + SHA-256 → pin in published.json (commit)   │
                  └──────────────────────────────────────────────────────────────────────────────┘
                                                   │ static files, no server code
                                                   ▼
                  ┌──────────── visualization (web/) ───────────────────────────────────────────┐
                  │ WebGL2 globe · streamed fields · GPU particle advection · inspection          │
                  │ cinematic exporter (deterministic camera path → frames → MP4/GIF)            │
                  └──────────────────────────────────────────────────────────────────────────────┘
```

| Path | Role | Status |
|---|---|---|
| `pelagos/geo.py` | lat/lon ↔ unit sphere, regular grids, tangent vectors | done, tested |
| `pelagos/interp.py` | bilinear (periodic, land-aware) + time interpolation | done, tested |
| `pelagos/advect.py` | CPU reference RK2 particle advection (mirrors the shader) | done, tested |
| `pelagos/timeutil.py` | UTC alignment of atmosphere and ocean time axes | done, tested |
| `pelagos/metrics.py` | area-weighted RMSE/MAE/bias, per lead, spatial maps | done, tested |
| `pelagos/artifact.py` | artifact writer/reader/validator | done, tested |
| `pelagos/forecast/` | GraphCast asset fetch + rollout + export | done, M1 smoke run |
| `pelagos/ocean/` | DAP2 reader + HYCOM GOFS 3.1 surface currents | implemented, tested on real responses |
| `pelagos/webpack.py` | web derivative: per-step, multi-resolution, checksummed chunks | done, tested |
| `pelagos/publish.py` | validated bundles and static site assembly ([publishing.md](publishing.md)) | done, tested |
| `pelagos/providers/` | registry of data sources, guarded downloads | registry done; sources marked planned have no code |
| `web/` | visualization ([visualization.md](visualization.md)) | done, tested |
| `notebooks/` | Colab inference notebooks (admin mode) | done; produce files only |

## Compute modes

All four produce the same artifact; they differ only in who runs the code and where
the result goes.

Provenance kinds are listed in `docs/data-format.md` (`analysis` was added for archived
operational analyses such as HYCOM, whose fields include short model steps).

| Mode | Who runs it | Credentials | Result path |
|---|---|---|---|
| **Cached** | nobody: the visitor reads finished artifacts | none | static files |
| **Private admin** | owner, in an interactive Colab notebook | owner's own Colab session; the notebook holds no repository or site credential | zip downloaded by the owner → `publish.py stage` → pinned by a commit |
| **Bring your own compute** | user, on their provider | stay in the user's provider account; Pelagos only describes the job (container image + config) | user downloads the artifact |
| **Local** | user, `scripts/run_graphcast.py` | none (public inputs) | `artifacts/` → load in the viewer from disk |
| **Public CI runner** (implemented) | GitHub Actions `artifacts` workflow, manual dispatch, fixed job choices | none; read-only token, no secrets | workflow artifact, downloaded with `gh run download` |

Explicitly **not** done: exposing a Colab runtime as a web server, accepting arbitrary
cloud credentials in the web app, running arbitrary user code, or a universal "GPU API".
BYOC adapters are added one provider at a time, each with a concrete, reviewed integration.

There is no public server and no upload endpoint: see the [threat model](threat-model.md).

A common execution interface is not implemented. If one is added it will be a validated job
spec such as:

```toml
engine = "graphcast_small"       # enum, not a module path
init_time = "2022-01-01T00:00Z"  # must be available in the chosen input source
steps = 40                       # 1..40
input_source = "era5_example"    # enum
```

It would refuse anything outside these enums and ranges: there is no field that
can carry code, URLs or shell fragments.

## Streaming

The viewer reads the web derivative, not the research file. One time step is one chunk.

1. Near the playhead it fetches a coarse level first (HYCOM: 0.96°, about 115 KB a step),
   then the native 0.24° step (1.66 MB). Phones stop at 0.48°. The legend states the
   resolution being drawn whenever it is not native.
2. A worker checks the chunk's SHA-256, inflates it with a byte limit, and undoes the byte
   shuffle. The resulting `Int16Array` is transferred, not copied, to the page.
3. `texSubImage2D` uploads it to an RG16I texture, and the shaders apply scale and offset.
4. CPU and GPU caches have fixed budgets; steps far from the playhead are dropped.

This is not zero-copy. Each step is copied by the network stack, by inflation, by the
unshuffle and by the texture upload. What it avoids is decoding whole files and building
a Float32 copy of every step.

RG16I was chosen over two R16I textures because a vector sample then costs one fetch per
corner instead of two. Integer textures cannot be filtered by hardware, so the shaders
interpolate manually, as they already did for land handling.

Pointer readouts, tracks and other numbers use the native level only.

## Frontend decision

Plain ES modules + WebGL2, no framework and no build step, served as static files.
Reasons: the core is a few shaders and a render loop; the artifact format needs no
library to decode (`fetch` + `DecompressionStream('gzip')` + `Int16Array`); and it keeps
the dependency surface small. WebGPU (as in `earth_explorer`) is the later upgrade path
for compute-shader advection; WebGL2 is chosen first for reach, including mobile.

Particle technique, adapted from `mapbox/webgl-wind` and Earth Nullschool's visual
language rather than copied: particle positions (lat, lon, age) live in float textures,
a fragment shader advects them with the same RK2 scheme as `pelagos/advect.py`, sampling
two forecast steps and blending in time; particles are drawn as short trails projected on
the sphere and depth-tested against the globe. Wind and currents use separate particle
systems, colour ramps and trail lengths so they cannot be confused.

## The page in parts

`core.js` is the engine: state, frame loop, sources, camera, scenes. `main.js` composes the page around it. Everything
optional is fetched when first used, so opening the page costs no more than before:

| Part | Loaded when | Files |
|---|---|---|
| globe, trails, camera, arcs, ring, names, key | at start | `core`, `scene`, `globe`, `particles`, `camera`, `tilt`, `arcs`, `dial`, `hotspots`, `places`, `corona`, `key` |
| shaped Earth and its layers | a scene needs them | `earth`, `layers`, `coverage`, `data/layers/*.bin.gz` |
| dye | it is poured | `dye`, `release` |
| cut and earthquakes | a line is pulled | `cut`, `data/layers/quakes.json` |
| release lab | it is opened | `lab`, `tracks`, `drifters` |
| section | it is opened | `section`, `track`, `chart` |
| experiments | one begins | `lessons`, `stage`, `diagram`, `lesson-balance`, `lesson-rafts`, `balance`; for adrift: `lesson-adrift`, `adrift-run`, `adrift-draw`, `adrift-proof`, `drift-engine`, `drift-data`, `shore` |
| journey | it starts, or four seconds after the opening | `travel`; for its rafts `lesson-rafts`, `release` |
| oil in the water column, the North Sea of 2015 | the scene of 2010 is over | `fate`, `block`, `north` |

Four files carry the structure:

* **`scene.js`**: what can be combined (a colour, a shape, what moves, the level of the sea), the named views, and
  what has to be said about a combination. `sceneLook` turns a scene into weights and heights for the shaders.
* **`layers.js`** with `pelagos/layers.py`: static layers of two int16 channels on a regular grid, listed in
  one index. Python and the browser apply the same rules, tested against 32 malformed indexes.
* **`earth.js`**: one shader that blends surfaces and displaces them. Trails, lines and dye use the same
  displacement (`EARTH_SHAPE`), and the CPU mirrors it so that marks sit on the surface.
* **`core.setGuest`**: a section, an experiment or a place of the journey may take the globe for a while: `{tap, press, grip,
  frame, ink, end}`. `core.remember()` gives back a function that restores what was there before.

## Where the next things fit

None of these exist yet unless marked. This says where each would attach, so that it adds no new structure.

| Next | Attaches to | What is missing |
|---|---|---|
| **More stations and experiments** | an entry in `STATIONS` (`travel.js`); a class with `STEPS`, `go`, `frame`, `ink`, `press` (`lessons.js`) | translations |
| **More things adrift** (a container, a drifting net, sargassum) | one entry in `THINGS` of `pelagos/drift.py` and `drift-engine.js` with a source for its share of the wind, one name in `lesson-adrift.js` and `afloat.js`, `make_js_fixtures.py --drift` | a test against tracks of such things |
| **Other seas and dates for adrift** | anything that gives `Film`s (`drift-data.js` does it for the site's artifacts, `event-data.js` for an event) | the data |
| **More past events** | a folder in `web/data/events/` and an entry in `lesson-list.js`; the player stays as it is ([events.md](events.md)). **The oil of 2010 exists.** | the data; for a tsunami a layer for the wave front |
| **Counterfactual Earth** | a second artifact with the same grid and times, shown with the divider that now compares forecast and reference | a provenance kind `counterfactual`, so the page can never show one as a forecast; the model runs, which need compute and approval |
| **Depth-resolved ocean** | currents at other depths are more fields of the HYCOM artifact, streamed as now. The wall of the cut reads `read(lat, lon)` along its profile and can be given values by depth. | a vertical axis in the web format; the download (Colab). Until then the wall says that it knows nothing about the water. |
| **Observations that are updated** | a layer is a file with a checksum in an index. A scheduled job can rebuild one and propose the new index as a commit. | the job; a rule for how old a layer may be before the page says so |

Two rules hold for all of them. Data stay pinned by hash and are published by a person, as described in
[publishing.md](publishing.md). And a new view is an entry in `scene.js` or an instrument that belongs to a
place, not another panel ([design](design/unified-2026-12.md)). Ideas further out are in the [roadmap](roadmap.md).

## Not a coupled model

Pelagos displays an atmospheric forecast next to an ocean product and (in M6) tests
whether wind information improves a learned ocean forecast. Showing two fields together
is not a coupled atmosphere–ocean simulation, and the interface will say so.
