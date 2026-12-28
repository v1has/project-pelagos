"""Walk through what reaches a shore, as a visitor does, with real mouse and touch events: the wave, the oil, the sea itself.

    python scripts/check_shores.py [--only 390x844] [--story wave|oil|sea] [--shots folder]

At each step nothing may lie on anything else or leave the window, and the words must be the right ones. Exit code 1 on any fault.
"""

from __future__ import annotations

import argparse
import base64
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from check_sea import FAULTS, SAID, SCREENS, Visitor  # noqa: E402
from chrome import Chrome  # noqa: E402
from run_browser_tests import serve  # noqa: E402
from serve import ROOT  # noqa: E402

PARTS = ["#mast", "#to-desk", "#away", "#said", "#shores .arrival", "#from"]


class Walk:
    def __init__(self, c, v, url, tag, shots):
        self.c, self.v, self.url, self.tag, self.shots, self.bad = c, v, url, tag, shots, []

    def look(self, name, words=""):
        time.sleep(0.25)
        self.bad += [f"{name}: {f}" for f in self.c.eval(f"{FAULTS}({PARTS})")]
        said = self.c.eval(SAID)
        if words not in said:
            self.bad.append(f"{name}: {words!r} is not in {said[:160]!r}")
        if self.shots:
            self.shots.mkdir(parents=True, exist_ok=True)
            (self.shots / f"{self.tag}-{name}.jpg").write_bytes(base64.b64decode(self.c.call("Page.captureScreenshot", format="jpeg", quality=80)["data"]))

    def press(self, name):
        self.v.press(*self.v.button(name))
        time.sleep(0.15)

    def at(self, lat, lon):
        self.v.press(*self.c.eval(f"__pelagos.locate({lat}, {lon})"))
        time.sleep(0.3)

    def phase(self, *names, wait=20):
        self.c.wait(f"{list(names)}.includes(__page.quiet.act?.phase)", wait)

    def rest(self, wait=8):
        self.c.wait("!__pelagos.cam.fly", wait)

    def begin(self, story):
        self.c.goto(f"{self.url}?shore={story}")
        self.c.wait(f"window.__page?.quiet.act?.name === '{story}' && !['', 'coming'].includes(__page.quiet.act.phase)", 25)

    def wave(self):
        self.begin("wave"); self.phase("guess"); self.rest(); self.look("guess", "How far")
        self.at(20, -170); self.press("let the water go"); self.phase("running"); time.sleep(3); self.look("running")
        jump = "(() => {{ const a = __page.quiet.act; while (a.wave.t < {0} * 3600) a.wave.run(20); a.t = {0}; return true; }})()"
        self.c.eval(jump.format(9.9)); self.phase("judged", "asked", wait=10); self.look("judged", "km"); self.press("go on")
        self.c.eval(jump.format(23.9)); self.phase("after", wait=12); self.rest(); self.look("after", "everywhere alike")
        self.v.press(*self.c.eval("(() => { const b = __page.quiet.act.buoys.find(b => { const p = __pelagos.locate(...b.at); return p && document.elementFromPoint(...p)?.id === 'globe'; }); return __pelagos.locate(...b.at); })()"))
        self.look("buoy", "extra water"); self.press("the whole wave"); self.press("shake the floor somewhere else"); time.sleep(1); self.rest(); self.look("elsewhere")

    def oil(self):
        self.begin("oil"); self.phase("summer"); self.look("begun", "20 April 2010")
        self.c.eval("(() => { const a = __page.quiet.act; a.wait = 9; a.day = 45; return true; })()"); time.sleep(0.6); self.look("summer", "Found so far")
        self.press("to the end"); self.phase("counted"); self.rest(); self.look("counted", "dead birds"); self.press("turtles"); self.look("turtles", "turtles were found")
        self.press("72 hours from anywhere"); self.phase("anywhere"); self.rest(); self.look("anywhere", "From where?")
        self.at(19.41, -92.33); self.phase("running", wait=30); time.sleep(1); self.look("running", "hours"); self.phase("landed", wait=30); self.rest(); time.sleep(1); self.rest(); self.look("landed", "nine real spills")
        self.v.press(*self.c.eval("(() => { const b = document.querySelector('#said .acts button').getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; })()"))
        self.phase("month", wait=40); time.sleep(0.3); self.rest(); self.look("month", "one January"); self.press("somewhere else"); self.phase("anywhere")

    def sea(self):
        self.begin("sea"); self.phase("years"); time.sleep(3.5); self.look("years", "gauge"); self.press("to the end"); self.phase("all"); self.rest(12); self.look("all", "gauges the sea has risen")
        self.v.press(*self.c.eval("(() => { const b = __page.quiet.act.d.find(b => { const p = __pelagos.locate(...b.at); return p && document.elementFromPoint(...p)?.id === 'globe'; }); return __pelagos.locate(...b.at); })()"))
        self.look("one", "mm a year"); self.press("stand in a street"); self.phase("towns"); self.rest(); time.sleep(0.4); self.rest(); self.look("towns", "Five towns")
        self.press("Miami"); self.c.wait("location.search === '?at=miami' && window.__room?.W && document.body.classList.contains('ready')", 15)


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--angle", default="default"); ap.add_argument("--artifacts", type=Path, default=ROOT / "artifacts"); ap.add_argument("--only", default=""); ap.add_argument("--story", default=""); ap.add_argument("--shots", type=Path, default=None)
    a = ap.parse_args(); sys.stdout.reconfigure(encoding="utf-8"); srv, wrong = serve(a.artifacts), 0
    for w, h, touch in SCREENS:
        if not f"{w}x{h}".startswith(a.only):
            continue
        with Chrome(a.angle) as c:
            c.call("Emulation.setDeviceMetricsOverride", width=w, height=h, deviceScaleFactor=2 if touch else 1, mobile=touch); c.call("Emulation.setTouchEmulationEnabled", enabled=touch, maxTouchPoints=5)
            for story in ("wave", "oil", "sea"):
                if a.story not in ("", story):
                    continue
                c.events.clear(); t = time.monotonic(); walk = Walk(c, Visitor(c, touch), f"http://127.0.0.1:{srv.server_port}/", f"{w}x{h}-{story}", a.shots)
                try:
                    getattr(walk, story)()
                except (TimeoutError, RuntimeError) as e:
                    walk.bad.append(f"stopped: {e}; it says {c.eval(SAID)[:120]!r}")
                bad = walk.bad + [e["params"]["exceptionDetails"].get("exception", {}).get("description") or "exception" for e in c.events if e["method"] == "Runtime.exceptionThrown"]; wrong += len(bad)
                print(f"{'ok  ' if not bad else 'FAIL'} {w}x{h}{' touch' if touch else ''} {story}, {time.monotonic() - t:.0f} s", *(f"     {b}" for b in bad), sep="\n", flush=True)
    return 1 if wrong else 0


if __name__ == "__main__":
    sys.exit(main())
