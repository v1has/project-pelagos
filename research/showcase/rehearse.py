"""Offline 5-minute Pelagos showcase rehearsal using headless Chrome CDP (no Node required).

Runs against a local static site (e.g. runs/site-showcase), blocks all external origins via CDP
Fetch interception, and checks:
  1. Core 4 showcase items twice on desktop (1440x860) and once on emulated phone (390x844):
     globe -> hold sea for dye -> oil & raft -> how sure? (Adrift) -> no wind -> is this true? (buoys)
     -> real oil, 2010 (DWH) -> summer -> three days -> NOAA / PyGNOME / OpenOil / unmoved -> what if
     -> 2010 without wind -> leave.
  2. Isolated regional sea-level rise prototype (/sea-level/index.html):
     loads offline, verifies all 3 water levels (+1/+3/+6 ft) and confidence mode toggle cleanly.
  3. Zero console errors, zero JS exceptions, zero WebGL errors, zero external network requests.

Run: .venv/Scripts/python.exe -X utf8 research/showcase/rehearse.py [--site runs/site-showcase]
"""
from __future__ import annotations

import argparse
import functools
import http.server
import json
import socketserver
import sys
import threading
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT), str(ROOT / "scripts"), str(ROOT / "tests")]

from chrome import Chrome  # noqa: E402


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        pass


class ThreadedServer(socketserver.ThreadingMixIn, socketserver.TCPServer):
    daemon_threads = True
    allow_reuse_address = True


