"""Publishing completed artifacts to the static public site (docs/publishing.md).

Nothing here uploads, deploys or runs a forecast. The steps are separate on purpose:

1. stage   (admin, own machine): a research artifact or the zip downloaded from Colab or
           GitHub Actions -> validated -> web derivative -> one deterministic tar + SHA-256.
2. upload  (admin, own credentials): attach the tar to a GitHub release. Not done by code.
3. approve (admin, a commit): pin the tar's SHA-256 in published.json on main.
4. site    (CI or local, read-only): fetch pinned tars, verify, assemble a static folder.

Every input is untrusted until checked: archives may hold traversal paths, links or
bombs; manifests may hold markup; a release asset may have been replaced after approval.
"""

from __future__ import annotations

import hashlib
import json
import re
import shutil
import stat
import tarfile
import tempfile
import zipfile
from pathlib import Path, PurePosixPath

from . import webpack
from .artifact import (_ID_RE, MAX_MANIFEST_BYTES, ArtifactError, parse_manifest_bytes)

MAX_ARCHIVE_BYTES = 1024 ** 3             # compressed upload
MAX_ARCHIVE_FILES = 4000
MAX_TOTAL_BYTES = 2 * 1024 ** 3           # sum of declared sizes inside an archive
MAX_SITE_BYTES = 900 * 1024 ** 2          # GitHub Pages limits a site to 1 GB
_RESEARCH_FILE = re.compile(r"^(manifest\.json|[a-z0-9_]{1,40}\.[a-z0-9_]{1,40}\.i16\.gz)$")
_WEB_FILE = re.compile(r"^(index\.json|[a-z0-9_]{1,40}\.[a-z0-9_]{1,40}\.L[1-9][0-9]?\.[0-9]{4}\.bin\.gz)$")
_BUNDLE_URL = re.compile(r"^https://github\.com/[A-Za-z0-9-]{1,39}/[A-Za-z0-9._-]{1,100}/releases/download/"
                         r"[A-Za-z0-9._-]{1,100}/[a-z0-9][a-z0-9._-]{2,110}\.tar$")
_SHA = re.compile(r"^[0-9a-f]{64}$")


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as fh:
        while b := fh.read(1 << 20):
            h.update(b)
    return h.hexdigest()


def _copy_limited(src, dst, limit: int, what: str) -> int:
    """Copy at most `limit` bytes, whatever the archive header claimed."""
    n = 0
    while b := src.read(1 << 20):
        n += len(b)
        if n > limit:
            raise ArtifactError(f"{what}: larger than declared")
        dst.write(b)
    return n


def _member_name(name: str, allowed: re.Pattern, prefix: set[str]) -> str:
    """Only '<allowed file>' or '<artifact id>/<allowed file>', with one common folder."""
    if "\\" in name or "\x00" in name or len(name) > 250:
        raise ArtifactError(f"archive: unsafe name {name[:60]!r}")
    parts = PurePosixPath(name).parts
    if name.startswith("/") or ".." in parts or not 1 <= len(parts) <= 2 or not allowed.match(parts[-1]):
        raise ArtifactError(f"archive: unexpected entry {name[:60]!r}")
    prefix.add(parts[0] if len(parts) == 2 else "")
    if len(prefix) > 1 or not all(p == "" or _ID_RE.match(p) for p in prefix):
        raise ArtifactError("archive: expected a single artifact folder")
    return parts[-1]


def extract_zip(src: Path, dest: Path) -> None:
    """Extract a research-artifact zip. Writes flat, allow-listed names only."""
    if src.stat().st_size > MAX_ARCHIVE_BYTES:
        raise ArtifactError("archive too large")
    try:
        z = zipfile.ZipFile(src)
    except zipfile.BadZipFile as e:
        raise ArtifactError(f"not a zip archive: {e}") from None
    with z:
        infos = [i for i in z.infolist() if not i.is_dir()]
        if not 1 <= len(infos) <= MAX_ARCHIVE_FILES:
            raise ArtifactError("archive: unexpected number of files")
        if sum(i.file_size for i in infos) > MAX_TOTAL_BYTES:
            raise ArtifactError("archive: expands beyond the size limit")
        prefix: set[str] = set()
        seen = set()
        for i in infos:
            name = _member_name(i.filename, _RESEARCH_FILE, prefix)
            if i.flag_bits & 1 or stat.S_ISLNK(i.external_attr >> 16) or name in seen:
                raise ArtifactError(f"archive: encrypted, linked or duplicate entry {name!r}")
            seen.add(name)
            try:
                with z.open(i) as r, open(dest / name, "wb") as w:
                    _copy_limited(r, w, i.file_size, name)
            except (zipfile.BadZipFile, EOFError, OSError) as e:
                raise ArtifactError(f"archive: {name}: {e}") from None


