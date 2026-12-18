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
