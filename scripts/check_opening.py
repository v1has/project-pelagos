"""The opening, in headless Chrome: the controls come out clockwise around the globe, nobody has to wait for them, and with less motion they simply stand there.

    python scripts/check_opening.py [--only 390x844] [--shots folder] [--artifacts folder]
"""

from __future__ import annotations

import argparse
import base64
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from chrome import Chrome  # noqa: E402
from run_browser_tests import ROOT, serve  # noqa: E402

SIZES = [(1440, 900, False), (1180, 720, False), (1920, 1080, False), (390, 844, True), (360, 640, True), (844, 390, True)]
# Written into the page before its own code: when does each piece become visible, and where does it lie then?
WATCH = """(() => {
  const PARTS = '#mast, #on, #head > *, #foot > *, #tools > button, #try > button, #arcs button, #dial .d-item, #tabs > button', first = new Map(), log = (window.__seen = { rows: [], frames: [], end: 0 }); let was = 0;
  const look = (now) => {
    requestAnimationFrame(look); const f = window.__page?.fold; if (!f || !document.body.classList.contains('ready')) return; if (was) log.frames.push([f.u, now - was]); was = now;
    for (const n of document.querySelectorAll(PARTS)) { if (first.has(n)) continue; const s = getComputedStyle(n), r = n.getBoundingClientRect(); if (!r.width || s.visibility === 'hidden' || +s.opacity < 0.02 || getComputedStyle(n.parentElement).opacity < 0.02) continue; first.set(n, 1); log.rows.push([n.id || n.textContent.slice(0, 22), +f.u.toFixed(3), Math.round(now), r.left + r.width / 2, r.top + r.height / 2, f.u < 1 ? f._way() : 1]); }
    if (f.u === 1 && !log.end) log.end = now;
  }; requestAnimationFrame(look);
})()"""