def extract_tar(src: Path, dest: Path) -> None:
    """Extract a web bundle: regular files with allow-listed names only."""
    if src.stat().st_size > MAX_ARCHIVE_BYTES:
        raise ArtifactError("bundle too large")
    try:
        t = tarfile.open(src, "r:")      # uncompressed only: chunks are already gzipped
    except tarfile.TarError as e:
        raise ArtifactError(f"not a tar archive: {e}") from None
    with t:
        prefix: set[str] = set()
        seen, total = set(), 0
        for k, m in enumerate(t):
            name = _member_name(m.name, _WEB_FILE, prefix)
            total += m.size
            if not m.isreg() or name in seen or k >= MAX_ARCHIVE_FILES or total > MAX_TOTAL_BYTES:
                raise ArtifactError(f"bundle: refused entry {name!r}")
            seen.add(name)
            with open(dest / name, "wb") as w:
                _copy_limited(t.extractfile(m), w, m.size, name)


def check_provenance(m: dict) -> None:
    """What a published artifact must state, beyond being well formed."""
    if not m.get("attribution"):
        raise ArtifactError("attribution is required to publish")
    if not (m.get("model") or {}).get("name"):
        raise ArtifactError("model.name is required to publish")
    for f in m["fields"]:
        if not f["source"].strip():
            raise ArtifactError(f"{f['name']}.{f['role']}: source is required to publish")


def stage(src: Path, out: Path, log=print) -> dict:
    """Validate a research artifact (folder or zip), derive the web form, write the bundle.

    Returns the published.json entry (without a url) and writes <out>/<id>.web.tar.
    """
    out = Path(out)
    out.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="pelagos-stage-") as tmp:
        work = Path(tmp) / "research"
        work.mkdir()
        if Path(src).is_dir():
            m = parse_manifest_bytes((Path(src) / "manifest.json").read_bytes())
            for n in ["manifest.json", *(f["file"] for f in m["fields"])]:   # names validated above
                shutil.copyfile(Path(src) / n, work / n)
        else:
            extract_zip(Path(src), work)
        m = parse_manifest_bytes((work / "manifest.json").read_bytes())
        missing = [f["file"] for f in m["fields"] if not (work / f["file"]).is_file()]
        if missing:
            raise ArtifactError(f"missing field files: {missing}")
        extra = {p.name for p in work.iterdir()} - {"manifest.json", *(f["file"] for f in m["fields"])}
        if extra:
            raise ArtifactError(f"files not listed in the manifest: {sorted(extra)[:3]}")
        check_provenance(m)
        web = Path(tmp) / "web"
        webpack.build(work, web, log=log)        # verifies every research checksum first
        bundle = out / f"{m['artifact_id']}.web.tar"
        with tarfile.open(bundle, "w", format=tarfile.USTAR_FORMAT) as t:
            for p in sorted(web.iterdir()):      # fixed order and metadata: reproducible bytes
                ti = tarfile.TarInfo(f"{m['artifact_id']}/{p.name}")
                ti.size, ti.mode = p.stat().st_size, 0o644
                with open(p, "rb") as fh:
                    t.addfile(ti, fh)
    entry = {"artifact_id": m["artifact_id"], "sha256": sha256_file(bundle), "bytes": bundle.stat().st_size}
    verify_bundle(bundle, entry)
    log(f"  {bundle} · {entry['bytes'] / 1e6:.1f} MB · sha256 {entry['sha256']}")
    return entry


def verify_web_dir(d: Path) -> dict:
    """Every chunk the index names is present, intact and decodes; nothing else is there."""
    ix = webpack.parse_web_index_bytes((d / "index.json").read_bytes())
    names = {"index.json"}
    for f in ix["fields"]:
        for lv in f["levels"]:
            for t, c in enumerate(lv["chunks"]):
                webpack.read_chunk(d, ix, f, lv["factor"], t)
                names.add(c["file"])
    extra = {p.name for p in d.iterdir()} - names
    if extra:
        raise ArtifactError(f"files not listed in the index: {sorted(extra)[:3]}")
    return ix


