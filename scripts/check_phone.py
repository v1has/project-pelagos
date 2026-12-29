"""Check the phone layout and real touch gestures at several screen sizes and text sizes.

    python scripts/check_phone.py [--angle swiftshader] [--shots runs/fig/phone] [--artifacts DIR]

Uses headless Chrome's phone emulation and the local artifacts. Emulation covers layout, pixel
ratio and touch events; it does not reproduce a phone's GPU, browser bars or notch.
Exit code 1 on any failure.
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

# width, height, device pixel ratio, default font size (16 = normal, 32 = text at 200%)
SCREENS = [(320, 568, 2, 16), (360, 640, 3, 16), (360, 800, 3, 16), (390, 844, 3, 16), (412, 915, 2.625, 16), (430, 932, 3, 16),
           (568, 320, 2, 16), (844, 390, 3, 16), (915, 412, 2.625, 16),
           (320, 568, 2, 32), (390, 844, 3, 24), (390, 844, 3, 32), (844, 390, 3, 24)]

# These are walked through with every movement; the others as for a visitor who asked for less motion.
MOVING = {(390, 844, 16), (844, 390, 16)}

HELPERS = """(() => {
  const P = window.__pelagos, $ = (id) => document.getElementById(id), W = innerWidth, H = innerHeight;
  P.S.turn = false; P.turning();
  const seen = (n) => n.getClientRects().length && getComputedStyle(n).visibility !== 'hidden' && !n.closest('#dial .gone');
  window.T = {
    at: (x, y) => { const m = P.cam.matrices(W / H); return P.cam.pick(x, y, m.inv, m.eye); },
    to: (ll) => P.cam.locate(ll[0], ll[1], P.cam.matrices(W / H)),
    limb: () => { const l = P.cam.limb(); return [l.x, l.y, l.r]; },
    centre: (q) => { const r = (typeof q === 'string' ? document.querySelector(q) : q).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; },
    // Anything visible that sticks out of the screen, whose words are cut, or that is too small to press.
    // What turns out of sight on the ring, and what can be pulled along (the tape), may run off the edge.
    faults: () => {
      const out = [], name = (n) => n.id || n.className || n.textContent.slice(0, 20) || n.tagName;
      for (const n of document.querySelectorAll('#head *, #tabs *, #foot *, #try *, #on, #panel *, #hint *, #paper header *, #paper footer *, #dial .mid')) {
        if (!seen(n) || n.closest('.l-acts') && n.closest('.l-acts').scrollWidth > n.closest('.l-acts').clientWidth) continue;
        const r = n.getBoundingClientRect(); if (!r.width || !r.height) continue;
        if (r.left < -1 || r.right > W + 1) out.push(`${name(n)} spans ${r.left.toFixed(0)}..${r.right.toFixed(0)} of ${W}`);
        if (n.matches('button, select, input') && !n.matches('.d-item')) {                // the finger may land on the invisible margin too
          const a = getComputedStyle(n, '::after'), side = (p) => (a.position === 'absolute' && a.content !== 'none' ? Math.max(0, -(parseFloat(a[p]) || 0)) : 0), more = (p, q) => side(p) + side(q);
          const w = r.width + more('left', 'right'), h = r.height + more('top', 'bottom'); if (h < 33.5 || w < 33.5) out.push(`${name(n)} is ${w.toFixed(0)}x${h.toFixed(0)}`);
        }
        if (n.matches('button, b, h1, h2') && n.scrollWidth > n.clientWidth + 1 && n.clientWidth && getComputedStyle(n).overflow !== 'visible') out.push(`${name(n)} text is cut`);
      }
      const mid = document.querySelector('#dial .mid'), tabs = $('tabs'); if (mid && seen(mid) && seen(tabs) && W > H) { const t = document.createRange(); t.selectNodeContents(mid); const r = t.getBoundingClientRect(), b = tabs.getBoundingClientRect().left; if (r.right > b - 2) out.push(`the chosen name runs ${(r.right - b).toFixed(0)} px under the tabs`); }
      for (const id of ['panel']) { const n = $(id); if (!seen(n) || !n.offsetHeight || ![...n.children].some(seen)) continue; const r = n.getBoundingClientRect(); if (r.top < -1 || r.bottom > H + 1) out.push(`${id} ${r.top.toFixed(0)}..${r.bottom.toFixed(0)} of ${H}`); if (H > W && r.top < 0.3 * H) out.push(`${id} leaves ${r.top.toFixed(0)} px for the Earth`); }
      const parts = ['head', 'foot', 'tabs', 'try', 'on', 'hint'].map($).filter((n) => n && seen(n) && getComputedStyle(n).visibility !== 'hidden' && n.offsetHeight > 2).map((n) => [n.id, n.getBoundingClientRect()]);
      for (let i = 0; i < parts.length; i++) for (const [m, b] of parts.slice(i + 1)) { const [n, a] = parts[i], x = Math.min(a.right, b.right) - Math.max(a.left, b.left), y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top); if (x > 2 && y > 2 && !(n === 'head' && m === 'hint')) out.push(`${n} and ${m} overlap by ${x.toFixed(0)}x${y.toFixed(0)}`); }
      return out;
    },
    // How far one would have to scroll inside a sheet.
    hidden: (id) => { const n = $(id); return seen(n) ? Math.max(0, n.scrollHeight - n.clientHeight) : 0; },
    still: () => new Promise((ok) => { let last = '', n = 0; const t0 = performance.now(), f = () => { const c = P.cam, q = [c.lat, c.lon, c.dist, ...c.shift].map((v) => v.toFixed(3)).join() + $('panel').offsetHeight + !!c.fly; n = q === last ? n + 1 : 0; last = q; if (n > 8 || performance.now() - t0 > 25000) ok(true); else requestAnimationFrame(f); }; f(); }),
  };
})()"""


class Phone:
    def __init__(self, chrome: Chrome):
        self.c = chrome

    def touch(self, frames: list[list[tuple[float, float]]], pause: float = 0.012) -> None:
        """frames: the fingers' positions, frame by frame; a shorter list lifts the last finger."""
        prev = 0
        for pts in [*frames, []]:
            kind = "touchStart" if len(pts) > prev else "touchEnd" if len(pts) < prev else "touchMove"
            (self.c.post if pts else self.c.call)("Input.dispatchTouchEvent", type=kind, touchPoints=[{"x": x, "y": y, "id": i} for i, (x, y) in enumerate(pts)])
            prev = len(pts)
            time.sleep(pause)

    def drag(self, a, b, n: int = 14, rest: bool = True) -> None:
        fr = [[(a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n)] for k in range(n + 1)]
        self.touch(fr + ([fr[-1]] * 10 if rest else []))     # a rest before lifting: no fling

    def tap(self, x, y) -> None:
        self.touch([[(x, y)]])


