# Independent audit findings, 2026-12-18

An independent audit reported five issues. Each was reproduced independently, pinned by
a regression test that fails on the pre-fix code (commit `ca7de66`), and then fixed.

* **Python tests:** `tests/test_audit_regressions.py`.
* **Browser tests:** `web/tests/audit-tests.js`. They run on desktop GPUs and on
  SwiftShader in CI.

To show the browser tests fail before the fix, they were run against a temporary
worktree of `ca7de66`: 11 of the 13 failed. The other two test new helper modules
(`ui.js`) that the old code did not have.

## 1. Interpolated HYCOM fields were mislabelled: confirmed

**Problem.** Between two HYCOM steps the viewer draws a linear blend of both. The time
label named only the nearer step's analysis offset, so a blend read as "analysis +12 h".

**Fix.** `ui.oceanStepLabel`:
* At a step: "current analysis" or "current forecast +6 h".
* Between steps: "current interpolated forecast +12 h → forecast +18 h · 40%".
* The inspector shows the same text.

## 2. Valid samples were masked at exact timestamps: confirmed

**Problem.** At t equal to step k, the bracketing pair is (k, k+1) with weight 0 on k+1.
Three places still required k+1 to be valid:
* the shader (`a.z * b.z`);
* `sample.js` (NaN·0 = NaN);
* `interp.lerp_in_time` (NaN·0 = NaN).

A cell valid at k and missing at k+1 vanished at exactly t_k.

**Fix.** A zero-weight step neither contributes nor masks. Strictly between steps, a
missing end still masks the cell.

## 3. Sampling outside regional longitude coverage: confirmed

**Problem.** For a regional (non-global) grid:
* the shader always wrapped longitude periodically and sampled unrelated columns;
* Python and JS clamped to the edge column, extending edge values around the globe.

No current artifact is regional; GraphCast and HYCOM are both global.

**Fix.** Outside a regional grid's longitude span the result is NaN or invalid in all
three implementations, as already done for latitude. Global grids still wrap.

## 4. Particles entering masked cells; high-latitude integration: confirmed

**Masked cells.**
* **Problem.** The end of a step was never checked, so a trail segment was drawn into
  land and the particle respawned only on the next frame. A midpoint in land silently
  fell back to an Euler step.
* **Measured.** 316 of 15,351 particle positions were inside a masked strip.
* **Fix.** A particle whose start, midpoint or end samples as missing is respawned on the
  GPU; in Python (`advect.py`) it is stopped with NaN. A respawn tries up to four
  positions and keeps the first with data.

**High latitudes.**
* **Problem.** Steps used dlon = u dt / (R cos lat), with cos lat clamped at 89.5°, and
  latitude clamped to ±89.5°. Particles piled up at the clamp and could not cross a pole.
  Near the pole the step length was wrong: a 60 km step at 89.9° moved about 2 km.
* **Fix.** Steps now move along great circles in 3D:
  * each step moves exactly |V| dt;
  * the RK2 midpoint velocity is parallel-transported to the start point, which keeps the
    scheme second order (latitude drift in solid-body rotation: 3e-7° for RK2, 3.6e-2°
    for Euler);
  * particles cross the poles.

**GPU precision.** Moving to xyz exposed inaccurate built-in trig, which the old lat/lon
update had hidden. The errors only show at runtime, because constant-folded probes are
exact:
* **Intel/ANGLE:** `asin` errs by about 5e-5 rad and `atan` by about 5e-6 rad.
* **SwiftShader:** `sin`/`cos` err by about 1e-5.

The shaders now use their own `sinCosP` (Cody-Waite reduction plus Cephes polynomials)
and `atanUnit`, and compute latitude as atan2(y, |xz|). GPU-versus-Python deviation over
60 steps:
* **Smooth-field test:** 3.7e-4° on SwiftShader, against 3.2e-3° with the old scheme.
* **Polar flow:** 3.2e-4° maximum.

**Found along the way.** The trail history ring started as zeros, which read as a live
particle at 0 N 0 E. For the ~1/70 of particles whose first age is 1, a segment from Null
Island was drawn during the first frames. The ring now starts as "no particle".

## 5. Insufficient artifact validation; potential HTML injection: confirmed

**Validation.**
* **Problem.** `validate_manifest` checked format, id, mode, kind, file name and shape. It
  did not check:
  * string types or lengths;
  * whether times were ISO and increasing;
  * whether scale/offset were finite and positive;
  * sha256 format, duplicate fields, or per-step metadata length;
  * grid bounds;
  * NaN/Infinity literals or manifest size.

  Malformed input raised `KeyError` or `TypeError` instead of `ArtifactError`.
* **Fix.** A strict schema in `pelagos/artifact.py` and `web/src/artifact.js`, with
  bounded strings and lists, typed metadata, and a 256 KiB size cap. NaN is rejected, and
  each field file name must be exactly `<name>.<role>.i16.gz`. The browser suite checks
  that both validators agree on 30 cases.
* **Decompression.** gzip inflation in the browser is capped at the declared size, so
  bombs are aborted mid-stream.

