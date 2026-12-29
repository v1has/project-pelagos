"""The page on a desktop, used with real mouse and keyboard events. Exit code 1 on any failure.

    python scripts/check_desktop.py [--angle swiftshader] [--shots DIR] [--artifacts DIR] [--only 1440x860]

Needs published artifacts (`artifacts/`), like check_phone.py.
"""

from __future__ import annotations

import argparse
import base64
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT), str(ROOT / "tests"), str(ROOT / "scripts")]

from chrome import Chrome  # noqa: E402
from run_browser_tests import serve  # noqa: E402

SCREENS = [(1440, 860, "no-preference"), (1180, 720, "reduce"), (1920, 1080, "reduce")]

HELPERS = """(() => {
  const P = window.__pelagos, $ = (id) => document.getElementById(id), W = innerWidth, H = innerHeight;
  P.S.turn = false; P.turning();
  const seen = (n) => { if (!n.getClientRects().length) return false; for (let e = n; e; e = e.parentElement) { const s = getComputedStyle(e); if (s.visibility === 'hidden' || +s.opacity < 0.05) return false; } return true; };
  const box = (n) => n.getBoundingClientRect();
  window.T = {
    to: (ll) => P.locate(...ll), limb: () => { const l = P.cam.limb(); return l && [l.x, l.y, l.r]; },
    centre: (q) => { const r = box(document.querySelector(q)); return [r.left + r.width / 2, r.top + r.height / 2]; },
    button: (root, words) => { const n = [...document.querySelectorAll(root + ' button')].find((b) => seen(b) && b.textContent.includes(words)); if (!n) return null; n.scrollIntoView({ block: 'nearest' }); const r = box(n); return [r.left + r.width / 2, r.top + r.height / 2]; },
    // Sticking out of the window, cut words, and parts of the page that lie on each other.
    faults: () => {
      const out = [], name = (n) => n.id || n.className || n.textContent.slice(0, 20) || n.tagName;
      for (const n of document.querySelectorAll('#head *, #tools *, #try *, #foot *, #panel *, #voyage *, #paper header *, #paper footer *, #arcs button')) {
        if (!seen(n) || n.matches('option')) continue;
        const r = box(n); if (!r.width || !r.height) continue;
        if (r.left < -1 || r.right > W + 1) out.push(`${name(n)} spans ${r.left.toFixed(0)}..${r.right.toFixed(0)} of ${W}`);
        if (n.matches('button, b, h1, h2') && n.scrollWidth > n.clientWidth + 1 && n.clientWidth && getComputedStyle(n).overflow !== 'visible') out.push(`${name(n)} text is cut`);
      }
      const parts = ['head', 'panel', 'voyage', 'foot', 'tools', 'try', 'hint'].map($).filter((n) => seen(n) && n.offsetHeight > 2);
      for (const n of parts) { const r = box(n); if (r.top < -1 || r.bottom > H + 1) out.push(`${n.id} ${r.top.toFixed(0)}..${r.bottom.toFixed(0)} of ${H}`); }
      for (let i = 0; i < parts.length; i++) for (const m of parts.slice(i + 1)) { const a = box(parts[i]), b = box(m), x = Math.min(a.right, b.right) - Math.max(a.left, b.left), y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top); if (x > 2 && y > 2) out.push(`${parts[i].id} and ${m.id} overlap by ${x.toFixed(0)}x${y.toFixed(0)}`); }
      return out;
    },
    still: () => new Promise((ok) => { let last = '', n = 0; const t0 = performance.now(), f = () => { const c = P.cam, q = [c.lat, c.lon, c.dist, ...c.shift].map((v) => v.toFixed(3)).join() + !!c.fly; n = q === last ? n + 1 : 0; last = q; if (n > 8 || performance.now() - t0 > 40000) ok(true); else requestAnimationFrame(f); }; f(); }),
    state: () => JSON.stringify([P.S.scene, P.cam.lat.toFixed(1), P.cam.lon.toFixed(1), P.cam.dist.toFixed(2)]),
  };
})()"""