def run(size, touch, a, srv) -> list[str]:
    w, h = size
    tag, bad = f"{w}x{h}", []
    url = f"http://127.0.0.1:{srv.server_port}/"

    def shot(c, name):
        if a.shots:
            a.shots.mkdir(parents=True, exist_ok=True)
            (a.shots / f"{tag}-{name}.jpg").write_bytes(base64.b64decode(c.call("Page.captureScreenshot", format="jpeg", quality=80)["data"]))

    def arrive(c, ready="window.__page && document.body.classList.contains('ready')"):
        c.goto("about:blank"); c.goto(url); c.wait(ready, 40, every=0.01)

    with Chrome() as c:
        c.call("Emulation.setDeviceMetricsOverride", width=w, height=h, deviceScaleFactor=2 if touch else 1, mobile=touch)
        c.call("Emulation.setTouchEmulationEnabled", enabled=touch, maxTouchPoints=5)
        watch = c.call("Page.addScriptToEvaluateOnNewDocument", source=WATCH)["identifier"]
        # 1. untouched: everything comes, in the order of the hand
        arrive(c); c.wait("__seen.end > 0", 20); time.sleep(1.3)
        seen, m, start = c.eval("__seen.rows"), c.eval("__page.fold.middle()"), c.eval("__page.fold.from")
        rows = [r for r in seen if r[1] < 1 or r[0]]
        early = [r[0] for r in rows if r[1] == 0]
        if early:
            bad.append(f"there before the hand has moved: {early}")
        turn = c.eval(f"(async () => {{ const {{ turnOf }} = await import('./src/unfold.js'); return __seen.rows.map((r) => [turnOf([r[3], r[4]], {m}, {start}), r[5]]); }})()")
        off = [f"{r[0]} at {t[0]:.2f} came at {t[1]:.2f}" for r, t in zip(rows, turn) if 0.03 < t[0] < 0.97 and not -0.05 < t[1] - t[0] < 0.12]
        if off:
            bad.append("not in the order of the hand: " + "; ".join(off))
        if len(rows) < (12 if touch else 25):
            bad.append(f"only {len(rows)} pieces")
        gaps = [d for u, d in c.eval("__seen.frames") if 0 < u < 1]
        took = sum(gaps) / 1000
        if took > 2.2:
            bad.append(f"the hand needs {took:.1f} s")
        left = c.eval("document.getAnimations().filter((a) => a.effect?.target?.closest?.('#head, #foot, #tools, #try, #arcs, #dial, #tabs, #lead') && a.constructor.name === 'Animation').length")
        if left:
            bad.append(f"{left} motions are still there afterwards")
        c.wait("__page.quiet.world.invited", 5)
        # 2. a hand on the globe from the first moment: it turns, and the controls hurry
        arrive(c); lon = c.eval("(__pelagos.cam.goal = null, __pelagos.cam.lon)"); x, y = c.eval("__page.fold.middle()"); t0 = time.monotonic()
        if touch:
            c.call("Input.dispatchTouchEvent", type="touchStart", touchPoints=[{"x": x, "y": y}])
            for i in range(1, 7):
                c.call("Input.dispatchTouchEvent", type="touchMove", touchPoints=[{"x": x - 14 * i, "y": y}])
            hands = c.eval("[__pelagos.cam.lon, !!__pelagos.cam.fly]"); c.call("Input.dispatchTouchEvent", type="touchEnd", touchPoints=[])
        else:
            c.call("Input.dispatchMouseEvent", type="mousePressed", x=x, y=y, button="left", clickCount=1)
            for i in range(1, 7):
                c.call("Input.dispatchMouseEvent", type="mouseMoved", x=x - 14 * i, y=y, button="left", buttons=1)
            hands = c.eval("[__pelagos.cam.lon, !!__pelagos.cam.fly]"); c.call("Input.dispatchMouseEvent", type="mouseReleased", x=x - 84, y=y, button="left", clickCount=1)
        if hands[1] or abs(hands[0] - lon) < 1:
            bad.append(f"the globe does not follow the hand at once: {lon} -> {hands}")
        c.wait("__page.fold.u === 1", 5); fast = time.monotonic() - t0
        if fast > 1.6:
            bad.append(f"after a press the controls still take {fast:.1f} s")
        # 3. a key: everything stands there, and Tab finds it
        arrive(c); c.call("Input.dispatchKeyEvent", type="keyDown", key="Tab", code="Tab", windowsVirtualKeyCode=9); c.call("Input.dispatchKeyEvent", type="keyUp", key="Tab", code="Tab", windowsVirtualKeyCode=9)
        r = c.eval("[__page.fold.u, document.activeElement.tagName, [...document.querySelectorAll('#head > *, #tabs > button, #tools > button, #on')].filter((n) => n.getClientRects().length && getComputedStyle(n).visibility === 'hidden').length]")
        if r[0] != 1 or r[1] != "BUTTON" or r[2]:
            bad.append(f"after a key: {r}")
        # 4. pictures on the way
        if a.shots:
            for u in (0, 0.2, 0.4, 0.6, 0.8):
                arrive(c)
                c.wait(f"__page.fold.u >= {u} && __page.fold.frames < 0", 8, every=0.005) if u else time.sleep(0.25)
                c.eval("(__page.fold.rate = 0, clearTimeout(__page.fold.late), true)"); time.sleep(0.5); shot(c, f"open-{int(100 * u):02d}")
        # 5. less motion: no way at all
        c.call("Emulation.setEmulatedMedia", features=[{"name": "prefers-reduced-motion", "value": "reduce"}])
        c.call("Page.removeScriptToEvaluateOnNewDocument", identifier=watch)
        arrive(c); r = c.eval("[__page.fold.u, document.getAnimations().filter((a) => a.constructor.name === 'Animation').length, [...document.querySelectorAll('#head > *, #tabs > button, #tools > button')].filter((n) => n.getClientRects().length && getComputedStyle(n).visibility === 'hidden').length]")
        if r[0] != 1 or r[1] or r[2]:
            bad.append(f"with less motion: {r}")
        exc = [e["params"]["exceptionDetails"] for e in c.events if e["method"] == "Runtime.exceptionThrown"]
        bad += [(e.get("exception", {}).get("description") or e.get("text"))[:300] for e in exc]
    s = sorted(gaps)
    print(("FAIL " if bad else "ok   ") + f"{tag}{' touch' if touch else ''}: {len(rows)} pieces in {took:.2f} s, after a press {fast:.2f} s, frames 95 % {s[int(0.95 * len(s))]:.0f} ms, longest {s[-1]:.0f} ms", flush=True)
    for b in bad:
        print("     " + b, flush=True)
    return bad


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--only"); ap.add_argument("--shots", type=Path); ap.add_argument("--artifacts", type=Path, default=ROOT / "artifacts")
    a = ap.parse_args()
    sys.stdout.reconfigure(encoding="utf-8")
    srv = serve(a.artifacts)
    return int(any([run((w, h), t, a, srv) for w, h, t in SIZES if not a.only or a.only == f"{w}x{h}"]))


if __name__ == "__main__":
    raise SystemExit(main())
