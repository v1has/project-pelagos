"""Publishing pipeline: untrusted archives, pinned checksums, site assembly."""

from __future__ import annotations

import io
import json
import stat
import tarfile
import zipfile

import pytest

from pelagos import publish
from pelagos.artifact import ArtifactError

from web_cases import make_artifact

QUIET = lambda *_: None  # noqa: E731


@pytest.fixture
def research(tmp_path):
    d = make_artifact(tmp_path / "src", nt=2)
    m = json.loads((d / "manifest.json").read_text())
    m["attribution"] = ["unit test"]
    (d / "manifest.json").write_text(json.dumps(m))
    return d


def zip_of(d, path, folder=True, extra=()):
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as z:
        for p in sorted(d.iterdir()):
            if p.is_file():
                z.write(p, f"{d.name}/{p.name}" if folder else p.name)
        for name, data in extra:
            z.writestr(name, data)
    return path


def pinned(entry):
    url = f"https://github.com/o/r/releases/download/v1/{entry['artifact_id']}.web.tar"
    return {**entry, "url": url}


def test_stage_accepts_folder_and_zip_with_identical_reproducible_bundles(research, tmp_path):
    a = publish.stage(research, tmp_path / "a", log=QUIET)
    b = publish.stage(zip_of(research, tmp_path / "x.zip"), tmp_path / "b", log=QUIET)
    c = publish.stage(zip_of(research, tmp_path / "y.zip", folder=False), tmp_path / "c", log=QUIET)
    assert a == b == c


@pytest.mark.parametrize("name", ["../evil.i16.gz", "/abs/manifest.json", "web-test/../../manifest.json", "a/b/c.i16.gz",
                                  "web-test/run.sh", "other-id/manifest.json", "web-test\\x.y.i16.gz", "web-test/.env",
                                  "web-test/manifest.json"])
def test_zip_with_unexpected_entries_refused(research, tmp_path, name):
    out = tmp_path / "out"
    with pytest.warns() if name == "web-test/manifest.json" else _nullcontext():
        z = zip_of(research, tmp_path / "x.zip", extra=[(name, b"x")])
    with pytest.raises(ArtifactError):
        publish.stage(z, out, log=QUIET)
    assert not list(out.glob("*.tar"))


def _nullcontext():
    import contextlib
    return contextlib.nullcontext()


def test_zip_symlink_refused(research, tmp_path):
    z = zip_of(research, tmp_path / "x.zip")
    with zipfile.ZipFile(z, "a") as zf:
        i = zipfile.ZipInfo("web-test/link.external.i16.gz")
        i.external_attr = (stat.S_IFLNK | 0o777) << 16
        zf.writestr(i, "/etc/passwd")
    with pytest.raises(ArtifactError, match="linked"):
        publish.stage(z, tmp_path / "o", log=QUIET)


def test_zip_bomb_refused_before_extraction(research, tmp_path, monkeypatch):
    monkeypatch.setattr(publish, "MAX_TOTAL_BYTES", 100_000)
    z = zip_of(research, tmp_path / "x.zip", extra=[("web-test/a.b.i16.gz", b"\0" * 1_000_000)])
    with pytest.raises(ArtifactError, match="expands"):
        publish.stage(z, tmp_path / "o", log=QUIET)


def test_not_an_archive_refused(tmp_path):
    p = tmp_path / "x.zip"
    p.write_bytes(b"hello")
    with pytest.raises(ArtifactError):
        publish.stage(p, tmp_path / "o", log=QUIET)


@pytest.mark.parametrize("edit", [lambda m: m.pop("attribution"), lambda m: m["model"].pop("name"),
                                  lambda m: m["fields"][0].update(source=" "),
                                  lambda m: m["fields"][0].update(sha256_uncompressed="0" * 64)])
def test_stage_requires_provenance_and_intact_data(research, tmp_path, edit):
    m = json.loads((research / "manifest.json").read_text())
    edit(m)
    (research / "manifest.json").write_text(json.dumps(m))
    with pytest.raises(ArtifactError):
        publish.stage(research, tmp_path / "o", log=QUIET)


