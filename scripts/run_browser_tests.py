"""Run web/tests in headless Chrome, in real time. Exit code 1 on any failure.

    python scripts/run_browser_tests.py [--angle default|swiftshader|gl|d3d11|d3d11-warp] [--show stream]

Serves the checkout itself on a free port, so no running dev server is needed.
"""

from __future__ import annotations

import argparse
import sys
import threading
import time
from functools import partial
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from chrome import Chrome  # noqa: E402
from serve import ROOT, Handler, Server  # noqa: E402


class Quiet(Handler):
    def log_message(self, *a):
        pass


def serve(art: Path = ROOT / "artifacts", web: Path = ROOT / "web") -> Server:
    srv = Server(("127.0.0.1", 0), partial(Quiet, web=web, art=art))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--angle", default="default")
    ap.add_argument("--show", default=None, help="also print passing tests containing this text ('' = all)")
    a = ap.parse_args()
    sys.stdout.reconfigure(encoding="utf-8")
    srv = serve()
    with Chrome(a.angle) as c:
        c.goto(f"http://127.0.0.1:{srv.server_port}/tests/")
        end = time.monotonic() + 240
        # A module that fails to load never sets a result: report it instead of waiting.
        while not c.eval("!!window.__testResult"):
            broken = [e["params"]["exceptionDetails"] for e in c.events if e["method"] == "Runtime.exceptionThrown"]
            if broken or time.monotonic() > end:
                d = broken[0] if broken else {}
                print("test page failed:", d.get("exception", {}).get("description") or d.get("text") or "no result in 240 s")
                return 1
            time.sleep(0.2)
        r = c.eval("window.__testResult")
        gpu = c.eval("""(() => { const g = document.createElement('canvas').getContext('webgl2');
            const e = g.getExtension('WEBGL_debug_renderer_info'); return g.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : g.RENDERER); })()""")
    for line in r["text"].splitlines():
        if line.startswith("FAIL") or (a.show is not None and a.show in line):
            print(line)
    print(f"{a.angle}: {r['pass']} passed, {r['fail']} failed · {gpu}")
    return 1 if r["fail"] or not r["pass"] else 0


if __name__ == "__main__":
    raise SystemExit(main())
