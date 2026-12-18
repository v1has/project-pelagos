"""Build the web derivative (pelagos/webpack.py) of local research artifacts.

    python scripts/build_web.py artifacts/<id> [artifacts/<id> ...] [--stats-steps N]

Writes artifacts/<id>/web/index.json and per-step chunks. The research artifact is
read-only input: its checksums are verified first and it is never modified.
"""

from __future__ import annotations

import argparse
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from pelagos import webpack  # noqa: E402


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("artifacts", nargs="+", type=Path)
    ap.add_argument("--stats-steps", type=int, default=None,
                    help="measure coarse-level degradation on N evenly spaced steps (default: all)")
    a = ap.parse_args()
    for d in a.artifacts:
        t = time.time()
        print(f"{d.name}:")
        p = webpack.build(d, stats_steps=a.stats_steps)
        print(f"  wrote {p} in {time.time() - t:.1f} s")


if __name__ == "__main__":
    main()
