"""Public/admin separation and secret handling (docs/threat-model.md)."""

from __future__ import annotations

import http.client
import re
import subprocess
import sys
import threading
import urllib.request
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path

import pytest

from pelagos import providers
from pelagos.providers import http as phttp

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
WORKFLOWS = sorted((ROOT / ".github" / "workflows").glob("*.yml"))


# ---------------------------------------------------------------- local server: read-only
@pytest.fixture(scope="module")
def server(tmp_path_factory):
    import serve
    art = tmp_path_factory.mktemp("art")
    (art.parent / "secret.txt").write_text("secret")

    class Quiet(serve.Handler):
        def log_message(self, *a):
            pass
    srv = ThreadingHTTPServer(("127.0.0.1", 0), partial(Quiet, web=ROOT / "web", art=art))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    yield srv.server_port
    srv.shutdown()


def request(port, method, path):
    c = http.client.HTTPConnection("127.0.0.1", port, timeout=10)
    c.request(method, path)   # no body: the server closes without reading one, which can reset the connection
    r = c.getresponse()
    return r.status, r.read()


@pytest.mark.parametrize("method", ["POST", "PUT", "PATCH", "DELETE"])
@pytest.mark.parametrize("path", ["/", "/artifacts/index.json", "/artifacts/x/manifest.json"])
def test_no_write_methods(server, method, path):
    assert request(server, method, path)[0] == 501


@pytest.mark.parametrize("path", ["/artifacts/../secret.txt", "/artifacts/%2e%2e/secret.txt", "/../pyproject.toml",
                                  "/%2e%2e/pyproject.toml", "/artifacts/..%5csecret.txt", "/artifacts/", "/src/"])
def test_no_traversal_or_listings(server, path):
    status, body = request(server, "GET", path)
    assert status in (403, 404) and b"secret" not in body and b"[project]" not in body


def test_server_binds_to_loopback_only():
    assert '("127.0.0.1", a.port)' in (ROOT / "scripts" / "serve.py").read_text(encoding="utf-8")


# ---------------------------------------------------------------- compute is admin-only
def test_no_workflow_lets_outsiders_start_compute_or_reach_secrets():
    assert WORKFLOWS
    for p in WORKFLOWS:
        s = p.read_text(encoding="utf-8")
        assert "pull_request_target" not in s and "issue_comment" not in s and "repository_dispatch" not in s, p.name
        assert not re.search(r"\$\{\{[^}]*\bsecrets\b", s), f"{p.name} uses a secret"
        assert re.search(r"^permissions:\n  contents: read$", s, re.M), f"{p.name}: default token must be read-only"
        assert re.search(r"^\s+timeout-minutes: \d+$", s, re.M), f"{p.name}: jobs need a time limit"


def test_forecast_and_deploy_jobs_need_a_manual_start_by_someone_with_write_access():
    # workflow_dispatch requires write permission on the repository; anonymous visitors
    # and fork pull requests cannot trigger it.
    for name in ("artifacts.yml", "pages.yml"):
        s = (ROOT / ".github" / "workflows" / name).read_text(encoding="utf-8")
        on = s[s.index("\non:") + 4:s.index("\npermissions:")]
        triggers = re.findall(r"^  (\w+):", on, re.M)
        assert triggers == ["workflow_dispatch"], (name, triggers)


def test_workflow_inputs_never_reach_a_shell_as_source():
    """${{ inputs.x }} inside a run: block is script injection; they must go through env."""
    for p in WORKFLOWS:
        block = None
        for line in p.read_text(encoding="utf-8").splitlines():
            indent = len(line) - len(line.lstrip())
            if block is not None and line.strip() and indent <= block:
                block = None
            if re.match(r"\s*(- )?run:", line):
                block = indent
            if block is not None:
                assert not re.search(r"\$\{\{\s*(inputs|github\.event)", line), f"{p.name}: {line.strip()}"


def test_actions_are_pinned_to_commits():
    for p in WORKFLOWS:
        for ref in re.findall(r"uses:\s*(\S+)", p.read_text(encoding="utf-8")):
            assert re.search(r"@[0-9a-f]{40}$", ref), f"{p.name}: {ref}"


def test_the_public_viewer_has_no_way_to_write_or_authenticate():
    for p in (ROOT / "web").rglob("*"):
        if p.suffix not in (".js", ".html") or "tests" in p.parts:
            continue
        s = p.read_text(encoding="utf-8")
        assert not re.search(r"method:\s*[\"'](POST|PUT|PATCH|DELETE)|XMLHttpRequest|sendBeacon|WebSocket|localStorage|document\.cookie|Authorization", s), p
        assert "connect-src 'self'" in s or p.suffix != ".html", p


def test_no_credentials_in_tracked_files():
    files = subprocess.run(["git", "ls-files"], cwd=ROOT, capture_output=True, text=True)
    if files.returncode:
        pytest.skip("not a git checkout")
    pat = re.compile(r"gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{35}"
                     r"|-----BEGIN [A-Z ]*PRIVATE KEY-----|xox[bap]-[0-9A-Za-z-]{20,}")
    for f in files.stdout.splitlines():
        p = ROOT / f
        if p.is_file() and p.stat().st_size < 5_000_000:
            assert not pat.search(p.read_text(encoding="utf-8", errors="ignore")), f


# ---------------------------------------------------------------- provider downloads
@pytest.mark.parametrize("url", ["http://github.com/x", "https://evil.example/x", "https://github.com.evil.example/x",
                                 "https://user:pw@github.com/x", "https://github.com:8443/x", "file:///etc/passwd",
                                 "https://127.0.0.1/x", "https://169.254.169.254/latest/meta-data"])
def test_fetch_refuses_other_hosts_and_schemes(url):
    with pytest.raises(phttp.FetchError) as e:
        phttp.fetch(url, max_bytes=10)
    assert "pw" not in str(e.value)


def test_redirects_are_rechecked():
    h = phttp._CheckedRedirects()
    with pytest.raises(phttp.FetchError):
        h.redirect_request(urllib.request.Request("https://github.com/a"), None, 302, "Found", {}, "http://169.254.169.254/")


def test_secrets_are_redacted_from_messages():
    s = phttp.redact("GET https://u:hunter2@h/x?X-Amz-Signature=abc123 failed; Authorization: Bearer tok123 api_key=k-99 password hunter3")
    s += phttp.redact("authorization=Basic dXNlcjpwdw== and Bearer zzz999")
    for leak in ("dXNlcjpwdw", "zzz999", "hunter2", "abc123", "tok123", "k-99", "hunter3"):
        assert leak not in s, s


def test_provider_registry_is_honest():
    import importlib
    for p in providers.REGISTRY.values():
        assert p.url.startswith("https://") and p.terms and p.cadence
        if p.status == "implemented":
            importlib.import_module(p.module)
        else:
            assert p.module is None
