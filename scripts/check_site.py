"""The built public site, visited as from outside: under a path of its own, on a server that only hands out files, with every other address cut off.

    python scripts/publish.py site --out runs/site --bundles runs/publish
    python scripts/check_site.py runs/site [--only travel]

Names of files are compared letter by letter, as on GitHub Pages and unlike on Windows.
"""

from __future__ import annotations

import argparse
import sys
import threading
import time
from collections import Counter
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from chrome import Chrome  # noqa: E402

PATH = "/project-pelagos/"
ACT, SEA = "__page.quiet.act", "__pelagos.src.ocean?.shown"
TOOL = "[...document.querySelectorAll('#tools button')].find((b) => b.textContent === '{}').click()"
# address, what must become true, what is done then, what must follow
VISITS = {
    "open": [("", "__page.quiet.world.invited", "", ""), ("?desk", SEA, "__page.startSection({})", "!!__page.section"), ("?desk", SEA, TOOL.format("Sounding line"), "!!__pelagos.sound"),
             ("?desk", SEA, TOOL.format("Release lab"), "!!__pelagos.lab?.active"), ("?desk", SEA, "__pelagos.openCut([20, -70], [20, -40])", "!!__pelagos.cut?.active"), ("?desk", SEA, "__pelagos.openLab('afloat', { at: [49.6, -7], t0: __pelagos.src.ocean.times[0], thing: 'oil' })", "!!__pelagos.lab?.run?.m")]
            + [("?desk", SEA, f"__page.view('{v}')", "!document.getElementById('trouble').textContent") for v in ("wind", "error", "eddies", "hills", "seafloor", "level")],
    "story": [(f"?shore={s}", f"!!{ACT}", "", "") for s in ("wave", "plastic", "sea", "roof", "level", "last")] + [(f"?shore=land&city={c}", f"!!{ACT}?.city", "", "") for c in ("amsterdam", "jakarta", "shanghai", "venice", "mumbai", "newyork")]
             + [("sea-level/", "document.readyState === 'complete'", "", "")],
    "oil": [("?shore=oil", f"{ACT}?.phase === 'summer'", f"{ACT}.count()", f"{ACT}.phase === 'counted'"),
            ("?shore=oil", f"{ACT}?.deep?.solo || ({ACT}?.phase === 'summer' && void {ACT}.count(), {ACT}?.phase === 'counted' && void {ACT}.below(), false)", f"{ACT}.deep.skip()", f"{ACT}.phase === 'less'")],
    "travel": [(f"?shore=travel&at={k}", f"{ACT}?.phase === 'ask'", "", "") for k in range(1, 9)],
}


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("site", type=Path); ap.add_argument("--only", choices=VISITS)
    a = ap.parse_args()
    sys.stdout.reconfigure(encoding="utf-8")
    names, bad = {p.relative_to(a.site).as_posix() for p in a.site.rglob("*")} | {""}, Counter()

    class Files(SimpleHTTPRequestHandler):
        extensions_map = {**SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".woff": "font/woff", ".woff2": "font/woff2"}

        def __init__(self, *args, **kw):
            super().__init__(*args, directory=str(a.site), **kw)

        def log_message(self, *args):
            pass

        def do_GET(self):
            p = self.path.split("?")[0]
            if not p.startswith(PATH) or p[len(PATH):].strip("/") not in names:
                bad[f"no such file: {p}"] += 1
                self.send_error(404)
                return
            self.path = "/" + self.path[len(PATH):]
            super().do_GET()

    class Server(ThreadingHTTPServer):
        request_queue_size, daemon_threads = 128, True

        def handle_error(self, *args):      # a browser that leaves a page hangs up
            pass

    srv = Server(("127.0.0.1", 0), Files)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{srv.server_port}{PATH}"
    for part in [a.only] if a.only else VISITS:
        t0 = time.monotonic()
        with Chrome(args=["--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1"]) as c:
            c.call("Emulation.setDeviceMetricsOverride", width=1280, height=800, deviceScaleFactor=1, mobile=False)
            for q, want, do, then in VISITS[part]:
                try:
                    c.goto("about:blank"); c.goto(base + q)
                    c.wait(want if q == "sea-level/" else f"window.__page && document.body.classList.contains('ready') && ({want})", 25)
                    if do:
                        c.eval(f"void ({do})"); c.wait(then, 15)
                    time.sleep(1.2); c.eval("1")
                except (RuntimeError, TimeoutError) as e:
                    bad[f"{q or '/'} {do}: {str(e)[:160]}"] += 1
            for e in c.events:
                p = e["params"]
                if e["method"] == "Network.requestWillBeSent" and not p["request"]["url"].startswith((base, "data:", "blob:", "about:")):
                    bad[f"asked elsewhere: {p['request']['url'][:140]}"] += 1
                elif e["method"] == "Runtime.exceptionThrown":
                    d = p["exceptionDetails"]; bad[(d.get("exception", {}).get("description") or d.get("text"))[:200]] += 1
        print(f"{part}: {len(VISITS[part])} visits, {time.monotonic() - t0:.0f} s", flush=True)
    for b, n in bad.items():
        print(f"FAIL {b} ({n})")
    print("the public site stands alone" if not bad else f"{len(bad)} problems")
    return int(bool(bad))


if __name__ == "__main__":
    raise SystemExit(main())
