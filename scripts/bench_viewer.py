"""Benchmark the viewer in headless Chrome: time to first view, bytes, memory, frame times.

    python scripts/bench_viewer.py --label after [--web web] [--out runs/bench.json]

The server throttles itself (shared token bucket + latency), because DevTools network
throttling does not reach workers. Texture memory is counted exactly by wrapping the
WebGL calls; process memory is private bytes from the OS (needs psutil). Phone rows are
emulation on this machine's GPU (viewport, touch, main-thread CPU slowdown), not a phone.
"""

from __future__ import annotations

import argparse
import json
import sys
import threading
import time
from functools import partial
from pathlib import Path

import psutil

sys.path.insert(0, str(Path(__file__).resolve().parent))
from chrome import Chrome  # noqa: E402
from serve import ROOT, Handler, Server  # noqa: E402

PROFILES = {
    "desktop, local": dict(mbps=None, ms=0, view=(1440, 900, 1, False), cpu=1),
    "desktop, 50 Mbit/s": dict(mbps=50, ms=20, view=(1440, 900, 1, False), cpu=1),
    "phone emulation, 20 Mbit/s": dict(mbps=20, ms=60, view=(390, 844, 3, True), cpu=4),
}

VIEWS = ("wind", "error", "push", "currents", "eddies", "parting", "hills", "over", "floor", "level")      # scene.js

INSTRUMENT = r"""
(() => {
  const B = window.__bench = { first: null, native: null, frames: [], tex: 0, texPeak: 0, t0: performance.now() };
  const P = WebGL2RenderingContext.prototype, size = new WeakMap(), bound = {};
  const bpp = (f) => ({ [P.RGBA32F]: 16, [P.RGBA8]: 4, [P.RG16I]: 4, [P.R8]: 1, [P.RGBA]: 4 }[f] || 4);
  const set = (gl, target, bytes) => { const t = gl.getParameter(target === gl.TEXTURE_2D_ARRAY ? gl.TEXTURE_BINDING_2D_ARRAY : gl.TEXTURE_BINDING_2D);
    if (!t) return; B.tex += bytes - (size.get(t) || 0); size.set(t, bytes); B.texPeak = Math.max(B.texPeak, B.tex); };
  const i2 = P.texImage2D; P.texImage2D = function (...a) { const r = i2.apply(this, a);
    const src = a.length === 6 ? a[5] : null; set(this, a[0], (src ? src.width * src.height : a[3] * a[4]) * bpp(a[2])); return r; };
  const s2 = P.texStorage2D; P.texStorage2D = function (t, l, f, w, h) { const r = s2.call(this, t, l, f, w, h); set(this, t, w * h * bpp(f)); return r; };
  const i3 = P.texImage3D; P.texImage3D = function (...a) { const r = i3.apply(this, a); set(this, a[0], a[3] * a[4] * a[5] * bpp(a[2])); return r; };
  const d = P.deleteTexture; P.deleteTexture = function (t) { if (t && size.has(t)) { B.tex -= size.get(t); size.delete(t); } return d.call(this, t); };
  let last = 0;
  const loop = (now) => {
    const p = window.__pelagos;
    if (p && document.getElementById("status").hidden) {
      const o = p.src.ocean, streamed = "shown" in o;
      if (B.first === null && (!streamed || o.shown)) B.first = performance.now();
      if (B.native === null && (!streamed || (o.shown && o.shown.factor <= (o.displayFactor || 1)))) B.native = performance.now();
    }
    if (last && B.record) B.frames.push(now - last);
    last = now; requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
})();
"""


class Throttled(Handler):
    lock = threading.Lock()
    rate = None      # bytes/s shared by all connections
    latency = 0.0
    free_at = 0.0
    sent = 0

    def log_message(self, *a):
        pass

    def do_GET(self):
        time.sleep(type(self).latency)
        super().do_GET()

    def copyfile(self, source, out):
        cls = type(self)
        try:
            while chunk := source.read(16384):
                if cls.rate:
                    with cls.lock:
                        now = time.perf_counter()
                        cls.free_at = max(cls.free_at, now) + len(chunk) / cls.rate
                        wait = cls.free_at - now
                    time.sleep(max(0.0, wait))
                out.write(chunk)
                with cls.lock:
                    cls.sent += len(chunk)
        except OSError:
            pass   # the page aborted the request


