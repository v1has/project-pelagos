# Audit of the oil comparison

Rules: [audit-plan.md](../../docs/experiments/audit-plan.md). Results: [audit-results.md](../../docs/experiments/audit-results.md).
It needs what [research/oil](../oil/README.md) makes first (`data/oil`, `data/gulf2010`). Environments are described there too: "project", "OpenDrift", "PyGNOME".

| Step | Where | Part of the plan |
|---|---|---|
| `python research/audit/fetch.py images buoys drifters hycom maps` | project; about 0.7 GB into `data/audit` | |
| `python research/audit/seen.py` | project | the hours of the images |
| `python research/audit/inputs.py doors buoys drifters published coast` | project | A1–A4 |
| `python research/audit/reader.py values` | OpenDrift | A5 |
| `python research/audit/reader.py runs <case> 3 11 20 28 37 45`, cases `hour quarter own-hour own-rk-hour old-hour hour-seed` | OpenDrift | A5, B |
| `run_gnome.one(("O-A-quarter", i))`, `("O-C-quarter", i)` for the same six `i` | PyGNOME | B |
| `python research/audit/score.py zero ways power spoiled wrong hours converge parts release shore models` | project | A4, B–F, I |
| `python research/audit/transport.py`, `spacing.py` | project | E; the repaired spacing |
| `python research/audit/forecast.py 72 24` | project, with poppler | G |
| `python research/audit/hole.py` | OpenDrift | H |

`fetch.py cover` (edges of the images) finds nothing: the archive keeps them one level deeper. Not followed up.

Sources: HYCOM GOMu0.04 and NESDIS outlines as before; NDBC buoys, NOAA Global Drifter Program, NOAA OR&R trajectory maps (US government, public domain); Hole et al. 2019, model output published with the paper.
