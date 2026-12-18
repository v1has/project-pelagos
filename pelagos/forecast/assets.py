"""Download and verify public GraphCast assets from the dm_graphcast bucket.

Uses the bucket's public HTTPS endpoint anonymously: no Google credentials are
read, requested or stored. Each file is checked against the MD5 hash and size
the bucket publishes, so a truncated or tampered download is rejected.
"""

from __future__ import annotations

import base64
import hashlib
import json
import shutil
import time
import urllib.parse
import urllib.request
from pathlib import Path

BUCKET = "dm_graphcast"
_META = "https://storage.googleapis.com/storage/v1/b/{bucket}/o/{obj}"
_MEDIA = "https://storage.googleapis.com/{bucket}/{obj}"
_ALLOWED_PREFIXES = ("graphcast/params/", "graphcast/stats/", "graphcast/dataset/")


def _check_object(obj: str) -> None:
    if not obj.startswith(_ALLOWED_PREFIXES) or ".." in obj:
        raise ValueError(f"refusing to fetch unexpected object {obj!r}")


def object_metadata(obj: str) -> dict:
    _check_object(obj)
    url = _META.format(bucket=BUCKET, obj=urllib.parse.quote(obj, safe=""))
    with urllib.request.urlopen(url, timeout=60) as r:
        return json.load(r)


def _md5_file(path: Path) -> str:
    h = hashlib.md5()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 22), b""):
            h.update(chunk)
    return base64.b64encode(h.digest()).decode()


def fetch(obj: str, dest_dir: Path, verbose: bool = True, max_attempts: int = 20) -> Path:
    """Download obj into dest_dir (skipping if already present and valid)."""
    meta = object_metadata(obj)
    dest_dir = Path(dest_dir)
    dest_dir.mkdir(parents=True, exist_ok=True)
    dest = dest_dir / Path(obj).name
    size = int(meta["size"])
    if dest.exists() and dest.stat().st_size == size and _md5_file(dest) == meta["md5Hash"]:
        return dest
    tmp = dest.with_suffix(dest.suffix + ".part")
    url = _MEDIA.format(bucket=BUCKET, obj=urllib.parse.quote(obj))
    if verbose:
        print(f"downloading {obj} ({size / 1e6:.1f} MB)", flush=True)
    # Resume from a partial file and retry stalled connections (slow links are common).
    for attempt in range(1, max_attempts + 1):
        have = tmp.stat().st_size if tmp.exists() else 0
        if have >= size:
            break
        req = urllib.request.Request(url, headers={"Range": f"bytes={have}-"})
        try:
            with urllib.request.urlopen(req, timeout=60) as r, open(tmp, "ab") as f:
                if r.status != 206 and have:
                    f.truncate(0)
                shutil.copyfileobj(r, f, length=1 << 20)
        except (OSError, TimeoutError) as e:  # urllib errors subclass OSError
            got = tmp.stat().st_size if tmp.exists() else 0
            if verbose:
                print(f"  attempt {attempt}: {type(e).__name__} at {got / 1e6:.1f} MB, resuming",
                      flush=True)
            time.sleep(min(30, 2 * attempt))
    if tmp.stat().st_size != size or _md5_file(tmp) != meta["md5Hash"]:
        tmp.unlink(missing_ok=True)
        raise IOError(f"verification failed for {obj}")
    tmp.replace(dest)
    return dest