class Mouse:
    def __init__(self, chrome: Chrome):
        self.c = chrome

    def send(self, kind, x, y, buttons=0, **more):
        # Only the release waits for the page: a mouse that waited between press and release would hold the button down as long as the page is slow.
        (self.c.call if kind == "mouseReleased" else self.c.post)("Input.dispatchMouseEvent", type=kind, x=x, y=y, button="left" if buttons or kind != "mouseMoved" else "none", buttons=buttons, **more)

    def click(self, x, y):
        self.send("mouseMoved", x, y)
        self.send("mousePressed", x, y, 1, clickCount=1)
        self.send("mouseReleased", x, y, clickCount=1)

    def drag(self, a, b, n=14):
        self.send("mouseMoved", *a)
        self.send("mousePressed", *a, 1, clickCount=1)
        for k in range(1, n + 1):
            self.send("mouseMoved", a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n, 1)
            time.sleep(0.012)
        time.sleep(0.12)      # a rest before letting go: no fling
        self.send("mouseReleased", *b, clickCount=1)

    def key(self, key, code=None, vk=0):
        for kind in ("keyDown", "keyUp"):
            self.c.call("Input.dispatchKeyEvent", type=kind, key=key, code=code or key, windowsVirtualKeyCode=vk)


def run(c: Chrome, url: str, screen, shots: str | None, bad: list[str]) -> None:
    w, h, motion = screen
    m = Mouse(c)

    def check(ok, what):
        if not ok:
            bad.append(what)

    def soon(js, what, timeout=25):
        try:
            c.wait(js, timeout=timeout)
        except TimeoutError:
            bad.append(what)

    def shot(name):
        if shots:
            d = Path(shots)
            d.mkdir(parents=True, exist_ok=True)
            (d / f"{w}x{h}-{name}.jpg").write_bytes(base64.b64decode(c.call("Page.captureScreenshot", format="jpeg", quality=88)["data"]))

    def faults(where):
        bad.extend(f"{where}: {f}" for f in c.eval("T.faults()"))
        check(c.eval("__pelagos.gl.getError()") == 0, f"{where}: a WebGL error")

    def press(root, words, what=None):
        at = c.eval(f"T.button({root!r}, {words!r})")
        check(at, f"no button '{words}' in {root}")
        if at:
            m.click(*at)
        return bool(at)

    c.call("Emulation.setTouchEmulationEnabled", enabled=False)
    c.call("Emulation.setDeviceMetricsOverride", width=w, height=h, deviceScaleFactor=1, mobile=False)
    c.call("Emulation.setEmulatedMedia", features=[{"name": "prefers-reduced-motion", "value": motion}])
    c.events.clear()
    c.goto(url + "?autorot=0&desk")
    c.wait("window.__page && !!__pelagos.src.ocean?.shown")
    c.eval(HELPERS)
    c.eval("T.still()")
    # 1. the globe is larger than anything else
    x, y, r = c.eval("T.limb()")
    check(2 * r > 0.9 * h, f"the globe is only {2 * r:.0f} px high in a window of {h}")
    faults("start")
    shot("start")
    # 2. the arcs: opening a kind keeps it under the pointer, a choice changes the globe
    for words, then, test in (("Colour", "Sea height", "__pelagos.S.scene.surface === 'height'"), ("Shape", "Seafloor", "__pelagos.S.scene.shape === 'floor'")):
        at = c.eval(f"T.button('#arcs', {words!r})")
        check(at, f"no '{words}' on the arc")
        if not at:
            continue
        m.click(*at)
        c.eval("new Promise((ok) => setTimeout(ok, 700))")
        check(c.eval(f"(() => {{ const n = document.elementFromPoint({at[0]}, {at[1]}), g = [...document.querySelectorAll('#arcs .a-cat')].find((q) => q.classList.contains('open')); return !!g && g.textContent.startsWith({words!r}); }})()"), f"'{words}' did not open")
        at = c.eval(f"(() => {{ const n = [...document.querySelectorAll('#arcs .a-cat.open .a-item')]; return n.map((b) => b.textContent); }})()")
        item = next((q for q in at if then.lower() in q.lower()), None)
        check(item, f"no '{then}' among {at}")
        if item and press("#arcs .a-cat.open", item):
            soon(test, f"'{item}' was pressed and the globe did not change")
    c.eval("T.still()")
    faults("combined")
    shot("combined")
    # 3. drag and wheel; a place asked about; the keyboard
    c.eval("__page.view('currents'); __pelagos.flyTo(20, -40, __pelagos.fitted, 0.01)")
    c.eval("T.still()")
    x, y, r = c.eval("T.limb()")
    d = c.eval("__pelagos.cam.dist")
    m.drag((x - 0.2 * r, y + 0.1 * r), (x + 0.1 * r, y))
    check(not c.eval("__pelagos.S.picked"), "a drag asked about a place")
    for _ in range(3):
        c.call("Input.dispatchMouseEvent", type="mouseWheel", x=x, y=y, deltaX=0, deltaY=-240)
    soon(f"__pelagos.cam.dist < {d} * 0.9", "the wheel did not bring one closer")
    c.eval("__pelagos.flyTo(24, -42, 1.9, 0.01)")
    c.eval("T.still()")
    m.click(*c.eval("T.to([24, -42])"))
    soon("__pelagos.S.picked && document.body.dataset.panel === 'place'", "a click gave no answer")
    soon("!document.getElementById('place').textContent.includes('…')", "the values did not come")
    faults("values")
    shot("values")
    m.key("Escape", vk=27)
    soon("document.body.dataset.panel !== 'place'", "Escape did not close the values")
    # 4. a name leads somewhere, and a hand on the globe ends the flight at once
    c.eval("__pelagos.setPicked(null); __page.view('currents'); __pelagos.flyTo(25, -50, __pelagos.fitted, 0.01)")
    c.eval("T.still()")
    soon("!!document.querySelector('.tag.live')", "no name on the globe")
    m.click(*c.eval("T.centre('.tag.live')"))
    soon("!!__page.here", "a name did not lead anywhere")
    if motion != "reduce":
        c.wait("!!__pelagos.cam.fly")
        x, y = c.eval("[innerWidth / 2, innerHeight / 2]")
        m.send("mouseMoved", x, y)
        m.send("mousePressed", x, y, 1, clickCount=1)
        soon("!__pelagos.cam.fly && __pelagos.cam.held", "pressing the globe did not end the flight")
        m.send("mouseMoved", x + 30, y, 1)
        m.send("mouseReleased", x + 30, y, clickCount=1)
    else:
        c.eval("T.still()")
        faults("at a place")
        shot("place")
    # 5. the section: opened, divided, led from both sides, one's own line, and back to the same globe
    c.eval("__page.view('eddies'); __pelagos.flyTo(10, -30, 2.2, 0.01)")
    c.eval("T.still()")
    was = c.eval("T.state()")
    check(press("#tools", "ection"), "no way to the section")
    c.wait("__page.section?.fly === 1 && !!__page.section.track.d.height", timeout=120)
    c.eval("T.still()")
    faults("section")
    shot("section")
    s0, (x, y) = c.eval("__page.section.track.s"), c.eval("T.centre('#chart')")
    m.click(x + 120, y)
    soon(f"Math.abs(__page.section.track.s - {s0}) > 0.02", "the chart does not follow the pointer")
    a = c.eval("T.centre('.s-grip')")
    left = c.eval("document.getElementById('paper').getBoundingClientRect().left")
    m.drag(a, (a[0] - 90, a[1]))
    soon(f"document.getElementById('paper').getBoundingClientRect().left < {left} - 60", "the divider does not move")
    c.eval("T.still()")
    faults("section, divided")
    c.eval("__pelagos.S.turn = true; __page.section.chart.move(0.02)")      # at the left end the values give way to the names
    lie = c.eval("[...document.querySelectorAll('.hair .val')].filter((v, i) => v.textContent && v.getBoundingClientRect().left < document.querySelectorAll('.band')[i].getBoundingClientRect().right).length")
    check(lie == 0, f"{lie} values lie on the names of their traces")
    c.eval("__pelagos.S.turn = false")
    for name in ("South of Africa", "Across the equator"):
        press("#paper", "next")
        soon(f"document.querySelector('#paper h2').textContent === {name!r}", f"next does not lead to '{name}'")
    c.eval("T.still()")
    press("#paper", "back to the globe")
    soon("!__page.section", "the section did not close")
    c.eval("T.still()")
    soon(f"T.state() === {was!r}", "leaving the section did not bring the globe back")
    # 6. the balance: a guess by pulling, a slider that answers in the figures, back out
    c.eval("__page.begin('balance')")
    c.wait("__pelagos.lesson?.id === 'balance' && !!__pelagos.lesson.run.ready")
    for s in ("where", "guess", "try", "sea", "buoys"):
        c.eval(f"__pelagos.lesson.run.go('{s}')")
        c.eval("T.still()")
        faults(f"balance, {s}")
        shot(f"balance-{s}")
    c.eval("(() => { const r = __pelagos.lesson.run; r.mine = null; r.go('guess'); })()")
    c.eval("T.still()")
    q = c.eval("__pelagos.locate(...__pelagos.lesson.run.from)")
    m.drag(q, (q[0] + 60, q[1] - 40))
    soon("!!__pelagos.lesson.run.mine", "pulling an arrow out of the float did nothing")
    m.key("Escape", vk=27)
    soon("!__pelagos.lesson", "Escape did not leave the experiment")
    # 7. the rafts: one is moved by hand
    c.eval("__page.begin('rafts')")
    c.wait("__pelagos.lesson?.id === 'rafts' && !!__pelagos.lesson.run.ready")
    for s in ("where", "place", "float", "map", "hunt"):
        c.eval(f"__pelagos.lesson.run.go('{s}')")
        c.eval("T.still()")
        if s == "float":
            c.wait("__pelagos.lesson.run.rafts.every((r) => r.tracks)")
        faults(f"rafts, {s}")
        shot(f"rafts-{s}")
    c.eval("__pelagos.lesson.run.go('place')")
    c.eval("T.still()")
    if c.eval("!__pelagos.lesson.run.rafts.length"):
        press("#lesson", "put three for me")
    soon("__pelagos.lesson.run.rafts.length > 0", "no rafts were put on the sea")
    at = c.eval("(() => { const r = __pelagos.lesson.run.rafts[0]; return r.at || [r.lat, r.lon]; })()")
    q = c.eval(f"T.to({at})")
    m.drag(q, (q[0] - 60, q[1] + 40))
    soon(f"(() => {{ const r = __pelagos.lesson.run.rafts[0], a = r.at || [r.lat, r.lon]; return Math.abs(a[0] - {at[0]}) + Math.abs(a[1] - {at[1]}) > 0.2; }})()", "a raft could not be moved")
    c.eval("__pelagos.lesson.leave()")
    # 7b. adrift: let go by a press, moved by hand, one thing changed, held against buoys and against the oil of 2010
    c.eval("__page.begin('adrift')")
    c.wait("__pelagos.lesson?.id === 'adrift' && !!__pelagos.lesson.run.ready")
    c.eval("T.still()")
    faults("adrift, where")
    shot("adrift-where")
    press("#lesson", "off Cornwall")
    c.wait("!!__pelagos.lesson.run.mine")
    c.eval("(() => { const r = __pelagos.lesson.run; r.playing = false; r._stand(72); })()")
    c.eval("T.still()")
    faults("adrift, drift")
    shot("adrift-drift")
    press("#lesson", "no wind")
    soon("document.querySelector('#lesson .l-say').textContent.includes('The thin line is how it was')", "a change is not held against what was before")
    faults("adrift, changed")
    shot("adrift-changed")
    q = c.eval("__pelagos.locate(...__pelagos.lesson.run.at)")
    m.drag(q, (q[0] - 60, q[1] + 40))
    soon("Math.abs(__pelagos.lesson.run.at[0] - 49.6) > 0.1", "the starting point could not be moved")
    c.eval("__pelagos.lesson.run.go('buoys')")
    c.wait("__pelagos.lesson.run.proof.list.length > 800")
    c.eval("T.still()")
    faults("adrift, buoys")
    shot("adrift-buoys")
    press("#lesson", "any one")
    c.eval("__pelagos.lesson.run.proof.h = 72")
    soon("/side the line/.test(document.querySelector('#lesson h2').textContent)", "a buoy was not judged")
    c.eval("T.still()")
    shot("adrift-buoy")
    press("#lesson", "real oil, 2010")
    soon("__pelagos.lesson?.id === 'dwh-2010'", "the way from Adrift to 2010 is broken")
    # 7c. the oil of 2010: the summer, three days, and what if
    c.wait("!!__pelagos.lesson.run.scene")
    c.eval("__pelagos.lesson.run.scene.playing = false")
    c.eval("__pelagos.lesson.run.scene._stand(__pelagos.lesson.run.scene.a + 24 * 40)")
    c.eval("T.still()")
    soon("/UTC/.test(document.querySelector('#lesson .l-fact')?.textContent || document.querySelector('#lesson').textContent)", "an image does not tell its hour")
    faults("2010, the summer")
    shot("event-summer")
    c.eval("__pelagos.lesson.run.scene._stand(1e9)")
    soon("document.querySelector('#lesson').textContent.includes('birds killed')", "what it left is missing")
    c.eval("T.still()")
    faults("2010, what it left")
    shot("event-left")
    c.eval("__pelagos.lesson.run.go('days')")
    q = c.eval("T.to([28.4, -88.6])")
    m.click(*q)
    soon("__pelagos.lesson.run.scene.guess && __pelagos.lesson.run.scene.phase !== 'guess'", "a guess could not be made by pressing the sea")
    c.eval("__pelagos.lesson.run.scene.h = 72")
    soon("document.querySelector('#lesson').textContent.includes('could be shown to beat an outline that stays put')", "the verdict on the models is missing")
    for who, kind in (("NOAA", "forecast"), ("PyGNOME", "computed"), ("OpenOil", "computed"), ("unmoved", "seen"), ("ours", "computed")):
        press("#lesson", who)
        soon(f"document.querySelector('#lesson .l-kind').textContent.includes('{kind}')", f"{who} does not speak as {kind}")
    c.eval("T.still()")
    faults("2010, three days")
    shot("event-days")
    c.eval("__pelagos.lesson.run.go('if')")
    c.wait("!!__pelagos.lesson.run.scene.was")
    press("#lesson", "no wind")
    soon("!!__pelagos.lesson.run.scene.is && document.querySelector('#lesson .l-kind').textContent.includes('what if')", "a change was not worked out, or not called what if")
    c.eval("(() => { const s = __pelagos.lesson.run.scene; s.playing = false; s.h = 72; })()")
    c.eval("T.still()")
    faults("2010, what if")
    shot("event-if")
    c.eval("__pelagos.lesson.leave()")
    soon("!__pelagos.lesson", "the event could not be left")
    # 8. the voyage: every station fits; left, and found again
    c.eval("__page.startVoyage(0)")
    c.wait("!!__page.voyage")
    for i in range(8):
        c.eval(f"__page.voyage.go({i})")
        c.eval("T.still()")
        faults(f"station {i + 1}")
        shot(f"voyage-{i + 1}")
    # what one station does to the clock ends with it; the Earth waits; stations left out come round again
    c.eval("__pelagos.S.turn = true; __pelagos.setPlaying(true); __page.voyage.leave(); __pelagos.setScene({ current: true }, { fresh: true }); __pelagos.setPlaying(true); __page.startVoyage(3)")
    c.wait("__page.voyage?.i === 3 && !__pelagos.S.playing")
    c.eval("__page.voyage.go(5)")
    check(c.eval("__pelagos.S.playing"), "the sea stands still after the storm")
    c.eval("__page.voyage.go(1)")
    check(not c.eval("__pelagos.cam.autoRotate"), "the Earth turns away from a station")
    c.eval("__page.voyage.go(7); __page.voyage.seen('')")
    check(c.eval("!!document.querySelector('#voyage .l-acts .main')?.textContent.includes('Gulf Stream')"), "the last station does not lead to those left out")
    c.eval("__page.voyage.go(4); __page.voyage.leave(); __pelagos.S.turn = false; __pelagos.turning(); __page.startVoyage(4)")
    soon("__page.voyage?.i === 4", "the voyage did not start at a given station")
    press("#voyage", "look around freely")
    soon("!__page.voyage && location.hash.endsWith('.5')", "the voyage could not be left")
    check(c.eval("[...document.querySelectorAll('#try b')].map(b => b.textContent).join('|')") == "Where would the oil go?|Which raft will be torn apart?|Begin the story", "beneath the Earth stands something else than the three ways to begin")
    c.eval("__page.startVoyage()")
    soon("__page.voyage?.i === 4", "the voyage did not go on where it was left")
    c.eval("__page.voyage.leave()")
    # 9. hold the water: dye
    c.eval("__page.view('currents'); __pelagos.flyTo(0, -140, 2.2, 0.01)")
    c.eval("T.still()")
    x, y = c.eval("T.to([0, -140])")
    m.send("mouseMoved", x, y)
    m.send("mousePressed", x, y, 1, clickCount=1)
    c.eval("new Promise((ok) => setTimeout(ok, 1200))")
    m.send("mouseReleased", x, y, clickCount=1)
    soon("__pelagos.dye?.run?.done >= 24", "holding the sea poured no dye", 40)
    faults("dye")
    c.eval("__pelagos.washDye()")
    # 10. the map and back: the same Earth
    c.eval("__pelagos.setMap(true)")
    soon("!!__pelagos.cam.map", "no map")
    soon("__pelagos.cam.open > 0.999", "the globe does not unroll", 40)
    faults("map")
    shot("map")
    c.eval("__pelagos.setMap(false)")
    soon("!__pelagos.cam.map", "no way back from the map", 40)

    check(c.eval("__pelagos.gl.getError()") == 0, "a WebGL error")
    wrong = [e["params"]["exceptionDetails"] for e in c.events if e["method"] == "Runtime.exceptionThrown"]
    check(not wrong, f"exceptions: {wrong[:2]}")


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--angle", default="default")
    ap.add_argument("--shots", default=None, help="folder for screenshots")
    ap.add_argument("--artifacts", type=Path, default=ROOT / "artifacts", help="folder with the published artifacts")
    ap.add_argument("--only", default=None, help="only windows whose name starts with this")
    a = ap.parse_args()
    sys.stdout.reconfigure(encoding="utf-8")
    srv, failed = serve(a.artifacts), 0
    with Chrome(a.angle, window=(1000, 1000)) as c:
        for s in SCREENS:
            label = f"{s[0]}x{s[1]}" + (", less motion" if s[2] == "reduce" else "")
            if a.only and not label.startswith(a.only):
                continue
            bad: list[str] = []
            t0 = time.perf_counter()
            try:
                run(c, f"http://127.0.0.1:{srv.server_port}/", s, a.shots, bad)
            except (RuntimeError, TimeoutError, TypeError) as e:
                bad.append(f"stopped: {e}")
            failed += bool(bad)
            print(("FAIL  " if bad else "ok    ") + f"{label} ({time.perf_counter() - t0:.0f} s)", flush=True)
            for b in dict.fromkeys(bad):
                print("        " + b, flush=True)
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
