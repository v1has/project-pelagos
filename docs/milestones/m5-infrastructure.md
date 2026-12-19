# Milestone 5: streaming, memory, publishing, mobile

Measured 2026-12-18 on an i5-1334U laptop with Intel Iris Xe graphics (Chrome headless,
ANGLE D3D11, mains power). Nothing has been deployed.

## Before and after

Same Chrome, server, artifacts and accounting for both. "Before" is commit 933332b, which
downloaded whole files and drew RGBA32F textures. Medians of three runs; every run is in
[m5-bench.json](m5-bench.json). Reproduce with `scripts/bench_viewer.py`.

| | Desktop, local | Desktop, 50 Mbit/s | Phone emulation, 20 Mbit/s |
|---|---|---|---|
| First view | 1.97 → 1.19 s | 20.4 → 1.37 s | 47.6 → 2.64 s |
| Full display detail | 1.97 → 1.23 s | 20.4 → 2.09 s | 47.6 → 2.99 s (0.48°) |
| Downloaded by first view | 98.5 → 6.2 MB | 98.5 → 1.9 MB | 98.5 → 1.7 MB |
| Downloaded after playing all 10 days | 98.5 → 79.4 MB | 98.5 → 78.7 MB | 98.5 → 29.5 MB |
| Peak texture memory, all textures | 183 → 55 MB | 183 → 56 MB | 167 → 20 MB |
| Peak page process memory | 570 → 332 MB | 742 → 286 MB | 387 → 311 MB |
| Peak GPU process memory | 606 → 414 MB | 614 → 371 MB | 595 → 303 MB |
| Frame time, median / 95th percentile | 16.7 / 16.9 ms, unchanged | unchanged | 16.7 / 16.9 ms |

* "First view" is when the globe, wind and ocean are all drawn. The new viewer may draw the
  ocean at 0.96° for a moment, and says so on the timeline.
* Process memory includes Chrome itself, about 60 MB per process before the page opens. It
  varies between runs by up to 25%, so read it as a range and texture memory as exact.
* Frame times are capped by the 60 Hz display rate. They show no slowdown, not headroom.
* The phone column is **emulation on this laptop**: a 390 × 844 viewport at 3×, touch, main
  thread slowed 4×. The GPU is the laptop's, and the slowdown does not apply to worker
  threads. No physical phone has been tested.

## Numerical equivalence

| Check | Result |
|---|---|
| Native web chunks against the research file | bit-identical |
| Sampling, int16 textures against float32 | within 5.7e-6 m/s (Intel), 7.6e-6 (SwiftShader) |
| 60 advection steps, int16 against float32 | within 7.6e-6° (Intel), 6.1e-5° (SwiftShader) |

The stored precision of the currents is 0.001 m/s. Coarse levels do lose information. Against
the native grid, over all 41 steps:

| Level | Vector RMSE | 99th percentile | Mean speed change | Ocean cells lost near coasts |
|---|---|---|---|---|
| 0.48° (phones) | 0.074 m/s | 0.256 m/s | −0.021 m/s | 2.7% |
| 0.96° (preview) | 0.129 m/s | 0.44 m/s | −0.042 m/s | 5.3% |

The RMS current speed is 0.31 m/s, so the preview level is for the eye only. Readouts always
use the native grid. (Later change: while it loads, the inspector shows the coarser mean, labelled with
its spacing.)

The pipeline is **not zero-copy**; [architecture.md](../architecture.md#streaming) lists the
copies that remain.

## Failure behaviour

`scripts/check_failures.py` runs in CI. Three of its six cases failed on the previous viewer
and are fixed:

* An unreadable artifact stopped the whole page. Now the other one still opens, and the
  layer panel names the one that failed.
* A lost graphics context froze the page silently. Now it asks for a reload.
* "No forecast artifacts found" was cleared as soon as it was shown.

The other three already passed: normal loading, a tampered ocean step, and no WebGL2.

The checks also exposed the local server refusing connections under load, because Python's
default queue holds five. It now holds 128.

## Publishing and security

See [publishing.md](../publishing.md) and the [threat model](../threat-model.md). Both real
artifacts pass through the pipeline and give a 103.7 MB static site, within the 1 GB limit of
GitHub Pages. `published.json` is empty until the owner approves a release.

## Tests

237 Python tests. 46 browser tests on Intel D3D11 and SwiftShader. 6 failure checks on both.

## Limitations

* Playing all ten days of ocean on a desktop still transfers about 70 MB.
* A lost graphics context needs a manual reload.
* Only Chrome has been tested. Firefox and Safari have not.
* The HYCOM server is slow and not always reachable. A GitHub Actions run extracted the
  41 surface steps, but a later run on 2026-12-18 timed out before connecting.
