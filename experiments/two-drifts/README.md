# Two drifts

An offline Pelagos experiment using 0 m HYCOM GOFS 3.1 currents from the January 2022 milestone artifact. It compares modeled tracks from the same release point while one run holds the source field fixed and the other advances through the archive.

Build the offline demo using Python and the recorded track points.

```sh
python experiments/two-drifts/render_two_drifts.py --out two-drifts.html
```

The renderer uses the repository's Natural Earth basemap and the compact [derived tracks](two-drifts-tracks.json). Open the resulting HTML in a browser.

To recompute the tracks from the original archive, use a checkout with the M4 artifact at `artifacts/hycom-gofs31-surface-2022-01-01-41steps`. This optional generator uses Python and NumPy.

```sh
python experiments/two-drifts/make-two-drifts.py --source . --out two-drifts.html --tracks-out recomputed-tracks.json
```

The runs start 3 January 2022 at 12:00 UTC. The time slider moves both runs together and the release selector changes the pair of tracks. Endpoint separation is measured along a great circle.

The generator checks the decompressed artifact SHA-256 and timestamp spacing. It uses bilinear geographic sampling, interpolation between six-hour archive steps, and fourth-order Runge–Kutta integration at 450 s. The selected release points illustrate a range of separations. At +72 h they produce 115.2 km, 125.6 km and 23.9 km of separation. Comparing 900 s and 450 s integrations gives a maximum difference of 2.7 m for the displayed paths.

HYCOM supplies modeled velocity fields. The tracks omit vertical motion and explicit particle diffusion. See the project's M4 milestone for data provenance and the effect of six-hour sampling.

[Audit and visual references](../../docs/research/pelagos-audit/README.md) · [Desktop preview](../../docs/research/pelagos-audit/previews/two-drifts.png) · [Mobile preview](../../docs/research/pelagos-audit/previews/two-drifts-mobile.png)