def run(c: Chrome, url: str, screen, shots: str | None, bad: list[str], touch: bool = False) -> None:
    w, h, dpr, font = screen

    def check(ok, what):
        if not ok:
            bad.append(what)

    def soon(js, what):       # input events reach the page a little after they are sent
        try:
            c.wait(js, timeout=12)
        except TimeoutError:
            bad.append(what)
        c.eval("T.still()")

    c.call("Emulation.setDeviceMetricsOverride", width=w, height=h, deviceScaleFactor=dpr, mobile=True)
    c.call("Emulation.setTouchEmulationEnabled", enabled=True, maxTouchPoints=5)
    c.call("Page.setFontSizes", fontSizes={"standard": font, "fixed": font})
    c.call("Emulation.setEmulatedMedia", features=[{"name": "prefers-reduced-motion", "value": "no-preference" if (w, h, font) in MOVING else "reduce"}])
    c.goto(url + "?autorot=0&desk")
    c.wait("window.__page && __pelagos.src.ocean?.shown")
    c.eval(HELPERS)
    c.eval("T.still()")
    p, name, side = Phone(c), f"{w}x{h}" + (f"-text{font * 100 // 16}" if font != 16 else ""), w > h

    def shot(tag):
        if shots:
            Path(shots).mkdir(parents=True, exist_ok=True)
            r = c.call("Page.captureScreenshot", format="jpeg", quality=80)
            (Path(shots) / f"{name}-{tag}.jpg").write_bytes(base64.b64decode(r["data"]))

    def faults(where):
        bad.extend(f"{where}: {f}" for f in c.eval("T.faults()"))

    # 1. the globe is the main thing, and nothing said about it covers its middle
    shot("globe")
    faults("start")
    big = font > 16
    cx, cy, r = c.eval("T.limb()")
    box = lambda q: c.eval(f"(() => {{ const r = document.querySelector('{q}').getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; }})()")
    check(2 * r >= (0.8 * h if side else (0.94 if h > 600 else 0.8) * w) or big, f"globe is only {2 * r:.0f} px wide")
    check(big or h < 600 or side or 4 * min(r, w / 2) ** 2 > 0.3 * w * h, "the globe has less than a third of the screen")
    check(cy > 0 and cy < h, f"the globe's centre is at {cy:.0f}")
    if c.eval("!document.getElementById('hint').hidden && !!document.querySelector('#hint button')"):
        p.tap(*c.eval("T.centre('#hint button')"))
        soon("document.getElementById('hint').hidden", "the hint does not go away")
    # 2. one finger: the place touched stays under it
    k = min(r, w / 2, h / 2) if not side else min(r, h / 2)
    a, b = (cx - 0.35 * k, cy + 0.1 * k), (cx + 0.3 * k, cy - 0.25 * k)
    place = c.eval(f"T.at({a[0]}, {a[1]})")
    p.drag(a, b)
    q = c.eval(f"T.to({place})")
    check(q and abs(q[0] - b[0]) + abs(q[1] - b[1]) < 2, f"drag: the place is at {q}, the finger at {b}")
    check(not c.eval("__pelagos.S.picked"), "a drag asked about a place")
    # 3. two fingers: distance and place
    m = (cx + 0.1 * k, cy - 0.1 * k)
    place, d0 = c.eval(f"T.at({m[0]}, {m[1]})"), c.eval("__pelagos.cam.dist")
    g = 0.25 * k
    p.touch([[(m[0] - g / 2, m[1])]] + [[(m[0] - g / 2 * s, m[1]), (m[0] + g / 2 * s, m[1])] for s in [1 + j / 10 for j in range(21)]])
    d1, q = c.eval("__pelagos.cam.dist"), c.eval(f"T.to({place})")
    check(abs((d0 - 1) / (d1 - 1) - 3) < 0.05, f"pinch x3 changed the height by x{(d0 - 1) / (d1 - 1):.2f}")
    check(q and abs(q[0] - m[0]) + abs(q[1] - m[1]) < 2, f"pinch: the place moved to {q} from {m}")
    check(not c.eval("__pelagos.S.picked || __pelagos.dye?.run"), "a pinch asked or poured")
    check(c.eval("visualViewport.scale") == 1, "the pinch zoomed the page")
    soon("!!__pelagos.oceanLayer._near?.()?.u.uCap", "particles do not gather in the close view")
    shot("near")
    # 4. tap: what is known about the place, and away again
    c.eval("__pelagos.flyTo(22, -42, 1.9, 0.01)")
    c.eval("T.still()")
    cx, cy, r = c.eval("T.limb()")
    p.tap(cx, cy)
    soon("__pelagos.S.picked && document.body.dataset.panel === 'place'", "a tap gave no answer")
    soon("!document.getElementById('place').textContent.includes('…')", "the values did not come")
    faults("values")
    shot("values")
    q = c.eval("T.to(__pelagos.S.picked)")
    edge = box("#panel")
    check(q and (q[0] < edge[0] if side else q[1] < edge[1]), f"the sheet at {edge[0 if side else 1]:.0f} covers the place at {q}")
    press = lambda sel: p.tap(*c.eval(f"T.centre(`{sel}`)"))
    press("#place .head button")
    soon("!__pelagos.S.picked", "the place was not forgotten")
    # 5. the ring: turning it chooses, a tap takes a neighbour, and the kinds change it
    c.eval("__pelagos.home()")
    c.eval("T.still()")
    press("#tabs button:nth-child(2)")
    soon("document.body.dataset.tab !== 'views'", "the tab did not change the ring")
    faults("ring")
    press("#tabs button:nth-child(1)")
    was = c.eval("JSON.stringify(__pelagos.S.scene)")
    dx, dy = c.eval("T.centre('#dial')")
    p.drag((dx, dy), (dx, dy - 60) if side else (dx - 120, dy))
    soon(f"JSON.stringify(__pelagos.S.scene) !== {was!r}", "turning the ring chose nothing")
    was = c.eval("JSON.stringify(__pelagos.S.scene)")
    c.eval("new Promise((ok) => setTimeout(ok, 500))")
    q = c.eval("(() => { const a = [...document.querySelectorAll('#dial .d-item:not(.gone):not(.mid)')].map((n) => T.centre(n)).filter(([x, y]) => x > 20 && x < innerWidth - 20 && y > 10 && y < innerHeight - 10); return a[0]; })()")
    if q:
        p.tap(*q)
        soon(f"JSON.stringify(__pelagos.S.scene) !== {was!r}", "a tap on the ring chose nothing")
    c.eval("T.still()")
    shot("ring")
    # 6. a name on the globe is a way there
    c.eval("__page.view('currents'); __pelagos.flyTo(25, -50, __pelagos.fitted, 0.01)")
    c.eval("T.still()")
    if c.eval("T.limb()")[2] > 8 * font:      # on a globe hardly wider than one word there is no room; the places are in the ring too
        soon("!!document.querySelector('.tag.live')", "no name on the globe")
    if c.eval("!!document.querySelector('.tag.live')"):
        press(".tag.live")
        soon("!!__page.here || !!__page.quiet.act", "a name did not lead there")      # a city opens its own scene
        if c.eval("!!__page.quiet.act"):
            time.sleep(3)
            check(c.eval("(() => { const a = document.querySelector('#said').getBoundingClientRect(), b = document.querySelector('#from').getBoundingClientRect(); const o = document.querySelector('#on').getBoundingClientRect(); return !b.height || (a.bottom <= b.top + 2 && (o.bottom <= b.top + 2 || o.left > b.right)); })()"), "in the city the words or the button lie over their source")
        c.eval("T.still()")
        faults("at a place")
        shot("place")
    if touch:
        return
    # 7. the journey: the instruments fold up for it, and come back as they were
    c.eval("__pelagos.S.turn = true; __pelagos.turning(); __page.into('travel', 4)")
    c.wait("__page.quiet.act?.name === 'travel' && __page.quiet.act.station.id === 'storm' && __page.quiet.act.phase === 'ask'")
    check(not c.eval("__pelagos.cam.autoRotate"), "the Earth turns away from a place")
    c.eval("__page.quiet.away()")
    soon("!__page.quiet.on && __page.fold.u === 1 && !__pelagos.cam.fly", "the instruments did not unfold")
    c.eval("T.still()")
    check(c.eval("__pelagos.S.playing && __pelagos.S.windSrc === 'pred' && __pelagos.S.scene.current && __pelagos.S.turn"), "the storm left something behind")
    faults("after the journey")
    shot("unfolded")
    c.eval("__page.into('travel')")
    soon("__page.quiet.act?.station?.id === 'storm'", "the journey did not go on where it was left")
    c.eval("__page.quiet.away()")
    soon("!__page.quiet.on && __page.fold.u === 1 && !__pelagos.cam.fly", "the instruments did not unfold again")
    c.eval("__pelagos.S.turn = false; __pelagos.turning()")
    # 8. the experiments, scene by scene
    for which, steps in (("balance", ("where", "guess", "try", "sea", "buoys")), ("rafts", ("where", "place", "float", "map", "hunt")), ("adrift", ("where", "drift", "buoys")), ("dwh-2010", ("summer", "days", "if"))):
        c.eval(f"__page.begin('{which}')")
        c.wait(f"__pelagos.lesson?.id === '{which}' && !!(__pelagos.lesson.run.ready || __pelagos.lesson.run.scene)")
        for s in steps:
            c.eval(f"__pelagos.lesson.run.go('{s}')")
            c.eval("T.still()")
            if s == "float":
                c.wait("__pelagos.lesson.run.rafts.every((r) => r.tracks)")
            if s == "drift":
                c.wait("!!__pelagos.lesson.run.mine")
                c.eval("(() => { const r = __pelagos.lesson.run; r.playing = false; r._stand(72); })()")
            if s in ("days", "if"):
                c.eval("(() => { const x = __pelagos.lesson.run.scene; x._start?.(null); x.playing = false; x.h = 72; })()")
                c.eval("T.still()")
            if which == "adrift" and s == "buoys":
                c.wait("__pelagos.lesson.run.proof.list.length > 800")
                c.eval("T.still()")
            faults(f"{which}, {s}")
            foot = box("#lesson .l-foot")
            if w < 14 * font or h < 17 * font:      # very large text: the sheet is read downwards, its end must be within reach
                c.eval("document.querySelector('#lesson .l-foot').scrollIntoView({ block: 'end' })")
                foot = box("#lesson .l-foot")
            check(foot[3] <= h + 1 and foot[3] > 0.5 * h, f"{which}, {s}: the way on is off the screen ({foot[1]:.0f}..{foot[3]:.0f})")
            shot(f"{which}-{s}")
        if which == "balance":                 # the guess by touch: a pull from the float
            c.eval("(() => { const r = __pelagos.lesson.run; r.mine = null; r.go('guess'); })()")
            c.eval("T.still()")
            q = c.eval("__pelagos.locate(...__pelagos.lesson.run.from)")
            p.drag(q, (q[0] + 40, q[1] - 40))
            soon("__pelagos.lesson.run.mine", "pulling an arrow out of the float did nothing")
        c.eval("__pelagos.lesson.leave()")
    # 9. the section: the tape is pulled by a finger, and what was on the globe comes back
    c.eval("__page.view('currents'); __pelagos.flyTo(10, -30, 2.2, 0.01)")
    c.eval("T.still()")
    was = c.eval("JSON.stringify([__pelagos.S.scene, __pelagos.cam.lat.toFixed(1), __pelagos.cam.lon.toFixed(1), __pelagos.cam.dist.toFixed(2)])")
    c.eval("__page.startSection({ id: 'gulf' })")
    c.wait("__page.section?.fly === 1 && !!__page.section.track.d.height")
    c.eval("T.still()")
    faults("section")
    shot("section")
    s0, (x, y) = c.eval("__page.section.track.s"), c.eval("T.centre('#chart')")
    p.drag((x, y), (x - 90, y))
    soon(f"Math.abs(__page.section.track.s - {s0}) > 0.02", "the chart does not follow the finger")
    press(".s-next")
    soon("__page.section.now?.id === 'africa'", "next does not lead to the next section")
    press(".s-leave")
    soon("!__page.section", "the section did not close")
    c.eval("T.still()")
    soon(f"JSON.stringify([__pelagos.S.scene, __pelagos.cam.lat.toFixed(1), __pelagos.cam.lon.toFixed(1), __pelagos.cam.dist.toFixed(2)]) === {was!r}", "leaving the section did not bring the globe back")
    # 10. hold the water: dye, larger the longer it is held
    c.eval("__pelagos.flyTo(0, -140, 2.4, 0.01)")
    c.eval("T.still()")
    cx, cy, r = c.eval("T.limb()")
    p.touch([[(cx, cy)]] * 90)
    c.wait("__pelagos.dye?.run?.done >= 24")
    check(c.eval("__pelagos.dye.run.km") > 60, "held for a second, the dye is still small")
    soon("document.body.dataset.panel === 'dye'", "nothing says what became of the dye")
    faults("dye")
    shot("dye")
    c.eval("__pelagos.washDye()")
    # 11. the cut, and forecast against reference
    c.eval("__pelagos.openCut([25, -160], [-20, -90])")
    c.wait("__pelagos.cut?.active && __pelagos.cut.opened > 0.99")
    c.eval("T.still()")
    faults("cut")
    shot("cut")
    c.eval("__pelagos.closeCut()")
    c.wait("!__pelagos.cut.active")
    c.eval("__page.view('wind'); __pelagos.setWind('both')")
    soon("!document.getElementById('split').hidden", "no divider")
    faults("compare")
    shot("compare")
    c.eval("__pelagos.setWind('pred'); __page.view('currents')")
    # 12. a release from start to result
    c.eval("__pelagos.openLab('ocean')")
    c.wait("document.body.dataset.panel === 'lab'")
    c.eval("T.still()")
    faults("lab")
    shot("lab")
    c.eval("document.querySelector('#lab-examples button').click()")
    c.wait("__pelagos.lab.run && __pelagos.lab.run.done >= __pelagos.lab.run.total")
    c.eval("T.still()")
    check("separation" in c.eval("document.getElementById('lab').innerText"), "the lab does not say how far apart they are")
    faults("lab, result")
    q = c.eval("T.to([__pelagos.lab.run.lat, __pelagos.lab.run.lon])")
    top = box("#panel")[0 if side else 1]
    check(q and (q[0] if side else q[1]) < top, f"the release point {q} is behind the sheet at {top:.0f}")
    shot("result")
    c.eval("__pelagos.lab.close()")
    # 13. the phone is turned
    c.call("Emulation.setDeviceMetricsOverride", width=h, height=w, deviceScaleFactor=dpr, mobile=True)
    c.wait(f"innerWidth === {h}")
    c.eval(HELPERS)
    c.eval("T.still()")
    if min(w, h) < 520:
        check(c.eval("document.body.classList.contains('land')") == (h > w), "the layout did not turn with the phone")
        faults("turned")
    check(c.eval("__pelagos.gl.getError()") == 0, "GL error")
    bad.extend("exception: " + str(e["params"]["exceptionDetails"].get("exception", {}).get("description"))[:200] for e in c.events if e["method"] == "Runtime.exceptionThrown")
    c.events.clear()


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--angle", default="default")
    ap.add_argument("--shots", default=None, help="folder for screenshots")
    ap.add_argument("--artifacts", type=Path, default=ROOT / "artifacts", help="folder with the published artifacts")
    ap.add_argument("--touch", action="store_true", help="stop after the gestures on the globe")
    ap.add_argument("--only", default=None, help="only screens whose name starts with this, such as 390x844")
    a = ap.parse_args()
    sys.stdout.reconfigure(encoding="utf-8")
    srv, failed = serve(a.artifacts), 0
    for s in SCREENS:
        label = f"{s[0]}x{s[1]} @{s[2]}, text {s[3] * 100 // 16}%" + ("" if (s[0], s[1], s[3]) in MOVING else ", still")
        if a.only and not label.startswith(a.only):
            continue
        bad: list[str] = []
        t0 = time.perf_counter()
        # A browser of its own for every screen: in one that had walked through a screen before, Chrome's emulation
        # sent no touch at all to the next page, unless that page had the very same address.
        with Chrome(a.angle, window=(1000, 1000)) as c:
            try:
                run(c, f"http://127.0.0.1:{srv.server_port}/", s, a.shots, bad, a.touch)
            except (RuntimeError, TimeoutError) as e:
                bad.append(f"stopped: {e}")
        failed += bool(bad)
        print(("FAIL  " if bad else "ok    ") + f"{label} ({time.perf_counter() - t0:.0f} s)", flush=True)
        for b in dict.fromkeys(bad):
            print("        " + b, flush=True)
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
