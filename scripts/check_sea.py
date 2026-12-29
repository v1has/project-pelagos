"""Walk through the quiet page and the sea-level room as a visitor does, with real mouse and touch events, on six screens.

    python scripts/check_sea.py [--artifacts runs/site/artifacts] [--only 390x844] [--shots folder]

Presses the invited place, waits for the wheel, looks beneath it, holds the Earth still, goes to the instruments and back, then to Norfolk,
stands on a street and pulls the sea up to NOAA's 3 feet. At each step nothing may lie on anything else or leave the window. Exit code 1 on any fault.
"""

from __future__ import annotations

import argparse
import base64
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from chrome import Chrome  # noqa: E402
from run_browser_tests import serve  # noqa: E402
from serve import ROOT  # noqa: E402

SCREENS = [(1440, 900, False), (1180, 720, False), (1920, 1080, False), (390, 844, True), (360, 640, True), (844, 390, True)]
SAID = "(document.querySelector('#said')?.innerText || '')"
# What can be read or pressed must lie inside the window and not on each other.
FAULTS = """(ids => { const out = [], r = ids.flatMap(q => [...document.querySelectorAll(q)]).filter(e => { const s = getComputedStyle(e); return e.getClientRects().length && s.visibility !== 'hidden' && s.display !== 'none' && (e.innerText || '').trim(); })
  .map(e => [e.id || e.className || e.innerText.slice(0, 20), e.getBoundingClientRect()]);
  for (const [n, b] of r) if (b.left < -1 || b.top < -1 || b.right > innerWidth + 1 || b.bottom > innerHeight + 1) out.push(`${n} leaves the window`);
  for (let i = 0; i < r.length; i++) for (let j = i + 1; j < r.length; j++) { const [n, a] = r[i], [m, b] = r[j], w = Math.min(a.right, b.right) - Math.max(a.left, b.left), h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top); if (w > 3 && h > 3) out.push(`${n} lies on ${m} (${Math.round(w)} x ${Math.round(h)})`); } return out; })"""


class Visitor:
    def __init__(self, c: Chrome, touch: bool):
        self.c, self.touch = c, touch

    def down(self, x, y):
        if self.touch:
            self.c.call("Input.dispatchTouchEvent", type="touchStart", touchPoints=[{"x": x, "y": y}])
        else:
            self.c.call("Input.dispatchMouseEvent", type="mouseMoved", x=x, y=y)
            self.c.call("Input.dispatchMouseEvent", type="mousePressed", x=x, y=y, button="left", buttons=1, clickCount=1)

    def move(self, x, y):
        if self.touch:
            self.c.call("Input.dispatchTouchEvent", type="touchMove", touchPoints=[{"x": x, "y": y}])
        else:
            self.c.call("Input.dispatchMouseEvent", type="mouseMoved", x=x, y=y, button="left", buttons=1)

    def up(self, x, y):
        if self.touch:
            self.c.call("Input.dispatchTouchEvent", type="touchEnd", touchPoints=[])
        else:
            self.c.call("Input.dispatchMouseEvent", type="mouseReleased", x=x, y=y, button="left", clickCount=1)

    def press(self, x, y):
        self.down(x, y)
        time.sleep(0.05)
        self.up(x, y)

    def button(self, name) -> tuple[float, float]:
        at = self.c.eval(f"(() => {{ const b = [...document.querySelectorAll('button')].find(b => b.getClientRects().length && getComputedStyle(b).visibility !== 'hidden' && b.textContent.trim() === {name!r}); if (!b) return null; const r = b.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }})()")
        if not at:
            raise TimeoutError(f"there is no button {name!r}")
        return at


