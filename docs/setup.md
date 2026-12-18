# Local setup

Tested on Windows 11, Python 3.12, CPU only (Intel i5-1334U, 16 GB RAM).
Linux and macOS should work the same way.

```bash
python -m venv .venv
.venv/Scripts/python -m pip install -e ".[graphcast,dev]"      # Linux/macOS: .venv/bin/python
# GraphCast package, pinned, without its Colab-only dependencies:
.venv/Scripts/python -m pip install --no-deps \
  "graphcast @ https://github.com/google-deepmind/weathernext/archive/08cf73625c9d12bd9aaa038868bcb2fe488f2a22.zip"
.venv/Scripts/python -m pytest
```

Why `--no-deps`: the pinned `setup.py` lists `colabtools` and `dinosaur-dycore`, which are
only needed for Colab and GenCast, and `colabtools` does not install on Windows. The
`graphcast` extra lists what GraphCast inference actually imports.

Why `xarray==2026.2.0`: the pinned GraphCast code calls `xarray.Dataset(dataset)`,
which xarray 2026.12 rejects; upstream weathernext caps xarray at 2026.2.0. The runner
also opens the example files with `decode_timedelta=True` because newer xarray no longer
decodes their integer-hour `time` axis by default. `requirements-graphcast.lock.txt`
records the exact environment of the verified run.

Why this commit: `google-deepmind/graphcast` is now `google-deepmind/weathernext`. Tag
`v0.2` (commit `08cf736`) is the last release with the original `graphcast` package
layout that the demo notebook was written against; later tags move the code to
`weathernext.*`.

## Run GraphCast

```bash
# smoke test, 1 step (downloads ~210 MB)
.venv/Scripts/python scripts/run_graphcast.py configs/graphcast_small_era5_2022-01-01.toml --steps 1
# full 10-day reproduction (downloads the 920 MB 40-step example file)
.venv/Scripts/python scripts/run_graphcast.py configs/graphcast_small_era5_2022-01-01.toml
```

Downloads go to `data/` (ignored by Git) from the public `dm_graphcast` bucket over
anonymous HTTPS, are resumed if interrupted, and are checked against the bucket's MD5.

## Hardware notes

* GraphCast_small at 1° runs on CPU: one 6 h step took 20 s including compilation and
  3.1 GB peak memory on an i5-1334U laptop (`docs/milestones/m1-feasibility.md`).
  A 40-step CPU run is expected to fit in 16 GB but has not been measured.
* GraphCast at 0.25° (and the operational model) needs a GPU/TPU with large memory;
  use the Colab notebook (planned M5) for those.
* No NVIDIA GPU here, so JAX uses its CPU backend.