def test_replaced_bundle_refused(research, tmp_path):
    e = publish.stage(research, tmp_path / "o", log=QUIET)
    b = tmp_path / "o" / "web-test.web.tar"
    raw = bytearray(b.read_bytes())
    raw[len(raw) // 2] ^= 1
    b.write_bytes(raw)
    with pytest.raises(ArtifactError, match="pinned checksum"):
        publish.verify_bundle(b, e)


def repack(bundle, change):
    """Rewrite a tar through change(list of (TarInfo, bytes)), return its new entry."""
    with tarfile.open(bundle) as t:
        items = [(m, t.extractfile(m).read()) for m in t]
    with tarfile.open(bundle, "w") as t:
        for m, b in change(items):
            t.addfile(m, io.BytesIO(b) if m.isreg() else None)
    return {"artifact_id": "web-test", "sha256": publish.sha256_file(bundle), "bytes": bundle.stat().st_size}


def _extra(name, kind=tarfile.REGTYPE, data=b"x"):
    m = tarfile.TarInfo(name)
    m.type, m.size, m.linkname = kind, len(data) if kind == tarfile.REGTYPE else 0, "/etc/passwd"
    return m, data


@pytest.mark.parametrize("change", [
    lambda it: it + [_extra("web-test/../../x")],
    lambda it: it + [_extra("web-test/evil.html")],
    lambda it: it + [_extra("web-test/a.b.L1.0000.bin.gz", tarfile.SYMTYPE)],
    lambda it: it + [_extra("web-test/a.b.L1.0000.bin.gz")],     # allowed name, not in the index
    lambda it: it[:-1],                                          # a chunk is missing
    lambda it: it + it[-1:],                                     # duplicate
])
def test_even_a_correctly_pinned_bundle_must_be_well_formed(research, tmp_path, change):
    """The pin says who approved it; the contents are still checked."""
    publish.stage(research, tmp_path / "o", log=QUIET)
    b = tmp_path / "o" / "web-test.web.tar"
    e = repack(b, change)
    with pytest.raises((ArtifactError, OSError)):
        publish.verify_bundle(b, e)


def _published(*entries):
    return json.dumps({"format": "pelagos-published", "artifacts": list(entries)}).encode()


def test_site_contains_only_the_viewer_and_verified_artifacts(research, tmp_path):
    e = pinned(publish.stage(research, tmp_path / "b", log=QUIET))
    web = tmp_path / "web"
    (web / "tests").mkdir(parents=True)
    (web / "index.html").write_text("<!doctype html>")
    (web / "tests" / "t.html").write_text("x")
    (web / ".env").write_text("SECRET=1")
    publish.build_site(web, publish.parse_published(_published(e)), tmp_path / "b", tmp_path / "site", log=QUIET)
    files = {p.relative_to(tmp_path / "site").as_posix() for p in (tmp_path / "site").rglob("*") if p.is_file()}
    assert "index.html" in files and "artifacts/web-test/web/index.json" in files
    assert not [f for f in files if "tests/" in f or f.endswith((".env", ".i16.gz", "manifest.json"))]
    cat = json.loads((tmp_path / "site" / "artifacts" / "index.json").read_text())
    assert cat["artifacts"][0]["id"] == "web-test" and cat["artifacts"][0]["web"] is True


@pytest.mark.parametrize("edit", [
    {"url": "http://github.com/o/r/releases/download/v/web-test.web.tar"},
    {"url": "https://evil.example/web-test.web.tar"},
    {"url": "https://github.com/o/r/releases/download/v/../../x.tar"},
    {"sha256": "xyz"}, {"bytes": 10 ** 12}, {"bytes": True}, {"artifact_id": "../x"}, {"extra": 1},
])
def test_published_list_is_strict(edit):
    ok = {"artifact_id": "web-test", "sha256": "a" * 64, "bytes": 10,
          "url": "https://github.com/o/r/releases/download/v1/web-test.web.tar"}
    assert publish.parse_published(_published(ok)) == [ok]
    with pytest.raises(ArtifactError):
        publish.parse_published(_published({**ok, **edit}))
    with pytest.raises(ArtifactError):
        publish.parse_published(_published(ok, ok))
