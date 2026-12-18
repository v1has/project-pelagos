# Globe rendered its far hemisphere (inward triangle winding), 2026-12-18

## Symptom

The scalar colour fields (land shading, wind-speed, current-speed and error overlays)
appeared to belong to the opposite hemisphere. Coastlines, particles and the coordinate
inspector were in the right place.

## Cause

`sphereMesh` in `web/src/globe.js` emitted every triangle clockwise as seen from outside
the sphere:

```js
idx.push(a, b, a + 1, a + 1, b, b + 1);   // before: normals point inward
```

WebGL's default front face is counter-clockwise, and the frame loop enabled
`cullFace(BACK)`. The near hemisphere was culled, so the fragments drawn were the
*inside* of the far hemisphere. Its colours came from the antipodal points, while the
silhouette was still a correct disc.

Why only the colour fields were wrong:
* **Coastlines and graticule** are separate line geometry. They are faded by a per-vertex
  facing test, not by culling, so they stayed on the near side.
* **Particles** work the same way: separate geometry with their own facing fade.
* **The inspector** uses a CPU ray–sphere intersection (`Camera.pick`), independent of the
  mesh.

In the mesh's frame, east × north points outward. The corrected order lists each
quad's vertices counter-clockwise seen from outside:

```js
idx.push(a, a + 1, b, a + 1, b + 1, b);   // after: all 36,480 non-degenerate triangles outward
```

(The 384 degenerate triangles are the zero-area pole-row slivers.) The globe now owns its
culling state (`Globe.draw` enables `CULL_FACE`, `BACK`, `CCW`), so the convention lives
next to the mesh it depends on.

## Validation

Regression tests are in `web/tests/globe-tests.js` and run in the browser suite and in CI
(headless Chrome, SwiftShader). They use synthetic test fields only, never as data.

| Test | Before fix | After fix |
|---|---|---|
| Every non-degenerate triangle faces outward | FAIL: 36,480 inward | PASS: 36,480 outward, 384 degenerate |
| Scalar placement vs inspector, asymmetric field encoding cos/sin(lon) and lat | FAIL: off by up to 174° lon | PASS: ≤ 0.4° |
| Centre pixel shows the sub-camera point | FAIL: showed −30.2, −120.5 for 30, 60 | PASS |
| Near surface occludes markers beyond it and beneath it (no facing fade) | FAIL: the near surface was not drawn | PASS |
| Coastline marker aligns with inspector | PASS (unaffected) | PASS |
| Particle trail aligns with inspector, visible above the globe | PASS (unaffected) | PASS |
| Camera rotation, 36 views (lat 0/45/−60 × 12 longitudes), playback not involved | FAIL | PASS: worst 0.40° (Iris Xe), 0.41° (SwiftShader) |
| Poles (±85°), antimeridian (±180°, −179.5°), grid seam (0°, 359.7°) | FAIL | PASS |

| GPU field sampling across the 0°/360° grid seam (13 longitudes) | – | PASS |
| GPU `xyzToLatLon` at signed-zero z | – | PASS (added after the seam finding below) |

### Second finding: one-pixel seam on the 0° and 180° meridians (SwiftShader)

On the first CI run of these tests, one rotation view failed under SwiftShader. A pixel on
the 0° meridian at 63.5°S decoded to 45° longitude. The cause was isolated with two
direct GPU tests:
* **`sampleField` is correct across the grid seam.**
* **The fault is in SwiftShader's built-in `atan(y, x)`.** It returns a result off by 180°
  when `y` is −0.0. Fragments on mesh edges along the 0° and 180° meridians produce
  exactly that value: z interpolates between two vertices with z = ±0.

The Iris Xe hardware driver did not show this.

* **Attempted fix that failed:** writing `0.0 - z` instead of `-z` was folded back by the
  compiler.
* **Fix:** `atan2s`, an `atan2` that picks the quadrant by comparisons, which treat −0.0
  as 0.0, and calls the built-in only in its one-argument form. It is mathematically
  identical: no offset, no tolerance change.

This affected only users whose browser falls back to software rendering. It was a 1 px
line, and was unrelated to the winding bug.

The placement test renders the globe with a diagnostic overlay mode (`uMode == 3`:
unshaded grey = |A| / max). It does this three times, with fields whose speed encodes
cos(lon), sin(lon) and latitude. It decodes each pixel back to (lat, lon) and compares
the result with the inspector's pick at that pixel. This mode exists only for the tests.

The fix uses no opacity, longitude-offset or colour compensation.

## Screenshots

All three sets use identical settings: 1536 × 730 CSS px at DPR 1.25, `?export=1`,
playback paused at the same step, the same camera and the same layer settings.

| View | Settings |
|---|---|
| 1 Africa, land mask | no layers, no overlay, step 9, camera 5°N 20°E, dist 3.2 |
| 2 Pacific, wind error | wind on, error overlay, step 31 (+192 h), camera 25°S 150°W, dist 4.0 |
| 3 Agulhas, current speed | ocean on, current-speed overlay, step 15, camera 30°S 35°E, dist 3.2 |
| 4 North Atlantic, combined | wind + ocean, no overlay, step 9, camera 36°N 50°W, dist 3.2 |

* `before-*.jpg`: the inward-wound mesh.
* `after-*.jpg`: only the winding fixed, with all visual tuning unchanged.
* `retuned-*.jpg`: after the palette reassessment below.

In `before-1`, the shading inside Africa's coastline is the dark ocean of the far
Pacific. In `after-1`, it is land.

## Palette and brightness reassessment

The earlier "washed-out globe" tuning was done while the overlays were coming from the
far hemisphere. That made them look unrelated to the coastlines and particles. Reviewed
with correct geometry:

* **Overlay opacity.**
  * Before: a value-dependent fade (`smoothstep(0.04, 0.4, x)`), applied on top of the
    colour ramp. That gave low values two encodings, and it was partly compensating for
    the mismatch.
  * Now: opacity is constant (0.8, error 0.85), and the colour ramp alone carries the
    value. Each ramp's low end is already near the background colour.
* **Land under an overlay.**
  * Before: 0.7× overlay opacity.
  * Now: 0.8×, enough for the coastline to read without washing out the field.
* **Error overlay range.**
  * Before: 0–10 m s⁻¹.
  * Now: 0–12 m s⁻¹, the same scale as the M2 error maps (`evaluate_graphcast.py`), so
    the globe and the report can be compared directly.
* **Land base colour.** Slightly darker (0.082 → 0.066), so the overlays dominate and
  land still separates from the ocean.
* **Particles.** Unchanged. Trails were always drawn as separate geometry with their own
  facing fade, so their tuning did not depend on the mesh. In the corrected views, wind
  and ocean trails stay distinguishable over the overlays.

The M3 preview stills in `docs/milestones/img/` were recaptured from the corrected viewer.
