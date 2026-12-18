"""Admin commands for publishing completed artifacts (docs/publishing.md).

    python scripts/publish.py stage <artifact folder or zip> [--out runs/publish]
    python scripts/publish.py site --out runs/site [--bundles runs/publish] [--fetch]

`stage` validates and packs; it prints the entry to pin in published.json. `site` builds
the static site from pinned bundles; with --fetch it downloads missing ones from their
pinned GitHub release URLs. Neither uploads, deploys, or needs any credential.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from pelagos import publish  # noqa: E402
from pelagos.artifact import ArtifactError  # noqa: E402


def main() -> int:
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("stage")
    s.add_argument("source", type=Path)
    s.add_argument("--out", type=Path, default=ROOT / "runs" / "publish")
    s = sub.add_parser("site")
    s.add_argument("--out", type=Path, required=True)
    s.add_argument("--bundles", type=Path, default=ROOT / "runs" / "publish")
    s.add_argument("--published", type=Path, default=ROOT / "published.json")
    s.add_argument("--fetch", action="store_true")
    a = ap.parse_args()
    try:
        if a.cmd == "stage":
            entry = publish.stage(a.source, a.out)
            print("\nTo publish: attach the .tar to a GitHub release yourself, then add to published.json:\n")
            print(json.dumps({**entry, "url": "https://github.com/<owner>/<repo>/releases/download/<tag>/"
                              f"{entry['artifact_id']}.web.tar"}, indent=2))
        else:
            entries = publish.parse_published(a.published.read_bytes())
            if a.fetch:
                from pelagos.providers.http import fetch
                a.bundles.mkdir(parents=True, exist_ok=True)
                for e in entries:
                    dest = a.bundles / f"{e['artifact_id']}.web.tar"
                    if not dest.exists():
                        dest.write_bytes(fetch(e["url"], max_bytes=e["bytes"], timeout=600))
            publish.build_site(ROOT / "web", entries, a.bundles, a.out)
    except (ArtifactError, OSError) as e:
        print(f"refused: {e}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
