# Integration Guide for Claude (`exp/observatory-prototypes` → `main`)

`exp/observatory-prototypes` branched from `ca7de66`. Meanwhile, `main` independently landed commit `4c5e752` (*"Audit fixes: HYCOM blend labels, exact-time masking, regional coverage, sphere advection, strict validation, no innerHTML"*).

> **Important:** **Do NOT merge or cherry-pick `a7e6fdb` wholesale onto `main`.** Commit `4c5e752` on `main` already fixed several of the same findings with stronger implementations (`ui.el()` text nodes + CSP, `gunzipLimited`, great-circle sphere RK2, and exact-time masking). Port only the **remaining isolated bug fixes** below, and evaluate the **experimental features** separately.

---

## 1. Commit Map on `exp/observatory-prototypes`

| Commit | Category | Summary | Action for `main` |
|---|---|---|---|
| `a7e6fdb` | **Isolated Bug Fixes + Tests** | 8 audit fixes + Python/browser regression tests | **Selective port only** (see §2 below; skip items already in `4c5e752`) |
| `b6e0ace` | **Experimental Prototypes** | Air–sea lenses (`vort`, `work`, `ekman` + polar compass), Spilhaus-aspect LAEA `ocean` projection, `Shift+Click` Lagrangian drifters, URL params | **Evaluate / port modularly** behind clean feature PRs (see §3) |
| `8716133` | **Experimental Polish** | Renamed layer URL params (`showWind`/`showOcean`), Spilhaus framing (`oceanZoom: 0.43, oceanPanY: -0.08`), inspector coordinate header CSS | Fold into prototype port if adopting `b6e0ace` |
| *(freeze)* | **Preserved Audit Docs & Media** | `docs/research/2026-12-18-observatory-audit/` (`README.md`, `INTEGRATION.md`, `NUMERICAL_LIMITATIONS.md`, `img/`) | Documentation reference only |

---

## 2. Selective Bug-Fix Ports from `a7e6fdb`

### Already superseded by `4c5e752` on `main` (skip these)
* Null Island `hist` sentinel initialization (`web/src/particles.js`) — already fixed in `4c5e752`.
* Non-periodic regional grid NaN/valid bounds (`pelagos/interp.py`, `web/src/sample.js`, `web/src/shaders.js`) — already fixed in `4c5e752`.
* Ocean particle post-step land check (`web/src/shaders.js::ADVECT_FS`) — `4c5e752` uses full great-circle RK2 + post-step validity check.
* Manifest structural validation + size cap (`pelagos/artifact.py`, `web/src/artifact.js`) — `4c5e752` implements strict schema allowlists + `gunzipLimited`.
* XSS removal in `provenance()` (`web/src/main.js`) — `4c5e752` replaced `innerHTML` with `ui.el()` + CSP.
* HYCOM interpolated `tau` provenance label (`web/src/main.js`) — `4c5e752` uses `ui.oceanStepLabel()`.

### Still missing on `main` (recommended selective ports from `a7e6fdb`)
1. **`web/src/camera.js` — Drag lock & tight dynamic depth planes:**
   * `this.dragging` flag prevents inertia and 4 s auto-rotate from firing while the pointer is held still; velocity resets if pointer pauses >80 ms before release.
   * `matrices()` tightens `near = Math.max(0.05, this.dist - 1.15)`, `far = this.dist + 1.15` (vs fixed `0.01..50`) for substantially higher 16/24-bit depth precision.
2. **`web/src/geo.js` — Calm bearings & `360°` rounding:**
   * `windFromDeg(u, v)` and `currentTowardDeg(u, v)` return `NaN` when `Math.hypot(u, v) < 1e-6` instead of reporting `0°`.
   * `fmtDeg(deg)` wraps rounded integers modulo 360 (`359.9°` → `"000°"`, `NaN` → `"—"`).
3. **`web/src/artifact.js` — Fail-closed SHA-256 verification:**
   * In `decodeField()`, throw `ArtifactError` if `entry.sha256_uncompressed` is present and `!globalThis.crypto?.subtle` (instead of silently bypassing checksum verification on non-secure HTTP origins).
4. **`web/src/shaders.js` (`TRAIL_VS`) — Early clip for non-contiguous segments:**
   * When `!contiguous`, output `gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return;` so degenerate segments are clipped before rasterization.
5. **`web/src/main.js` — Fixed 60 Hz particle step, pinch guard, controls & context loss:**
   * Fixed `1/60 s` substep accumulator (max 3 substeps/frame) so particle lifetimes (`lifetime` in frames) and drift speeds remain invariant on 120/144/240 Hz monitors.
   * `maxPtrs === 1` gesture guard prevents a 2-finger pinch release from triggering `cam.pick()`.
   * Restores `#autorot` & `#speed` form values on reload, snaps `ArrowLeft`/`ArrowRight` to exact native timestamps, avoids reallocating `#spark` / `#i-chart` backing stores every 120 ms, and handles `webglcontextlost`.

---

## 3. Experimental Features (`b6e0ace` + `8716133`) & Pre-Merge Improvements

If promoting any of the three prototypes to `main`, address these known simplifications first (see [NUMERICAL_LIMITATIONS.md](NUMERICAL_LIMITATIONS.md) for full details):

1. **Prototype A — Air–Sea Physics Lenses (`vort`, `work`, `ekman` + Polar Compass):**
   * *Touched files:* `web/src/colormap.js`, `web/src/shaders.js`, `web/src/globe.js`, `web/src/main.js`, `web/index.html`, `web/src/style.css`.
   * *Required fix before `main`:* In `GLOBE_FS` (`uMode == 4`), replace `abs(2 Ω sin φ)` with **signed** `f = 2 Ω sin φ` (preserving the sign of $\zeta / f$ across the Southern Hemisphere so anticyclonic vs. cyclonic eddies keep consistent color meaning globally), or label the color scale explicitly as Northern-Hemisphere vorticity sign.
2. **Prototype B — Spilhaus-Aspect Oblique LAEA Projection (`view: globe | ocean`):**
   * *Touched files:* `web/src/projection.js`, `web/src/shaders.js`, `web/src/globe.js`, `web/src/particles.js`, `web/src/camera.js`, `web/src/main.js`.
   * *Recommended improvement before `main`:* Reduce the antipode vector-culling threshold from `dot(p, SP_POLE) < -0.92` (`23.1°` radius, which clips coastal segments in BC, Gulf of Alaska, and Hudson Bay) to `-0.995` (`~5.7°` inland around southern Alberta) and rely on screen-space chord length culling (`> 0.35`).
3. **Prototype C — Interactive Lagrangian Drifter & Twin-Forecast Chaos (`Shift+Click`):**
   * *Touched files:* `web/src/drifter.js`, `web/src/main.js`, `web/index.html`, `web/src/style.css`.
   * *Recommended improvement before `main`:* Port `displace()` in `drifter.js` to use `main` commit `4c5e752`'s exact great-circle sphere RK2 scheme (eliminating `MAX_ABS_LAT = 89.5` clamping).
