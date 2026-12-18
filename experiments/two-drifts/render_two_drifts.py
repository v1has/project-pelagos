"""Render the offline Two Drifts demo from the recorded, derived tracks."""
from __future__ import annotations

import argparse
import base64
import json
from pathlib import Path


HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]


def render_html(data: dict, basemap: Path, template: Path, output: Path) -> None:
    packed_map = base64.b64encode(basemap.read_bytes()).decode("ascii")
    data_json = json.dumps(data, separators=(",", ":"), allow_nan=False).replace("<", "\\u003c")
    html = template.read_text(encoding="utf-8")
    html = html.replace("{{PROBE_DATA}}", data_json).replace("{{BASEMAP}}", packed_map)
    output.write_text(html, encoding="utf-8")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--tracks", type=Path, default=HERE / "two-drifts-tracks.json")
    args = parser.parse_args()
    data = json.loads(args.tracks.read_text(encoding="utf-8"))
    render_html(data, ROOT / "web/assets/basemap.bin", HERE / "two-drifts-template.html", args.out)


if __name__ == "__main__":
    main()
