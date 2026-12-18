"""The local viewer server: catalog building, path confinement, MIME types."""

import json
import shutil
import threading
import urllib.error
import urllib.request
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path

import numpy as np
import pytest

from pelagos.artifact import ArtifactWriter, FieldSpec, Manifest
from pelagos.geo import RegularGrid
from pelagos.provenance import DataKind, RunMode

import importlib.util

ROOT = Path(__file__).resolve().parents[1]
_spec = importlib.util.spec_from_file_location("serve", ROOT / "scripts" / "serve.py")
serve = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(serve)


@pytest.fixture()
def server(tmp_path):
    art = tmp_path / "artifacts"
    art.mkdir()
    g = RegularGrid(-90.0, 45.0, 5, 0.0, 90.0, 4)
    w = ArtifactWriter(art, "tiny-wind-test")
    z = np.zeros((1, 5, 4), dtype=np.float32)
    w.add_vector_field(FieldSpec("wind10m", "prediction", DataKind.LOCAL_PREDICTION, "m s-1", 0.01,
                                 source="test"), z, z)
    w.finish(Manifest("tiny-wind-test", "t", RunMode.HISTORICAL, {"name": "x"},
                      "2022-01-01T06:00:00Z", ["2022-01-01T12:00:00Z"], g))
    (art / "broken").mkdir()
    (art / "broken" / "manifest.json").write_text("{not json", encoding="utf-8")
    (tmp_path / "secret.txt").write_text("outside", encoding="utf-8")
    srv = ThreadingHTTPServer(("127.0.0.1", 0), partial(serve.Handler, web=ROOT / "web", art=art))
    t = threading.Thread(target=srv.serve_forever, daemon=True)
    t.start()
    yield f"http://127.0.0.1:{srv.server_address[1]}"
    srv.shutdown()


def get(url):
    with urllib.request.urlopen(url, timeout=10) as r:
        return r.status, r.headers, r.read()


def test_catalog_lists_valid_artifacts_only(server):
    status, headers, body = get(server + "/artifacts/index.json")
    cat = json.loads(body)
    assert [a["id"] for a in cat["artifacts"]] == ["tiny-wind-test"]
    assert cat["artifacts"][0]["fields"][0] == {"name": "wind10m", "role": "prediction", "kind": "local_prediction"}


def test_serves_artifact_files_and_modules_with_right_types(server):
    status, headers, _ = get(server + "/artifacts/tiny-wind-test/wind10m.prediction.i16.gz")
    assert status == 200 and headers["Content-Type"] == "application/octet-stream"
    assert "Content-Encoding" not in headers
    status, headers, _ = get(server + "/src/main.js")
    assert headers["Content-Type"] == "text/javascript"
    assert headers["X-Content-Type-Options"] == "nosniff"


@pytest.mark.parametrize("path", ["/artifacts/../secret.txt", "/artifacts/%2e%2e/secret.txt",
                                  "/artifacts/..%2fsecret.txt", "/../secret.txt", "/artifacts/"])
def test_no_escape_from_served_roots_and_no_listings(server, path):
    with pytest.raises(urllib.error.HTTPError) as e:
        get(server + path)
    assert e.value.code == 404


def test_binds_loopback_only():
    src = (ROOT / "scripts" / "serve.py").read_text(encoding="utf-8")
    assert 'ThreadingHTTPServer(("127.0.0.1"' in src
