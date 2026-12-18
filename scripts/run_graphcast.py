"""Run GraphCast from a config and write a Pelagos artifact.

    python scripts/run_graphcast.py configs/graphcast_small_era5_2022-01-01.toml [--steps 4]

Downloads only public, checksum-verified assets from the dm_graphcast bucket.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from pelagos.forecast.graphcast_runner import run  # noqa: E402


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("config", type=Path)
    ap.add_argument("--steps", type=int, default=None, help="override rollout.steps (1-40)")
    args = ap.parse_args()
    path = run(args.config, steps=args.steps, repo_root=ROOT)
    m = json.loads(path.read_text(encoding="utf-8"))
    w = m["metrics"]["wind10m"]
    print(f"\nartifact: {path.parent}")
    p = w["persistence"]
    print(f"{'lead h':>7} {'u RMSE':>8} {'v RMSE':>8} {'spd MAE':>8} | persistence {'u':>6} {'v':>6}")
    for i, h in enumerate(w["lead_hours"]):
        if i < 4 or (i + 1) % 4 == 0:
            print(f"{h:7.0f} {w['u_rmse'][i]:8.3f} {w['v_rmse'][i]:8.3f} {w['speed_mae'][i]:8.3f} |"
                  f" {'':>11} {p['u_rmse'][i]:6.3f} {p['v_rmse'][i]:6.3f}")
    print(json.dumps(m["run"], indent=2))


if __name__ == "__main__":
    main()
