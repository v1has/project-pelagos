# Forecast artifact format, version 1

The only interface between compute and visualization. Implemented by
`pelagos/artifact.py`; any change that breaks old readers bumps `format_version`.

## Layout

```
artifacts/<artifact_id>/
  manifest.json
  run.json                          # copy of manifest.run, for quick inspection
  <field>.<role>.i16.gz             # one file per vector field
```

`artifact_id` matches `^[a-z0-9][a-z0-9._-]{2,95}$`. File names are plain names
(no directories); readers must reject anything else.

## Binary arrays

* gzip-compressed, little-endian `int16`, C order, shape `[T, 2, nlat, nlon]`
* component 0 = eastward (u), 1 = northward (v), in the field's `units`
* `physical = stored * scale + offset`; `stored == -32768` means missing (land, no data)
* `sha256_uncompressed` covers the decompressed bytes

With `scale = 0.01 m/s` the rounding error is at most 0.005 m/s, two orders of
magnitude below 10 m wind forecast error, and the range is ±327 m/s.

A 1° global wind field with 40 steps is 40 × 2 × 181 × 360 × 2 B = 10.4 MB raw.

## Grid

`grid = {lat0, dlat, nlat, lon0, dlon, nlon}`; row `i` is latitude `lat0 + i*dlat`,
column `j` is longitude `lon0 + j*dlon`. GraphCast output: `lat0 = -90, dlat = 1,
nlat = 181, lon0 = 0, dlon = 1, nlon = 360` (south to north, Greenwich eastward).

## Times

`init_time` and `valid_times[k]` are ISO 8601 UTC strings with a `Z` suffix. Step `k`
of every field is valid at `valid_times[k]`. GraphCast lead times are 6, 12, … 240 h.

## Fields

Each `fields[]` entry: `name` (`wind10m`, `current_surface`, …), `role`
(`prediction`, `reference`, `external`), `kind` (provenance, see
`pelagos/provenance.py`), `units`, `source`, `description`, `file`, `shape`,
`scale`, `offset`, `missing`, `sha256_uncompressed`, `max_speed`, plus optional
source-specific metadata such as `tau_hours` (hours since the analysis, per step) for
`analysis` fields.

Provenance kinds: `observed`, `reanalysis` (retrospective fixed-system reanalysis such as
ERA5), `analysis` (archived operational analyses, possibly with short model steps between
analysis times, e.g. HYCOM GOFS 3.1), `external_forecast`, `local_prediction`.

A forecast and its verification share one artifact (same grid and times), so the
viewer can compute `prediction − reference` per pixel for error maps.

## Metrics

`metrics.<field>` holds per-lead lists (`lead_hours`, `u_rmse`, `v_rmse`,
`vector_rmse`, `speed_mae`, `speed_bias`), cos(latitude) area-weighted, NaN excluded.

## Run record

`run` holds wall-clock timings (fetch, load, rollout; first step including JIT
compilation; median step after), peak process memory, device, platform and library
versions. These are measurements from the machine that ran the job, not benchmarks.

## Web derivative

`pelagos/webpack.py` builds `web/index.json` and chunk files beside an artifact. The
research file stays the reference; the derivative can be rebuilt from it at any time.

* One chunk per field, level and time step, so a viewer loads only the steps it shows.
* Levels are the native grid (factor 1) and, for grids over 200,000 cells, block means at
  factors 2 and 4. Factor 1 is bit-identical to the research file. A coarse cell needs at
  least half of its fine cells. The error of each coarse level is recorded in the index.
* A chunk is int16 little-endian, shape `(nlat, nlon, 2)`, with all low bytes first and then
  all high bytes, gzipped. `value = int16 * scale + offset`; −32768 is missing.
* The index holds each chunk's byte length and the SHA-256 of its compressed bytes. Check
  both before inflating.

`web/data/drifters.json` (`pelagos-drifters`, version 1) is written by
`scripts/compare_drifters.py --web`: 6-hourly positions of each buoy and its two model
tracks, with the summary they support. `web/src/drifters.js` lists the checks on it.

## Static layers

Seafloor, geoid, sea height, wind power and stretching are not forecasts and do not change with the clock.
They live in `web/data/layers/`, written by `scripts/build_layers.py` and read by `pelagos/layers.py` and
`web/src/layers.js`.

* `index.json`: format `pelagos-layers`, version 1. Each layer has a name, kind, title, source, **note on its
  limits** (required), the times it holds for, two named channels with units and scale, a few numbers used in
  the text, and its files with size and SHA-256.
* `<name>.L<factor>.bin.gz`: two int16 channels on a regular grid, packed like the steps of the web
  derivative. `L1` is the full grid. A coarser level is what phones use and what others see first.
* `quakes.json`: format `pelagos-quakes`, version 1: `[lat, lon, depth km, magnitude]`, with the period and
  source.

Kinds are `observed`, `reanalysis`, `analysis`, `compilation` (many surveys in one) and `derived` (computed by
Pelagos). Both readers refuse unknown keys, names that are paths, wrong sizes or checksums, and files over 8 MB.

## Journeys

`web/data/journeys/<id>.json`: format `pelagos-journey`, version 1, kind `guide` or `case`, with a title,
sources and 2 to 24 steps. A step has a `title` and something to `say`, and may have:

| Key | Does |
|---|---|
| `stop` or `line` | lowers the line to a stop, or to a position such as 4.06 (−120 m) |
| `look` | turns the globe: `[lat, lon, distance]` in Earth radii |
| `t` | sets the clock |
| `pour` | `{"at": [lat, lon], "km": radius}` |
| `cut` | `[[lat, lon], [lat, lon]]` |
| `scale` | `"true"` or `"tall"`, for a cut |

Every step is complete in itself, so that going back works. Only `scale` may build on the cut of the step
before. Text is shown as text: there is no markup and there are no links.

## Reading in a browser

```js
const m = await (await fetch(`${base}/manifest.json`)).json();
const f = m.fields.find(f => f.name === "wind10m" && f.role === "prediction");
const ds = (await fetch(`${base}/${f.file}`)).body.pipeThrough(new DecompressionStream("gzip"));
const data = new Int16Array(await new Response(ds).arrayBuffer());
// data[((t*2 + c)*nlat + i)*nlon + j] * f.scale + f.offset
```
