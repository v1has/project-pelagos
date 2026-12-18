# Claude integration guide

This research snapshot sits on top of Pelagos main at `ca7de66`. The audit documents remaining bugs and the existing winding and signed-zero fixes. The prototype is a standalone read-only experiment. Its input is three sets of derived model tracks, and its renderer uses the existing Natural Earth basemap.

## Open and verify

From the repository root, use Python to build the prototype and open the resulting HTML.

```sh
python experiments/two-drifts/render_two_drifts.py --out two-drifts.html
```

Expected endpoint separations at +72 h are 115.2 km, 125.6 km and 23.9 km in release-selector order. The slider returns to 0.0 km at release. The recorded coordinates and checked-in basemap are the only data the demo needs.

For the viewer audit, run `python scripts/serve.py --port 18765` with the project's Python dependencies. Launch an isolated Chromium profile with remote debugging on loopback. These are example POSIX commands. On Windows substitute the browser executable and a fresh profile path.

```sh
chromium --headless --remote-debugging-address=127.0.0.1 --remote-debugging-port=19222 \
  --user-data-dir="$(mktemp -d)" --use-angle=swiftshader --enable-unsafe-swiftshader about:blank
```

In a separate terminal, with Node.js 22 or newer, run the default synthetic audit and the optional prototype interaction check. The runner writes screenshots to a temporary folder by default and prints the destination.

```sh
node docs/research/pelagos-audit/checks/browser-audit.mjs
node docs/research/pelagos-audit/checks/browser-audit.mjs --prototype two-drifts.html
python -m pytest -q
```

The browser runner gates the repository suite and independent near/far readback. Other probes print observations about open bugs, so a zero exit code still allows those findings. To rerun the historical flow and provenance checks, place the 40-step GraphCast/ERA5 and 41-step HYCOM artifacts in the served artifacts directory and add `--historical`. The independent artifact reduction uses NumPy and the same two manifest directories.

```sh
node docs/research/pelagos-audit/checks/browser-audit.mjs --historical
python docs/research/pelagos-audit/checks/artifact-audit.py --artifacts artifacts
```

## First implementation slice

1. Retain the winding, occlusion and signed-zero browser regressions when touching the renderer. Start with short, independent fixes for exact-time masking and HYCOM source labels. Require the interior-knot wet sample to survive and show the two sources at 09:00 UTC on 1 January 2022.
2. Before accepting regional artifacts, enforce longitude coverage consistently in the Python, CPU and GLSL samplers. Before accepting user uploads, enforce strict bounded schemas and render provenance as text. The [audit](README.md) gives concrete fixtures and fixes.
3. Integrate the experiment as a deliberate globe selection using the existing picker and timeline. Keep visual flow trails and physical time integration separate. Start with the three cached releases. Add arbitrary releases only once nearby time slices can stream and mask crossings are handled. Keep desktop and mobile previews and separate modeled and observed tracks in labels.