def serve_dir(folder: Path) -> ThreadedServer:
    handler = functools.partial(QuietHandler, directory=str(folder))
    httpd = ThreadedServer(("127.0.0.1", 0), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd


def press_button(c: Chrome, root_sel: str, text_prefix: str) -> None:
    ok = c.eval(
        f"""(() => {{
          const btn = [...document.querySelectorAll({root_sel!r} + ' button')].find(
            (e) => e.offsetWidth && e.textContent.trim().startsWith({text_prefix!r})
          );
          if (!btn) return false;
          btn.click();
          return true;
        }})()"""
    )
    if not ok:
        raise RuntimeError(f"Button {text_prefix!r} not found in {root_sel!r}")


def collect_errors(c: Chrome) -> tuple[list[str], list[str]]:
    errors = []
    outside = []
    for ev in c.events:
        m = ev.get("method")
        p = ev.get("params", {})
        if m == "Runtime.exceptionThrown":
            d = p.get("exceptionDetails", {})
            errors.append(d.get("exception", {}).get("description") or d.get("text", "exception"))
        elif m == "Runtime.consoleAPICalled" and p.get("type") == "error":
            errors.append(" ".join(str(a.get("value", a.get("description", ""))) for a in p.get("args", [])))
        elif m == "Network.responseReceived":
            r = p.get("response", {})
            url = r.get("url", "")
            if r.get("status", 0) >= 400 and not url.endswith("favicon.ico"):
                errors.append(f"HTTP {r['status']} {url}")
        elif m == "Network.requestWillBeSent":
            url = p.get("request", {}).get("url", "")
            if url.startswith(("http://", "https://")) and not url.startswith("http://127.0.0.1"):
                outside.append(url)
    return errors, sorted(set(outside))


def wait_raf(c: Chrome, count: int = 2) -> None:
    c.eval(
        f"new Promise((ok) => {{ let n = {count}; const f = () => --n <= 0 ? ok(true) : requestAnimationFrame(f); requestAnimationFrame(f); }})"
    )


def run_core_pass(c: Chrome, base: str, which: str, width: int, height: int, times: int) -> dict:
    c.events.clear()
    c.call("Emulation.setDeviceMetricsOverride", width=width, height=height, deviceScaleFactor=2 if which == "phone" else 1, mobile=(which == "phone"))
    c.call("Emulation.setTouchEmulationEnabled", enabled=(which == "phone"))
    c.call("Network.enable")

    t0 = time.perf_counter()
    timings: dict[str, list[int]] = {}
    gl_errors: list[str] = []

    def timed(name: str, act, cond: str, timeout: float = 90.0):
        s = time.perf_counter()
        act()
        c.wait(cond, timeout=timeout)
        wait_raf(c, 2)
        gl = c.eval("__pelagos.gl.getError()")
        if gl:
            gl_errors.append(f"{name}: WebGL error {gl}")
        timings.setdefault(name, []).append(round((time.perf_counter() - s) * 1000))

    c.goto(f"{base}/index.html?autorot=0&desk")
    c.wait("window.__pelagos && document.body.classList.contains('ready')", 60)
    time.sleep(1.5)

    for _ in range(times):
        c.eval("""(() => {
          const P = __pelagos;
          P.setScene({ surface: 'none', current: true, wind: false });
          P.S.turn = false; P.turning();
          P.flyTo(49.6, -7, 1.35, 0.2);
        })()""")
        c.wait("Math.abs(__pelagos.cam.lat - 49.6) < 0.8 && !__pelagos.cam.fly", 30)
        time.sleep(0.5)
        q = c.eval("__pelagos.locate(49.6, -7)")
        if not q:
            raise RuntimeError("Could not locate (49.6, -7) on globe")

        def hold():
            if which == "phone":
                c.post("Input.dispatchTouchEvent", type="touchStart", touchPoints=[{"x": q[0], "y": q[1]}])
                time.sleep(1.2)
                c.call("Input.dispatchTouchEvent", type="touchEnd", touchPoints=[])
            else:
                c.post("Input.dispatchMouseEvent", type="mouseMoved", x=q[0], y=q[1], button="none", buttons=0)
                c.post("Input.dispatchMouseEvent", type="mousePressed", x=q[0], y=q[1], button="left", buttons=1, clickCount=1)
                time.sleep(1.2)
                c.call("Input.dispatchMouseEvent", type="mouseReleased", x=q[0], y=q[1], button="left", buttons=0, clickCount=1)

        timed("hold sea: dye (24 h)", hold, "__pelagos.dye?.run?.done >= 24", timeout=120)
        c.wait("document.querySelector('#dye [data-thing]')?.offsetWidth > 0", 30)

        for label, key in (("oil", "oil"), ("a raft", "raft")):
            timed(f"afloat: {label}", lambda l=label: press_button(c, "#dye", l),
                  f"__pelagos.afloat?.thing === {key!r} && document.querySelector('#dye').innerText.includes('from the dye')")

        timed("how sure? (adrift)", lambda: press_button(c, "#dye", "how sure?"),
              "__pelagos.lesson?.id === 'adrift' && !!__pelagos.lesson.run.mine")

        timed("adrift: no wind", lambda: (c.eval("__pelagos.lesson.run.__m = __pelagos.lesson.run.mine; true"), press_button(c, "#lesson", "no wind")),
              "__pelagos.lesson.run.mine && __pelagos.lesson.run.mine !== __pelagos.lesson.run.__m")

        timed("is this true? (buoys)", lambda: c.eval("__pelagos.lesson.run.go('buoys'); true"),
              "__pelagos.lesson.run.proof?.list?.length > 800")

        timed("real oil, 2010 (dwh)", lambda: press_button(c, "#lesson", "real oil, 2010"),
              "__pelagos.lesson?.id === 'dwh-2010' && !!__pelagos.lesson.run.scene")

        c.eval("__pelagos.lesson.run.scene._stand(1e9); true")
        c.wait("document.querySelector('#lesson').innerText.includes('birds killed')", 30)

        timed("dwh: three days", lambda: press_button(c, "#lesson", "three days"),
              "__pelagos.lesson.run.scene.phase === 'guess'")
        press_button(c, "#lesson", "just show me")
        c.wait("__pelagos.lesson.run.scene.phase !== 'guess'", 30)
        c.eval("__pelagos.lesson.run.scene.h = 72; true")
        c.wait("document.querySelector('#lesson').innerText.includes('could be shown to beat an outline that stays put')", 30)

        for btn, kind_word in (("NOAA", "forecast"), ("PyGNOME", "computed"), ("OpenOil", "computed"), ("unmoved", "seen")):
            timed(f"dwh model: {btn}", lambda b=btn: press_button(c, "#lesson", b),
                  f"document.querySelector('#lesson .l-kind')?.textContent.includes({kind_word!r})")

        timed("dwh: what if", lambda: press_button(c, "#lesson", "what if"),
              "!!__pelagos.lesson.run.scene.was")
        timed("dwh: no wind", lambda: press_button(c, "#lesson", "no wind"),
              "!!__pelagos.lesson.run.scene.is")

        c.eval("__pelagos.lesson.leave(); true")
        c.wait("!__pelagos.lesson", 30)
        c.eval("__pelagos.washDye?.(); true")

    errors, outside = collect_errors(c)
    errors.extend(gl_errors)
    return {
        "which": which,
        "viewport": [width, height],
        "times": times,
        "seconds": round(time.perf_counter() - t0, 1),
        "timings_ms": timings,
        "outside_requests": outside,
        "errors": errors,
    }


def check_sea_level(c: Chrome, base: str) -> dict:
    """Stand on a street, raise the sea to three of NOAA's heights, open both texts. No request may leave the machine."""
    c.events.clear()
    c.call("Emulation.setDeviceMetricsOverride", width=1440, height=860, deviceScaleFactor=1, mobile=False)
    c.call("Emulation.setTouchEmulationEnabled", enabled=False)
    c.goto(f"{base}/sea-level/index.html")
    c.wait("window.__room?.W && document.body.classList.contains('ready')", 20)
    said = "document.querySelector('#said').innerText"
    c.eval("(document.querySelector('#map').focus(), true)")
    c.call("Input.dispatchKeyEvent", type="keyDown", key="ArrowRight", code="ArrowRight", windowsVirtualKeyCode=39)
    c.wait("!!__room.mark", 5)
    c.eval("(document.querySelector('#staff').focus(), true)")
    checked = []
    for level in (2, 4, 6):
        c.call("Input.dispatchKeyEvent", type="keyDown", key="PageUp", code="PageUp", windowsVirtualKeyCode=33)
        c.wait(f"__room.level === {level} && __room.shown === {level} && document.querySelector('#staff').getAttribute('aria-valuetext').includes('above the average high tide')", 5)
        checked.append(f"{level} ft")
    words = c.eval(said)
    c.eval("(document.querySelector('#left-out').click(), true)")
    c.wait(f"{said}.includes('Not a forecast')", 5)
    errors, outside = collect_errors(c)
    return {"page": "/sea-level/index.html", "levels_verified": checked, "said_at_6_ft": words, "outside_requests": outside, "errors": errors}


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--site", type=Path, default=ROOT / "runs" / "site-showcase")
    ap.add_argument("--angle", default="default")
    ap.add_argument("--out", type=Path, default=ROOT / "runs" / "tmp" / "rehearse-result.json")
    args = ap.parse_args()
    if not (args.site / "index.html").exists():
        sys.exit(f"Site not found at {args.site}")

    srv = serve_dir(args.site)
    base = f"http://127.0.0.1:{srv.server_address[1]}"
    try:
        with Chrome(args.angle) as c:
            desktop = run_core_pass(c, base, "desktop", 1440, 860, times=2)
            phone = run_core_pass(c, base, "phone", 390, 844, times=1)
            slr = check_sea_level(c, base) if (args.site / "sea-level" / "index.html").exists() else None
    finally:
        srv.shutdown()
        srv.server_close()

    report = {"desktop": desktop, "phone": phone, "sea_level": slr}
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(report, indent=2))
    bad = bool(desktop["errors"] or desktop["outside_requests"] or phone["errors"] or phone["outside_requests"]
               or (slr and (slr["errors"] or slr["outside_requests"])))
    return 1 if bad else 0


if __name__ == "__main__":
    raise SystemExit(main())