**Injection.**
* **Problem.** `main.js` built six DOM fragments with `innerHTML`. Two of them
  interpolated manifest strings: `model.name`, `source`, `run.device` and per-step
  `tau_hours`. A hostile artifact could inject markup and script.
* **Fix.** No `innerHTML` anywhere. `ui.el()` turns every string into a text node and
  refuses `on*`, `href` and `src` attributes. `index.html` now has a Content-Security-
  Policy: `script-src 'self'`, `style-src 'self'`, no objects, `base-uri 'none'`. A test
  scans the viewer source for HTML sinks.

## External audit branches: patch-by-patch triage

Two further audits arrived as branches off `ca7de66`:
* **Sol:** `codex/pelagos-research-audit` (`5ecde95`, `57aa3b9`).
* **Gemini:** `exp/observatory-prototypes` (`a7e6fdb`, `b6e0ace`, `8716133`).

Neither branch was merged. Each finding was reproduced against `main` and fixed there,
with a regression test that names its source. Overlapping fixes keep the version already
on `main`, which is cross-checked between Python, CPU JS and GLSL.

| Finding | Source | Status on `main` | Test |
|---|---|---|---|
| Interpolated HYCOM field labelled as one step | Sol P1 | Fixed in `4c5e752` (§1) | `audit: an interpolated HYCOM field is labelled…` |
| Zero-weight step masks a valid sample | Sol P1 | Fixed in `4c5e752` (§2) | `test_exact_timestamp_…`, GPU/CPU exact-step tests |
| Regional longitude wraps (GPU) / clamps (CPU) | Sol P1, Gemini | Fixed in `4c5e752` (§3) | regional tests (Python, CPU, GPU) |
| Regional window crossing 180° | Gemini | Already correct (`wrap_lon360`); now pinned | `test_regional_grid_across_the_antimeridian`, CPU test |
| RK2 used the start latitude's metric (2.25 km at 80°N) | Sol P1 | Fixed by the great-circle scheme in `4c5e752`: 39 m in one 7200 s step, second-order convergence | `test_constant_bearing_step_at_80n_…` |
| Particle advances into its own mask | Sol P1, Gemini | Fixed in `4c5e752` (§4) | `audit: particles never end a step in a masked cell` |
| Null Island trail segments | Gemini | Fixed in `4c5e752` | `audit: trail history starts empty` |
| Repeated timestamps, `dlat = 0`, zero scale accepted | Sol P0, Gemini | Fixed in `4c5e752` (§5) | 30 cross-checked cases |
| Provenance via `innerHTML` | Sol P0, Gemini | Fixed in `4c5e752`; CSP added | `audit: the viewer source has no HTML-string DOM sinks` |
| Uncompressed size ceiling | Gemini | Already present (512 MiB); now pinned | `test_field_larger_than_the_byte_ceiling_is_rejected` |
| Checksum skipped where WebCrypto is missing (plain-http pages) | Gemini | **Fixed here.** A plain-JS SHA-256 fallback (`web/src/sha256.js`) means verification never skips | `audit: checksums are verified without WebCrypto` (FIPS vector; 11 sizes against WebCrypto) |
| Calm vector given a bearing (0,0 read "from 180°"); 359.6° printed "360°" | Gemini, Sol | **Fixed here.** "calm", bearings 000–359 | `audit: calm vectors have no bearing…` |
| Globe kept spinning (inertia, then auto-rotate) while a pointer held it still | Gemini (`camera.js`) | **Fixed here.** No motion while held; a release after a pause does not fling | `audit: a held pointer stops the globe…` (synthetic pointer events) |
| Trail history survives scrubs, loops, source switches and layer toggles | Sol P2 | **Fixed here.** `ParticleLayer.clearTrails()` on every discontinuity | `audit: trails restart after a jump` |
| Mobile CSS hides the legend | Sol P1 mobile | **Fixed here.** Compact legend above the timeline at ≤760 px (checked at 390 × 844) | visual check (see M5 report) |
| Hidden layers still decode and upload fields | Sol | **Fixed here.** Bind only what is drawn; streaming (M5) takes this further | covered by the M5 benchmarks |
| Payload and resident memory | Sol P1 mobile | M5 streaming (separate commit) | M5 benchmarks |
| `?wind=0` / `?ocean=0` URL params | Gemini `8716133` | Specific to that branch's own parameter set; not a `main` bug | — |

**Gemini patches reviewed and not adopted:**
* **Tighter near/far planes** (`camera.js`). Not a bug on `main`. The particle shell sits
  0.0045 radii above the surface, against a 24-bit depth resolution of about 3e-5 at the
  viewing distance, so there is no precision problem to fix.
* **Off-screen discard of broken segments** (instead of alpha 0). A micro-optimisation
  with no visible effect.
* **`warmUp()`.** A feature, deferred with the other interface changes.

**Sol's research suggestions** (cadence laboratory, blink comparator, transects, geoid)
are recorded in Sol's README on that branch, and the M5/M6 plans cite them. The
inertial-oscillation point (a 6-hourly linear blend can reduce a rotating vector's
midpoint speed to about 20%) is the same cadence limitation the M3–M4 report already
records.