def quantile(x, q):
    x = sorted(x)
    return x[min(len(x) - 1, int(q * len(x)))] if x else None


def run(profile: dict, web: Path, art: Path, every: bool = True) -> dict:
    H = type("H", (Throttled,), dict(rate=profile["mbps"] and profile["mbps"] * 1e6 / 8, latency=profile["ms"] / 1000,
                                     lock=threading.Lock()))
    srv = Server(("127.0.0.1", 0), partial(H, web=web, art=art))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    w, h, dpr, mobile = profile["view"]
    with Chrome(window=(w, h)) as c:
        c.call("Page.addScriptToEvaluateOnNewDocument", source=INSTRUMENT)
        c.call("Emulation.setDeviceMetricsOverride", width=w, height=h, deviceScaleFactor=dpr, mobile=mobile)
        if mobile:
            c.call("Emulation.setTouchEmulationEnabled", enabled=True)
        if profile["cpu"] > 1:
            c.call("Emulation.setCPUThrottlingRate", rate=profile["cpu"])
        procs = {t: [psutil.Process(i) for i in ids] for t, ids in c.pids().items() if t in ("renderer", "gpu-process")}
        peak = {t: 0 for t in procs}
        stop = threading.Event()

        def private(t):
            s = 0
            for p in procs[t]:
                try:
                    mi = p.memory_info()
                    s += getattr(mi, "private", None) or p.memory_full_info().uss
                except psutil.Error:
                    pass
            return s

        def watch():
            while not stop.wait(0.1):
                for t in procs:
                    peak[t] = max(peak[t], private(t))
        base = {t: private(t) for t in procs}
        th = threading.Thread(target=watch, daemon=True)
        c.goto(f"http://127.0.0.1:{srv.server_port}/?autorot=0&desk")
        c.wait("!!(window.__bench && window.__pelagos)", 180)
        # A navigation may have moved the page to a new renderer process.
        procs.update({t: [psutil.Process(i) for i in ids] for t, ids in c.pids().items() if t in procs})
        th.start()
        c.eval("__pelagos.S.playing = false")
        c.wait("window.__bench.first !== null", 180, 0.02)
        bytes_first = H.sent
        c.wait("window.__bench.native !== null", 180, 0.02)
        bytes_native = H.sent
        r = {"first_view_s": c.eval("__bench.first") / 1000, "full_detail_s": c.eval("__bench.native") / 1000,
             "bytes_by_first_view": bytes_first, "bytes_by_full_detail": bytes_native}

        def play(speed, seconds):
            c.eval(f"__pelagos.S.speed={speed}; __pelagos.S.playing=true; __bench.frames=[]; __bench.record=true")
            time.sleep(seconds)
            return c.eval("__bench.record=false, __bench.frames")
        if c.eval("!!__pelagos.setView"):      # every page is measured on the same picture
            c.eval("__pelagos.setView('currents', { fly: false })")
        f6 = play(6, 8)
        f24 = play(24, 12)     # more than one full pass over the 10 days
        tex_opening, stops = c.eval("__bench.texPeak"), {}
        if c.eval("!!__pelagos.line"):         # every depth of the sounding line, once its layers are here
            c.eval("__pelagos.S.speed = 6")
            for i, name in enumerate(("wind", "touch", "currents", "parting", "hills", "seafloor", "level")):
                c.eval(f"__pelagos.line.go({i})")
                c.wait(f"__pelagos.line.s === {i} && !document.getElementById('c-live').textContent.includes('fetching')", 180)
                time.sleep(1)                  # shaders of the first use, uploads
                f = play(6, 3) if name not in ("hills", "seafloor", "level") else (c.eval("__bench.frames=[]; __bench.record=true"), time.sleep(3), c.eval("__bench.record=false, __bench.frames"))[2]
                stops[name] = {"p50": quantile(f, .5), "p95": quantile(f, .95)}
        elif every and c.eval("!!__pelagos.setView"):       # every named view, once it is fully drawn
            for name in VIEWS:
                c.eval(f"__pelagos.setView('{name}')")
                c.wait("(() => { const p=__pelagos, l=p.look, s=p.S.scene; return !p.cam.fly && (s.surface==='none' || l.live>.99 || Math.max(...Object.values(l.weights))>.99); })()", 180)
                f = play(6, 3)
                stops[name] = {"p50": quantile(f, .5), "p95": quantile(f, .95)}
        c.eval("__pelagos.S.playing=false")
        time.sleep(1)
        stop.set()
        th.join()
        r.update({
            "frame_ms_6h": {"p50": quantile(f6, .5), "p95": quantile(f6, .95), "n": len(f6)},
            "frame_ms_24h": {"p50": quantile(f24, .5), "p95": quantile(f24, .95), "n": len(f24)},
            "texture_peak": tex_opening, "texture_peak_all_stops": c.eval("__bench.texPeak"), "frame_ms_stops": stops, "bytes_total": H.sent,
            "renderer_private_peak": peak["renderer"], "gpu_process_private_peak": peak["gpu-process"],
            "baseline_private": base,
            "final_level": c.eval("__pelagos.src.ocean.shown && __pelagos.src.ocean.shown.factor"),
            "gpu": c.eval("(() => { const g=__pelagos.gl, e=g.getExtension('WEBGL_debug_renderer_info'); return g.getParameter(e.UNMASKED_RENDERER_WEBGL) })()"),
            "gl_error": c.eval("__pelagos.gl.getError()"),
        })
    srv.shutdown()
    return r


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--label", required=True)
    ap.add_argument("--web", type=Path, default=ROOT / "web")
    ap.add_argument("--artifacts", type=Path, default=ROOT / "artifacts")
    ap.add_argument("--runs", type=int, default=3)
    ap.add_argument("--out", type=Path, default=ROOT / "runs" / "bench.json")
    a = ap.parse_args()
    out = json.loads(a.out.read_text()) if a.out.exists() else {}
    for name, p in PROFILES.items():
        rows = [run(p, a.web.resolve(), a.artifacts.resolve(), every=i == 0) for i in range(a.runs)]
        rows.sort(key=lambda r: r["first_view_s"])
        out.setdefault(a.label, {})[name] = {"median": rows[len(rows) // 2], "all": rows}
        m = rows[len(rows) // 2]
        print(f"{a.label} | {name} | first {m['first_view_s']:.2f} s, full {m['full_detail_s']:.2f} s | "
              f"net {m['bytes_by_first_view'] / 1e6:.1f}/{m['bytes_by_full_detail'] / 1e6:.1f}/{m['bytes_total'] / 1e6:.1f} MB | "
              f"tex {m['texture_peak'] / 1e6:.0f} MB | renderer {m['renderer_private_peak'] / 1e6:.0f} MB gpu {m['gpu_process_private_peak'] / 1e6:.0f} MB | "
              f"ms/frame 6h {m['frame_ms_6h']['p50']:.1f}/{m['frame_ms_6h']['p95']:.1f} 24h {m['frame_ms_24h']['p50']:.1f}/{m['frame_ms_24h']['p95']:.1f} | L{m['final_level']} err {m['gl_error']}", flush=True)
        m = next((r for r in rows if r["frame_ms_stops"]), m)
        if m["frame_ms_stops"]:
            print("    ms/frame p50/p95 at " + " · ".join(f"{k} {v['p50']:.1f}/{v['p95']:.1f}" for k, v in m["frame_ms_stops"].items()) + f" | tex with every layer {m['texture_peak_all_stops'] / 1e6:.0f} MB", flush=True)
    a.out.parent.mkdir(exist_ok=True)
    a.out.write_text(json.dumps(out, indent=1))


if __name__ == "__main__":
    main()
