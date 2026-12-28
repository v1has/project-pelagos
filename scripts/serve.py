"""Local development server for the Pelagos viewer (cached mode, no compute).

    python scripts/serve.py [--port 8765] [--artifacts artifacts]

Serves web/ at / and local forecast artifacts at /artifacts/<id>/..., and builds
/artifacts/index.json from the manifests it finds. Binds to 127.0.0.1 only; it is a
static file server with no upload, write or execute endpoints.
"""

from __future__ import annotations

import argparse
import json
import mimetypes
import os
import sys
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")      # numpy is only imported here; a server needs no 300 MB of its workspaces
from pelagos.artifact import ArtifactError, parse_manifest_bytes  # noqa: E402

# Windows can map .js to text/plain through the registry, which breaks ES modules.
TYPES = {".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json",
         ".html": "text/html", ".bin": "application/octet-stream", ".gz": "application/octet-stream",
         ".svg": "image/svg+xml", ".png": "image/png", ".woff": "font/woff", ".woff2": "font/woff2"}


def catalog(art_dir: Path) -> dict:
    items = []
    for mf in sorted(art_dir.glob("*/manifest.json")):
        try:
            m = parse_manifest_bytes(mf.read_bytes())
        except (ArtifactError, OSError) as e:
            print(f"skipping {mf.parent.name}: {e}", file=sys.stderr)
            continue
        items.append({
            "id": m["artifact_id"], "title": m.get("title", ""), "mode": m["mode"],
            "init_time": m.get("init_time"), "n_times": len(m["valid_times"]),
            "first_time": m["valid_times"][0], "last_time": m["valid_times"][-1],
            "web": (mf.parent / "web" / "index.json").is_file(),
            "fields": [{"name": f["name"], "role": f["role"], "kind": f["kind"]} for f in m["fields"]],
        })
    return {"format": "pelagos-catalog", "artifacts": items}


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *a, web: Path, art: Path, **kw):
        self.web, self.art = web, art
        super().__init__(*a, directory=str(web), **kw)

    def guess_type(self, path):
        return TYPES.get(Path(path).suffix.lower()) or mimetypes.guess_type(path)[0] or "application/octet-stream"

    def translate_path(self, path):
        path = path.split("?", 1)[0].split("#", 1)[0]
        if path.startswith("/artifacts/"):
            rel = path[len("/artifacts/"):]
            target = (self.art / rel).resolve()
            if self.art.resolve() not in target.parents and target != self.art.resolve():
                return str(self.art / "__forbidden__")
            return str(target)
        return super().translate_path(path)

    def do_GET(self):
        if self.path.split("?", 1)[0] == "/artifacts/index.json":
            own = self.art / "index.json"                                      # a folder as published (runs/site/artifacts) has its own list
            body = own.read_bytes() if own.is_file() else json.dumps(catalog(self.art)).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(body)
            return
        super().do_GET()

    def end_headers(self):
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def list_directory(self, path):
        self.send_error(404)
        return None


class Server(ThreadingHTTPServer):
    # The default backlog of 5 refuses connections when a page asks for all its modules at
    # once and the machine is busy; the viewer then never starts.
    request_queue_size = 128


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=8765)
    ap.add_argument("--artifacts", default=str(ROOT / "artifacts"))
    a = ap.parse_args()
    art = Path(a.artifacts).resolve()
    srv = Server(("127.0.0.1", a.port), partial(Handler, web=ROOT / "web", art=art))
    print(f"Pelagos viewer: http://127.0.0.1:{a.port}/  (artifacts: {art})", flush=True)
    srv.serve_forever()


if __name__ == "__main__":
    main()
