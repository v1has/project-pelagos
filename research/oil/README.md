# Adrift, PyGNOME and OpenOil on the same oil

Runs the real packages on Pelagos' currents and wind and scores them. Nothing here is part of the site.
Plan: [oil-models-plan.md](../../docs/experiments/oil-models-plan.md). Results: [oil-models-results.md](../../docs/experiments/oil-models-results.md).

## Three environments

PyGNOME and OpenDrift need other versions of Python than each other and hundreds of packages, so each has its own. [micromamba](https://mamba.readthedocs.io) works without root:

    micromamba create -n gn -c conda-forge python=3.12 pygnome=1.1.23 hdf5=1.14.6      # about 0.7 GB
    micromamba create -n od -c conda-forge opendrift=1.14.13 netcdf4 xarray            # about 2.1 GB
    pip install -e ".[dev,drift]" netCDF4                                              # Pelagos' own

Without `python=3.12` and `hdf5` the search for a fitting set of PyGNOME packages did not end within minutes.

## Order

| | Environment | |
|---|---|---|
| 1 | Pelagos | `python scripts/fetch_drift_sources.py gulf`, `wind-2010`, `oil` |
| 2 | Pelagos | `python research/oil/fetch.py ...`, each name in its help; about 3 GB. HYCOM is slow: up to 40 minutes |
| 3 | od | `python research/oil/oils.py` |
| 4 | Pelagos | `python research/oil/forcing.py` |
| 5 | Pelagos | `python research/oil/compare.py adrift O-A O-A-still O-A-fine` |
| 6 | gn | `python research/oil/run_gnome.py O-A O-A-still O-A-fine O-B O-C` |
| 7 | od | `python research/oil/run_openoil.py O-A O-A-still O-A-fine O-B O-C D-...` ; 2 to 3 GB of memory for each `--procs` |
| 8 | Pelagos | `python research/oil/compare.py score`, then `left.py`; `figure.py` in od, at the end |
| 9 | all | `python research/oil/glad.py`, as in its help; then `thin.py` and `laser.py` (Pelagos) |
| 10 | Pelagos, od | `tracks.py starts` (Pelagos), `tracks.py run May20`, `run July2` (od), `paper.py`, `tracks.py pack`, `weight.py` (Pelagos) |
| 11 | gn | `python research/oil/ageing.py table`, then `check` |

Every run is one file in `data/oil/runs/`; what is there is not run again. Seeds are fixed. OpenDrift and PyGNOME draw their own random numbers, so another version may differ in the third digit.

## Another model, another spill

A model needs one runner that reads `data/oil/nc/*.nc` and `starts.npz` and writes, for each start, `lat24 lon24 on24` and the same for 48 and 72, with `mass` and `z` (0 at the surface) if it has them.
`compare.py score` finds it by its folder. Another spill needs outlines by day, and currents and wind in the same NetCDF form.