def run(c: Chrome, url: str, w: int, h: int, touch: bool, shots: Path | None) -> list[str]:
    bad: list[str] = []
    c.call("Emulation.setDeviceMetricsOverride", width=w, height=h, deviceScaleFactor=2 if touch else 1, mobile=touch)
    c.call("Emulation.setTouchEmulationEnabled", enabled=touch, maxTouchPoints=5)
    v = Visitor(c, touch)
    sea = ["#mast", "#to-desk", "#away", "#said", "#shelf", "#from", "#line", "#on", "#marks .town:not(.off)"]
    room = ["#mast", "#ways button", "#towns button", "#left-out", "#said", "#from", "#on"]

    def look(tag, ids):
        bad.extend(f"{tag}: {f}" for f in c.eval(f"{FAULTS}({ids})"))
        if shots:
            shots.mkdir(parents=True, exist_ok=True)
            (shots / f"{w}x{h}-{tag}.jpg").write_bytes(base64.b64decode(c.call("Page.captureScreenshot", format="jpeg", quality=80)["data"]))

    def check(ok, what):
        if not ok:
            bad.append(what)

    c.goto(url)
    c.wait("window.__page && __pelagos.src.ocean?.shown && document.body.classList.contains('ready')")
    time.sleep(0.6)
    look("arrival", sea)
    words = c.eval("[...document.querySelectorAll('button')].filter(b => b.getClientRects().length && getComputedStyle(b).visibility !== 'hidden' && b.id !== 'mast' && !b.classList.contains('town')).map(b => b.textContent)")
    check(sorted(words) == ["all instruments", "begin the story"], f"on arrival there is more to press than the sea: {words}")
    check("the sea." in c.eval(SAID) and len(c.eval(SAID)) < 75, "the first words are not short")

    first = c.eval("__pelagos.locate(31, -77.5)")
    v.press(*first)
    c.wait("!!__pelagos.dye?.run", 8)
    c.eval("(__pelagos.S.speed = 40, true)")          # the five days, faster
    c.wait("__page.quiet.tale?.told && !__pelagos.cam.fly", 20)
    time.sleep(0.9)
    check(c.eval("__page.quiet.tale.k") == "ring" and "goes round" in c.eval(SAID), "the first press did not find the wheel")
    check(c.eval("__page.quiet.kept.map(k => k.k).join()") == "ring", "it was not kept")
    look("wheel", sea)

    v.press(*v.button("look beneath it"))
    c.wait("__page.quiet.beneath?.on && !!document.querySelector('.hold')?.isConnected && !__pelagos.tilt?.moving", 25)
    time.sleep(2.2)
    look("beneath", sea)
    hold = v.button("hold the Earth still")
    v.down(*hold)
    time.sleep(1.5)
    still, fell = c.eval("__page.quiet.beneath.spin"), c.eval("__page.quiet.beneath.fallen()")
    check(still < 0.02, f"the Earth still turns: {still}")
    check(fell > 0.02, f"the water did not run down: {fell} m")
    check("stands still" in c.eval(SAID), "nobody says that the Earth stands still")
    v.up(*hold)
    time.sleep(1.2)
    check(c.eval("__page.quiet.beneath.spin") > 0.95, "the Earth does not turn again")

    v.press(*v.button("the whole Earth"))
    c.wait("!__page.quiet.tale && !__pelagos.cam.fly", 10)
    time.sleep(1.2)
    look("again", sea)
    v.press(*v.button("all instruments"))
    c.wait("!document.body.classList.contains('open-sea')", 5)
    check(c.eval("!__pelagos.S.story"), "the story still rules the instruments")
    if not c.eval("document.querySelector('#to-sea').getClientRects().length"):       # on a phone the first hint stands where the way back is
        v.press(*c.eval("(() => { const r = document.querySelector('#hint button:last-child').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()"))
        time.sleep(0.6)
    v.press(*v.button("back to the sea"))
    c.wait("document.body.classList.contains('open-sea') && !__pelagos.cam.fly", 10)
    time.sleep(1)
    check(c.eval("__page.quiet.kept.length") == 1, "what was found is gone")

    c.goto(f"{url}sea-level/")
    c.wait("location.pathname.endsWith('/sea-level/') && window.__room?.W && document.body.classList.contains('ready')", 15)
    time.sleep(0.7)
    look("norfolk", room)
    # The street nearest to the middle of the free part of the window that floods between 1 and 3 feet.
    street = c.eval("""(() => { const r = __room; let best = null, d = 1e9; for (let y = 300; y < 900; y++) for (let x = 200; x < 900; x++) { const v = r.px[4 * (1024 * y + x)]; if (v < 3 || v > 6) continue;
        const [a, b] = r.toScreen([x + 0.5, y + 0.5]), e = Math.hypot(a - 0.45 * innerWidth, b - 0.35 * innerHeight), top = document.elementFromPoint(a, b); if (e < d && top?.id === 'map') { d = e; best = [a, b]; } } return best; })()""")
    v.press(*street)
    time.sleep(0.2)
    check("You stand here" in c.eval(SAID), "one does not stand on the street that was pressed")
    x, foot, per = c.eval("[__room.x - 14, __room.foot, __room.per]")
    v.down(x, foot)
    for i in range(1, 21):
        v.move(x, foot - per * 0.92 * i / 20)
        time.sleep(0.015)
    v.up(x, foot - per * 0.92)
    time.sleep(0.8)
    check(c.eval("__room.level") == 3, f"the hand did not come to rest on NOAA's 3 feet: {c.eval('__room.level')}")
    check(c.eval("__room.place.from <= 3") and "The water came" in c.eval(SAID), "the water did not reach the street")
    look("water", room)
    v.press(*v.button("how often does it come?"))
    time.sleep(0.2)
    v.press(*v.button("2050"))
    time.sleep(0.4)
    check("85 to 185" in c.eval(SAID), "the days of 2050 are missing")
    look("days", room)
    v.press(*v.button("what is left out?"))
    time.sleep(0.4)
    check("Walls, pumps" in c.eval(SAID), "what the map leaves out is not said")
    look("left-out", room)
    v.press(*v.button("back to the globe"))
    c.wait("!!window.__page && document.body.classList.contains('open-sea')", 20)
    return bad


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--angle", default="default")
    ap.add_argument("--artifacts", type=Path, default=ROOT / "artifacts")
    ap.add_argument("--only", default="", help="only screens whose name starts with this, such as 390x844")
    ap.add_argument("--shots", type=Path, default=None)
    a = ap.parse_args()
    sys.stdout.reconfigure(encoding="utf-8")
    srv, wrong = serve(a.artifacts), 0
    with Chrome(a.angle) as c:
        for w, h, touch in SCREENS:
            if not f"{w}x{h}".startswith(a.only):
                continue
            c.events.clear()
            t = time.monotonic()
            try:
                bad = run(c, f"http://127.0.0.1:{srv.server_port}/", w, h, touch, a.shots)
            except (TimeoutError, RuntimeError) as e:
                bad = [f"stopped: {e}"]
            bad += [e["params"]["exceptionDetails"].get("exception", {}).get("description") or "exception" for e in c.events if e["method"] == "Runtime.exceptionThrown"]
            wrong += len(bad)
            print(f"{'ok  ' if not bad else 'FAIL'} {w}x{h}{' touch' if touch else ''}, {time.monotonic() - t:.0f} s", *(f"     {b}" for b in bad), sep="\n", flush=True)
    return 1 if wrong else 0


if __name__ == "__main__":
    sys.exit(main())
