"""Check the phone layout and real touch gestures at several screen sizes and text sizes.

    python scripts/check_phone.py [--angle swiftshader] [--shots runs/fig/phone]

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
from run_browser_tests import serve  # noqa: E402

# width, height, device pixel ratio, default font size (16 = normal, 32 = text at 200%)
SCREENS = [(320, 568, 2, 16), (360, 640, 3, 16), (360, 800, 3, 16), (390, 844, 3, 16), (412, 915, 2.625, 16), (430, 932, 3, 16),
           (568, 320, 2, 16), (844, 390, 3, 16), (915, 412, 2.625, 16),
           (320, 568, 2, 32), (390, 844, 3, 24), (390, 844, 3, 32), (844, 390, 3, 24)]

HELPERS = """(() => {
  const P = window.__pelagos, $ = (id) => document.getElementById(id), W = innerWidth, H = innerHeight;
  P.cam.autoRotate = false; document.getElementById('autorot').checked = false;
  const seen = (n) => n.getClientRects().length && getComputedStyle(n).visibility !== 'hidden';
  window.T = {
    at: (x, y) => { const m = P.cam.matrices(W / H); return P.cam.pick(x, y, m.inv, m.eye); },
    to: (ll) => P.cam.locate(ll[0], ll[1], P.cam.matrices(W / H)),
    centre: () => { const s = P.cam.shift; return [(1 + s[0]) * W / 2, (1 - s[1]) * H / 2]; },
    radius: () => H / 2 / Math.tan(15 * Math.PI / 180) / Math.sqrt(P.cam.dist ** 2 - 1),
    // Anything visible that sticks out of the screen or of its sheet, or is too small to press.
    faults: () => {
      const out = [], name = (n) => n.id || n.className || n.textContent.slice(0, 20) || n.tagName;
      for (const n of document.querySelectorAll('#mast *, #caption *, #time *, #line .knot, #tag *, #dye-tag *, .sheet.up *')) {
        if (!seen(n)) continue;
        const r = n.getBoundingClientRect();
        if (!r.width || !r.height) continue;
        if (r.left < -1 || r.right > W + 1) out.push(`${name(n)} spans ${r.left.toFixed(0)}..${r.right.toFixed(0)} of ${W}`);
        if (n.matches('button, select') && !n.matches('.grab') && (r.height < 39 || r.width < 39)) out.push(`${name(n)} is ${r.width.toFixed(0)}x${r.height.toFixed(0)}`);
        if (n.matches('button, b, span') && !n.matches('.knot, .knot span') && n.scrollWidth > n.clientWidth + 1 && n.clientWidth) out.push(`${name(n)} text is cut`);
      }
      const bar = $('time').getBoundingClientRect();
      if (bar.bottom > H + 1) out.push(`bar ends at ${bar.bottom}`);
      const up = document.querySelector('.sheet.up');
      if (up) { const r = up.getBoundingClientRect(); if (r.top < 0 || r.bottom > (W > H ? H : bar.top) + 1 || r.height < 60) out.push(`${up.id} sheet ${r.top.toFixed(0)}..${r.bottom.toFixed(0)}, bar at ${bar.top.toFixed(0)}`); }
      return out;
    },
    still: () => { const s = P.cam.shift.join(), h = document.querySelector('.sheet.up')?.offsetHeight; return new Promise((ok) => {
      let last = s + h, n = 0; const f = () => { const q = P.cam.shift.map((v) => v.toFixed(4)).join() + document.querySelector('.sheet.up')?.offsetHeight + $('tag').style.transform; n = q === last ? n + 1 : 0; last = q; if (n > 8) ok(true); else requestAnimationFrame(f); }; f(); }); },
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
            self.c.call("Input.dispatchTouchEvent", type=kind, touchPoints=[{"x": x, "y": y, "id": i} for i, (x, y) in enumerate(pts)])
            prev = len(pts)
            time.sleep(pause)

    def drag(self, a, b, n: int = 14, rest: bool = True) -> None:
        fr = [[(a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n)] for k in range(n + 1)]
        self.touch(fr + ([fr[-1]] * 10 if rest else []))     # a rest before lifting: no fling

    def tap(self, x, y) -> None:
        self.touch([[(x, y)]])


def run(c: Chrome, url: str, screen, shots: str | None) -> list[str]:
    w, h, dpr, font = screen
    bad: list[str] = []

    def check(ok, what):
        if not ok:
            bad.append(what)

    def soon(js, what):       # input events reach the page a little after they are sent
        try:
            c.wait(js, timeout=3)
        except TimeoutError:
            bad.append(what)
        c.eval("T.still()")

    c.call("Emulation.setDeviceMetricsOverride", width=w, height=h, deviceScaleFactor=dpr, mobile=True)
    c.call("Emulation.setTouchEmulationEnabled", enabled=True, maxTouchPoints=5)
    c.call("Page.setFontSizes", fontSizes={"standard": font, "fixed": font})
    c.goto(url)
    c.wait("window.__pelagos && __pelagos.src.ocean?.shown")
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

    # 1. the globe is the main thing, whole, and above what is said about it
    shot("globe")
    faults("start")
    cx, cy = c.eval("T.centre()")
    box = lambda n: c.eval(f"(() => {{ const r = document.getElementById('{n}').getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; }})()")
    r, bar, head, cap = c.eval("T.radius()"), box("time")[1], box("mast")[3], box("caption")
    check(2 * r >= (0.8 * min(w, h) if not side else 0.75 * h) or font > 16, f"globe is only {2 * r:.0f} px wide")
    low, left = (h, cap[2]) if side else (cap[1], 0)
    check(cx - r >= left - 1 and cx + r <= w + 1 and (font > 16 or (cy + r <= low + 1 and cy - r >= (0 if side else head) - 1)), f"globe {cx - r:.0f}..{cx + r:.0f} x {cy - r:.0f}..{cy + r:.0f} is covered")
    check(cap[3] <= bar + 1, "the caption runs into the time")
    # 2. one finger: the place touched stays under it
    a, b = (cx - 0.35 * r, cy + 0.1 * r), (cx + 0.3 * r, cy - 0.25 * r)
    place = c.eval(f"T.at({a[0]}, {a[1]})")
    p.drag(a, b)
    q = c.eval(f"T.to({place})")
    check(q and abs(q[0] - b[0]) + abs(q[1] - b[1]) < 2, f"drag: the place is at {q}, the finger at {b}")
    check(not c.eval("__pelagos.S.picked"), "a drag asked about a place")
    # 3. two fingers: distance and place
    m = (cx + 0.1 * r, cy - 0.1 * r)
    place, d0 = c.eval(f"T.at({m[0]}, {m[1]})"), c.eval("__pelagos.cam.dist")
    g = 0.3 * r
    p.touch([[(m[0] - g / 2, m[1])]] + [[(m[0] - g / 2 * s, m[1]), (m[0] + g / 2 * s, m[1])] for s in [1 + k / 10 for k in range(21)]])
    d1, q = c.eval("__pelagos.cam.dist"), c.eval(f"T.to({place})")
    check(abs((d0 - 1) / (d1 - 1) - 3) < 0.05, f"pinch x3 changed the height by x{(d0 - 1) / (d1 - 1):.2f}")
    check(q and abs(q[0] - m[0]) + abs(q[1] - m[1]) < 2, f"pinch: the place moved to {q} from {m}")
    check(not c.eval("__pelagos.S.picked || __pelagos.dye?.run"), "a pinch asked or poured")
    check(c.eval("visualViewport.scale") == 1, "the pinch zoomed the page")
    soon("!!__pelagos.oceanLayer._near?.()?.u.uCap", "particles do not gather in the close view")
    shot("near")
    # 4. tap: the answer beside the place, then all values, and away again
    p.tap(*m)
    soon("!document.getElementById('tag').hidden && !document.getElementById('tag-value').textContent.includes('…')", "a tap gave no answer")
    ll = c.eval("__pelagos.S.picked")
    check(ll and abs(ll[0] - place[0]) < 2, f"picked {ll}, not {place}")
    check(c.eval("!document.getElementById('pin').hidden"), "no marker at the place")
    t, (px, _, qx, _) = box("tag"), box("pin")
    check(t[0] >= 0 and t[2] <= w and t[1] >= 0 and t[3] <= h, f"the answer is off the screen: {t}")
    mid = (sum(box("pin")[::2]) / 2, sum(box("pin")[1::2]) / 2)
    check(not (t[0] < mid[0] < t[2] and t[1] < mid[1] < t[3]), f"the answer {t} covers the place {mid}")
    faults("answer")
    shot("answer")
    press = lambda n: p.tap(*c.eval(f"(() => {{ const r = document.getElementById('{n}').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }})()"))
    press("do-more")
    soon("__pelagos.sheets.top === 'inspect'", "the values did not open")
    c.wait("!document.getElementById('i-body').textContent.includes('loading')")
    c.eval("T.still()")
    faults("values")
    above = "document.getElementById('{}').getBoundingClientRect().bottom <= document.getElementById('{}').getBoundingClientRect().top + 1"
    check(c.eval(above.format("i-chart", "i-body")), "the graph is not above the values")
    shot("values")
    x0, top, x1, _ = box("inspect")
    p.drag(((x0 + x1) / 2, top + 10), ((x0 + x1) / 2, h - 12 if side else bar - 10), rest=False)
    soon("!__pelagos.sheets.top && !__pelagos.S.full", "pulling the values down did not close them")
    press("do-close")
    soon("!__pelagos.S.picked", "the place was not forgotten")
    # 5. the notes, opened by touch, enlarged, and put away by touching the globe
    press("c-notes")
    soon("__pelagos.sheets.top === 'notes'", "the notes did not open")
    faults("notes")
    shot("notes")
    x0, free, x1, _ = box("notes")
    check((x0 > 0.4 * w) if side else (free > 0.25 * h), f"the notes leave {x0 if side else free:.0f} px for the globe")
    if not side and c.eval("(() => { const n = document.getElementById('notes'); return n.scrollHeight > n.clientHeight + 10; })()"):
        p.drag((w / 2, free + 10), (w / 2, head + 10), rest=False)
        soon("__pelagos.sheets.snap.notes === 'full'", "pulling the notes up did not enlarge them")
        faults("notes, full")
        c.eval("(() => { const s = __pelagos.sheets; s.snap.notes = 'half'; s.refresh(); })()")
        c.eval("T.still()")
    p.tap(*(((x0 / 2), h / 2) if side else (w / 2, (head + box("notes")[1]) / 2)))
    soon("!__pelagos.sheets.top && !__pelagos.S.picked", "touching the globe did not put the notes away")
    # 6. the line: a finger lets the water out, and the level stays where it is left
    knob = lambda: c.eval("(() => { const r = document.querySelector('#line .lead').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()")
    rope = c.eval("(() => { const r = document.getElementById('line').getBoundingClientRect(); return [r.top, r.height]; })()")
    p.drag(knob(), (knob()[0], rope[0] + rope[1] * 4.25 / 6))
    soon("Math.abs(__pelagos.line.s - 4.25) < 0.08 && __pelagos.look.sea < -800", "pulling the line did not let the water out")
    c.wait("__pelagos.layers?.get('ground') && __pelagos.earth?.ready")
    soon("((t) => t.includes('SRTM15+') && !t.includes('GraphCast'))(document.getElementById('honest').textContent)", "the source line does not name the seafloor's source")
    check("% of the seafloor" in c.eval("document.getElementById('caption').innerText"), "no word about what is dry")
    faults("draining")
    shot("drain")
    # 7. pull the mark of a place across the globe: the cut
    c.eval("__pelagos.cam.flyTo(0, -140, __pelagos.cam.maxDist / 1.25, 0.01)")
    c.wait("!__pelagos.cam.fly")
    c.eval("T.still()")
    cx, cy = c.eval("T.centre()")
    r = c.eval("T.radius()")
    p.tap(cx - 0.5 * r, cy)
    soon("!document.getElementById('pin').hidden", "no marker to pull")
    c.eval("T.still()")
    at = box("pin")
    p.drag(((at[0] + at[2]) / 2, (at[1] + at[3]) / 2), (cx + 0.6 * r, cy + 0.1 * r))
    c.wait("__pelagos.cut?.active && __pelagos.cut.opened > 0.99")
    c.eval("T.still()")
    faults("cut")
    out = c.eval("[...document.querySelectorAll('#rules span')].map((n) => n.getBoundingClientRect()).filter((r) => r.left < -1 || r.right > innerWidth + 1).length")
    check(not out, f"{out} labels of the cut are off the screen")
    shot("cut")
    c.eval("__pelagos.closeCut()")
    c.wait("!__pelagos.cut.active")
    # 8. hold the water: dye, larger the longer it is held
    c.eval("__pelagos.line.go(2)")
    c.wait("__pelagos.line.s === 2")
    c.eval("__pelagos.cam.flyTo(0, -140, __pelagos.cam.dist, 0.01)")
    c.eval("T.still()")
    p.touch([[(cx, cy)]] * 90)
    c.wait("__pelagos.dye?.run?.done >= 24")
    check(c.eval("__pelagos.dye.run.km") > 60, "held for a second, the dye is still small")
    soon("!document.getElementById('dye-tag').hidden", "nothing says what became of the dye")
    faults("dye")
    shot("dye")
    press("dye-close")
    soon("!__pelagos.dye.run", "the dye did not wash away")
    # 9. forecast against reference
    c.eval("__pelagos.line.go(0); __pelagos.setSrc('both')")
    soon("!document.getElementById('split').hidden", "no divider")
    shot("compare")
    c.eval("__pelagos.setSrc('pred'); __pelagos.line.go(2)")
    c.wait("__pelagos.line.s === 2")
    # 10. a release from start to result
    c.eval("__pelagos.openLab('ocean')")
    c.wait("__pelagos.sheets.top === 'lab'")
    c.eval("T.still()")
    faults("lab")
    shot("lab")
    c.eval("document.querySelector('#lab-examples button').click()")
    c.wait("__pelagos.lab.run && __pelagos.lab.run.done >= __pelagos.lab.run.total")
    c.eval("T.still()")
    check(c.eval("__pelagos.sheets.snap.lab") == "peek", "the lab did not step aside for the release")
    check("separation" in c.eval("document.getElementById('lab').innerText"), "no separation on the small sheet")
    faults("lab, small")
    time.sleep(1.3)
    q = c.eval("T.to([__pelagos.lab.run.lat, __pelagos.lab.run.lon])")
    top = c.eval("document.getElementById('lab').getBoundingClientRect()[innerWidth > innerHeight ? 'left' : 'top']")
    check(q and (q[0] if side else q[1]) < top, f"the release point {q} is behind the sheet at {top:.0f}")
    shot("release")
    c.eval("document.querySelector('#lab .grab').click()")
    c.eval("T.still()")
    faults("lab, result")
    check(c.eval(above.format("lab-chart", "lab-body")), "the lab's graph is not above its values")
    shot("result")
    c.eval("document.getElementById('lab-close').click()")
    c.eval("T.still()")
    check(not c.eval("__pelagos.sheets.top"), "the lab did not close")
    check(c.eval("__pelagos.gl.getError()") == 0, "GL error")
    bad.extend("exception: " + str(e["params"]["exceptionDetails"].get("exception", {}).get("description"))[:200] for e in c.events if e["method"] == "Runtime.exceptionThrown")
    c.events.clear()
    return bad


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--angle", default="default")
    ap.add_argument("--shots", default=None, help="folder for screenshots")
    ap.add_argument("--only", default=None, help="only screens whose name starts with this, such as 390x844")
    a = ap.parse_args()
    sys.stdout.reconfigure(encoding="utf-8")
    srv, failed = serve(), 0
    with Chrome(a.angle, window=(1000, 1000)) as c:
        for s in SCREENS:
            label = f"{s[0]}x{s[1]} @{s[2]}, text {s[3] * 100 // 16}%"
            if a.only and not label.startswith(a.only):
                continue
            try:
                bad = run(c, f"http://127.0.0.1:{srv.server_port}/", s, a.shots)
            except (RuntimeError, TimeoutError) as e:
                bad = [f"stopped: {e}"]
            failed += bool(bad)
            print(("FAIL  " if bad else "ok    ") + label, flush=True)
            for b in dict.fromkeys(bad):
                print("        " + b, flush=True)
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