def verify_bundle(bundle: Path, entry: dict, dest: Path | None = None) -> dict:
    """Check a bundle against its pinned entry; optionally leave it extracted in dest."""
    if bundle.stat().st_size != entry["bytes"] or sha256_file(bundle) != entry["sha256"]:
        raise ArtifactError(f"{entry['artifact_id']}: bundle does not match its pinned checksum")
    with tempfile.TemporaryDirectory(prefix="pelagos-verify-") as tmp:
        d = Path(tmp) / "web"
        d.mkdir()
        extract_tar(bundle, d)
        ix = verify_web_dir(d)
        if ix["artifact_id"] != entry["artifact_id"]:
            raise ArtifactError("bundle holds a different artifact than its pin")
        if dest is not None:
            shutil.copytree(d, dest)
    return ix


def parse_published(raw: bytes) -> list[dict]:
    """published.json: the allow-list of approved bundles, changed only by a commit."""
    if len(raw) > MAX_MANIFEST_BYTES:
        raise ArtifactError("published.json too large")
    try:
        d = json.loads(raw.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as e:
        raise ArtifactError(f"published.json: {e}") from None
    if not isinstance(d, dict) or d.get("format") != "pelagos-published" or not isinstance(d.get("artifacts"), list):
        raise ArtifactError("published.json: unexpected format")
    ids = set()
    for e in d["artifacts"]:
        if not isinstance(e, dict) or set(e) != {"artifact_id", "sha256", "bytes", "url"}:
            raise ArtifactError("published.json: entries need exactly artifact_id, sha256, bytes, url")
        if not _ID_RE.match(str(e["artifact_id"])) or e["artifact_id"] in ids:
            raise ArtifactError("published.json: invalid or duplicate artifact_id")
        if not _SHA.match(str(e["sha256"])) or type(e["bytes"]) is not int or not 0 < e["bytes"] <= MAX_ARCHIVE_BYTES:
            raise ArtifactError(f"{e['artifact_id']}: invalid checksum or size")
        if not _BUNDLE_URL.match(str(e["url"])):
            raise ArtifactError(f"{e['artifact_id']}: url must be a GitHub release asset")
        ids.add(e["artifact_id"])
    return d["artifacts"]


def catalog_entry(ix: dict) -> dict:
    return {
        "id": ix["artifact_id"], "title": ix.get("title", ""), "mode": ix["mode"],
        "init_time": ix.get("init_time"), "n_times": len(ix["valid_times"]),
        "first_time": ix["valid_times"][0], "last_time": ix["valid_times"][-1], "web": True,
        "fields": [{"name": f["name"], "role": f["role"], "kind": f["kind"]} for f in ix["fields"]],
    }


def build_site(web: Path, entries: list[dict], bundles: Path, out: Path, log=print) -> None:
    """Static public site: the viewer plus verified web bundles. No server code, no tests."""
    if out.exists():
        raise ArtifactError(f"{out} already exists; choose a new folder")
    shutil.copytree(web, out, ignore=shutil.ignore_patterns("tests", "prototypes", "artifacts", "*.map", ".*"))
    (out / "artifacts").mkdir()
    cat = []
    for e in entries:
        d = out / "artifacts" / e["artifact_id"]
        d.mkdir()
        ix = verify_bundle(bundles / f"{e['artifact_id']}.web.tar", e, d / "web")
        cat.append(catalog_entry(ix))
        log(f"  {e['artifact_id']}: verified {e['bytes'] / 1e6:.1f} MB")
    (out / "artifacts" / "index.json").write_text(
        json.dumps({"format": "pelagos-catalog", "artifacts": cat}, separators=(",", ":")), encoding="utf-8")
    (out / ".nojekyll").write_text("")
    total = sum(p.stat().st_size for p in out.rglob("*") if p.is_file())
    if total > MAX_SITE_BYTES:
        raise ArtifactError(f"site is {total / 1e6:.0f} MB, above the {MAX_SITE_BYTES / 1e6:.0f} MB limit")
    log(f"  site: {total / 1e6:.1f} MB in {out}")
