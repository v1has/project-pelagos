# Test fixtures

Real responses from `https://tds.hycom.org/thredds/dodsC/GLBy0.08/expt_93.0/uv3z`,
saved 2026-12-18. HYCOM data: "Approved for public release. Distribution unlimited."

| File | Request |
|---|---|
| `hycom_uv3z_water_u_probe.dods` | `water_u.water_u[8985][0][2875:1:2876][3562:1:3564]` (2022-01-01T12, surface, 35.00–35.04 N, 284.96–285.12 E) |
| `hycom_uv3z_time_tau_probe.dods` | `time[8981:1:8985],tau[8981:1:8985]` (2022-01-01T00–12) |

They are used only to test parsing; they are not presented as scientific results.

`two_drifts_tracks.json` is copied unchanged from Sol's Two Drifts prototype
(branch `codex/pelagos-research-audit`, commit 5ecde95). Its separate integrator is the
independent check on `pelagos/release.py`.
