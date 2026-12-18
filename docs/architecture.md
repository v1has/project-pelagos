# Architecture

Status: proposal at Milestone 1 (2026-12-18). Sections marked *planned* do not exist yet.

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
                  ┌──────────── storage ────────────┐     upload (admin, authenticated, validated)
                  │ artifacts/<id>/ (local)          │◄──── planned: backend API
                  │ planned: object store + index    │
                  └──────────────────────────────────┘
                                                   │ static HTTPS fetch, no auth for public artifacts
                                                   ▼
                  ┌──────────── visualization (web/, planned M3) ───────────────────────────────┐
                  │ WebGL2 globe · GPU particle advection · timeline · inspection · comparisons │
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
| `web/` | visualization ([visualization.md](visualization.md)) | designed, M3 |
| `server/` | artifact index + admin upload API | planned M5 |
| `notebooks/` | Colab inference notebook (admin mode) | planned M5 |

## Compute modes

All four produce the same artifact; they differ only in who runs the code and where
the result goes.

Provenance kinds are listed in `docs/data-format.md` (`analysis` was added for archived
operational analyses such as HYCOM, whose fields include short model steps).

| Mode | Who runs it | Credentials | Result path |
|---|---|---|---|
| **Cached** | nobody: the visitor reads finished artifacts | none | static files |
| **Private admin** | owner, in an interactive Colab notebook | owner's own Colab session; a short-lived, scoped **upload token** issued by the Pelagos backend | notebook → validated upload → publish step |
| **Bring your own compute** | user, on their provider | stay in the user's provider account; Pelagos only describes the job (container image + config) | user downloads artifact, or uploads via their own token |
| **Local** | user, `scripts/run_graphcast.py` | none (public inputs) | `artifacts/` → load in the viewer from disk |
| **Public CI runner** (implemented) | GitHub Actions `artifacts` workflow, manual dispatch, fixed job choices | none; read-only token, no secrets | workflow artifact, downloaded with `gh run download` |

Explicitly **not** done: exposing a Colab runtime as a web server, accepting arbitrary
cloud credentials in the web app, running arbitrary user code, or a universal "GPU API".
BYOC adapters are added one provider at a time, each with a concrete, reviewed integration.

The common execution interface (planned M5) is a validated job spec:

```toml
engine = "graphcast_small"       # enum, not a module path
init_time = "2022-01-01T00:00Z"  # must be available in the chosen input source
steps = 40                       # 1..40
input_source = "era5_example"    # enum
```

The runner refuses anything outside these enums and ranges: there is no field that
can carry code, URLs or shell fragments.

## Frontend decision (for M3)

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

## Not a coupled model

Pelagos displays an atmospheric forecast next to an ocean product and (in M6) tests
whether wind information improves a learned ocean forecast. Showing two fields together
is not a coupled atmosphere–ocean simulation, and the interface will say so.
