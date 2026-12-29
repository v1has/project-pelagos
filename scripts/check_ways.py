"""No dead ends: press everything that can be pressed, in every scene and on the open Earth, and see that something always follows.

A visitor who wanders off must never stand in a place with no way on. So a hand that cannot be bored takes, in each scene, every button that comes up,
presses the globe here and there, and after each press looks whether
  * the way on stands there, says where it leads, lies free and inside the window;
  * nothing stands still for ever: untouched, a scene says something new, or its way on fills, within LIMIT seconds of the page's own clock;
  * a press on the Earth is answered, by the scene or with what is known of the place;
  * nothing was thrown, and nothing went silently missing.
Then it leaves by every door there is (the way on, "explore", Escape) and must be back on an Earth from which the story goes on.

The page's clock runs FAST times as quick here, so that a quarter of an hour of waiting takes a few minutes. Nothing is said about smoothness.

    python scripts/check_ways.py [--only oil,land] [--size 390x844] [--artifacts DIR] [--port N]
"""
import argparse
import random
import re
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
from chrome import Chrome  # noqa: E402

FAST, LIMIT = 5, 50
SCENES = ["water", "oil", "plastic", "wave", "sea", "land", "roof", "level", "last", "desk"]
CLOCK = """(() => { const k = %d, now = performance.now.bind(performance), raf = requestAnimationFrame.bind(window), later = setTimeout.bind(window), each = setInterval.bind(window);
  performance.now = () => k * now(); window.requestAnimationFrame = (f) => raf((t) => f(k * t)); window.setTimeout = (f, ms = 0, ...a) => later(f, ms / k, ...a); window.setInterval = (f, ms = 0, ...a) => each(f, ms / k, ...a); })()""" % FAST
STATE = r"""(() => { const q = __page.quiet, w = q.world, a = q.act, seen = (b) => { if (b.disabled) return false; const r = b.getBoundingClientRect(), s = getComputedStyle(b); return r.width > 1 && r.height > 1 && s.visibility !== 'hidden' && s.display !== 'none' && +s.opacity > 0.1; };
  const b = w.on_, r = b.getBoundingClientRect(), top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2), acts = [...q.acts.querySelectorAll('button, input')].filter(seen).map((x) => (x.textContent || x.getAttribute('aria-label') || '').trim());
  return { on: q.on, at: w.over ? 'end' : w.at, phase: a?.phase ?? '', title: q.title.textContent, text: q.text.textContent, acts, go: b.textContent, free: w.free, thread: !!w.thread, open: !!q.act || w.over || !!q.tale, now: performance.now() / 1000,
    clear: seen(b) && (top === b || b.contains(top)), inside: r.left >= -1 && r.top >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1, wait: w.wait ? w.wait.left : null, x: w.way().x, point: !document.querySelector('#point').hidden, deaf: !!__pelagos.guest?.solo?.() || !!__pelagos.cam.fly || !!__pelagos.cam.pose || ['', 'coming', 'flying', 'lifting', 'loading'].includes(a?.phase ?? ''), moves: [a?.progress ?? 0, a?.s ?? 0, a?.t ?? 0, a?.hours ?? 0, a?.year ?? 0].join() }; })()"""


class Hand:
    def __init__(self, c, size, seed):
        self.c, self.size, self.bad, self.done, self.trail, self.dice = c, size, [], set(), [], random.Random(seed)

    def state(self):
        """Or, where a button leads to a page of its own (the streets of sea-level/): whether that page has its way back."""
        for _ in range(3):
            try:
                return self.c.eval(STATE)
            except RuntimeError:
                time.sleep(1)
        out = self.c.eval("(() => { const b = document.querySelector('#on:not([hidden]), #back'), r = b?.getBoundingClientRect(); return { page: location.pathname, way: !!r && r.width > 0 && r.bottom <= innerHeight && r.right <= innerWidth && !!b.textContent.trim() }; })()")
        if not out["way"]:
            self.note(f"no way back from {out['page']}")
        return {"on": False, "at": "", "phase": "", "title": "", "text": "", "acts": [], "go": "", "wait": None, "moves": "", "now": 0, "point": False, "deaf": True, "thread": False}

    def note(self, what, s=None):
        line = f"{what} | {(s or {}).get('at', '')} {(s or {}).get('phase', '')} | {(s or {}).get('title', '')!r} | way {(s or {}).get('go', '')!r} | after {' > '.join(self.trail[-4:])}"
        if line.split(" | after")[0] not in {b.split(" | after")[0] for b in self.bad}:
            self.bad.append(line)

    def sign(self, s):
        return re.sub(r"[\d\s.,\u202f]+", "#", f"{s['at']}{s['phase']}{s['title']}")

    def look(self, s):
        """What must hold at any moment."""
        if not s["on"]:
            return
        if not s["go"].strip():
            self.note("the way on says nothing", s)
        if not s["inside"]:
            self.note("the way on lies outside the window", s)
        elif not s["clear"]:
            time.sleep(0.4)
            if not self.state()["clear"]:
                self.note("the way on is covered or hidden", s)

    def press(self, label):
        """A press on a button beside the words; held ones are let go again."""
        return self.c.eval(f"""(() => {{ const b = [...__page.quiet.acts.querySelectorAll('button, input')].find((x) => (x.textContent || x.getAttribute('aria-label') || '').trim() === {label!r}); if (!b) return false;
          if (b.type === 'range') {{ b.value = +b.min + (+b.max - +b.min) * {self.dice.random():.2f}; b.dispatchEvent(new Event('input', {{ bubbles: true }})); return true; }}
          if (b.classList.contains('hold')) {{ b.dispatchEvent(new PointerEvent('pointerdown', {{ bubbles: true, pointerId: 9 }})); setTimeout(() => b.dispatchEvent(new PointerEvent('pointerup', {{ bubbles: true, pointerId: 9 }})), 1500); return true; }} b.click(); return true; }})()""")

    def tap(self):
        """The globe itself, somewhere."""
        w, h = self.size; x, y = w * self.dice.uniform(0.3, 0.8), h * self.dice.uniform(0.2, 0.62)
        self.on = self.c.eval(f"(() => {{ const e = document.elementFromPoint({x:.0f}, {y:.0f}); return e?.id === 'globe' && !!(__pelagos.mats && __pelagos.cam.pick({x:.0f}, {y:.0f}, __pelagos.mats.inv, __pelagos.mats.eye)); }})()")
        for kind in ("mousePressed", "mouseReleased"):
            self.c.call("Input.dispatchMouseEvent", type=kind, x=x, y=y, button="left", clickCount=1)
        return f"globe {x:.0f},{y:.0f}"

    def still(self, s):
        """Untouched: something must come within LIMIT seconds."""
        t0, first = s["now"], (s["title"], s["text"], s["moves"], s["at"], s["phase"])
        while True:
            time.sleep(0.25); n = self.state(); self.look(n)
            if not n["on"] or n["wait"] is not None or (n["title"], n["text"], n["moves"], n["at"], n["phase"]) != first:
                return n
            if n["now"] - t0 > LIMIT:
                self.note(f"nothing follows for {LIMIT} s", n); return n


def scene(hand, name, budget, base):
    """Every button of one scene, and of what they lead to; between them a hand on the globe."""
    c, end = hand.c, time.time() + budget
    def enter():
        c.goto(f"{base}?shore={name}" if name != "water" else base); c.wait("window.__page && document.body.classList.contains('ready')", 40)
        if name == "water":
            c.wait("__page.quiet.world.invited", 25); time.sleep(0.6); c.eval("(document.querySelector('#on').click(), true)")
        c.wait("__page.quiet.on && !!(__page.quiet.act || __page.quiet.tale)", 25); hand.trail = [name]
    enter(); taps = 0; again = 0
    while time.time() < end:
        s = hand.state(); hand.look(s)
        if not s["on"] or (s["at"] != name and not s["thread"]):      # the scene has been left: by itself, or by a button that says so
            if again >= 2:
                break
            again += 1; enter(); continue
        new = [a for a in s["acts"] if a and (hand.sign(s), a) not in hand.done]
        if new:
            a = new[0]; hand.done.add((hand.sign(s), a)); hand.trail.append(a); hand.press(a); time.sleep(0.5); n = hand.state(); hand.look(n)
            if n["on"]:
                hand.still(n)
        elif (hand.sign(s), "globe") not in hand.done and taps < 14:
            hand.done.add((hand.sign(s), "globe")); taps += 1; hand.trail.append(hand.tap()); time.sleep(0.35); n = hand.state(); hand.look(n)
            if hand.on and n["on"] and not s["deaf"] and not n["deaf"] and not n["point"] and (n["title"], n["text"], n["phase"]) == (s["title"], s["text"], s["phase"]):
                hand.note("a press on the Earth is not answered", n)
            hand.still(n)
        else:
            hand.still(s)
            if s["wait"] is not None and not new:      # said and waiting: on
                c.eval("(__page.quiet.world.wait && (__page.quiet.world.wait.left = Math.min(__page.quiet.world.wait.left, 0.6)), true)")


def doors(hand, name, base):
    """Left in the middle by every door, and back."""
    c = hand.c
    for door, js in (("explore", "document.querySelector('#seed').click()"), ("Escape", None)):
        c.goto(f"{base}?shore={name}"); c.wait("__page.quiet.on && __page.quiet.act && __page.quiet.act.phase !== 'coming'", 25); time.sleep(0.8); hand.trail = [name, door]
        if js:
            c.eval(f"({js}, true)")
        else:
            for kind in ("keyDown", "keyUp"):
                c.call("Input.dispatchKeyEvent", type=kind, key="Escape", code="Escape", windowsVirtualKeyCode=27)
        time.sleep(1.2); s = c.eval("(() => { const b = document.querySelector('#on'), r = b.getBoundingClientRect(); return { label: b.textContent, ok: r.width > 0 && r.bottom <= innerHeight + 1 && r.right <= innerWidth + 1 && getComputedStyle(b).visibility !== 'hidden', desk: !__page.quiet.on }; })()")
        if not s["desk"] or not s["ok"] or not s["label"].strip():
            hand.note(f"left by {door}, and no way back ({s})"); continue
        c.eval("(document.querySelector('#on').click(), true)")
        try:
            c.wait("__page.quiet.on && !!(__page.quiet.act || __page.quiet.tale)", 20)
        except TimeoutError:
            hand.note(f"left by {door}: {s['label']!r} leads nowhere", hand.state()); continue
        hand.look(hand.state())


DESK = r"""(() => { const seen = (b) => { if (b.disabled) return false; const r = b.getBoundingClientRect(), s = getComputedStyle(b); if (!(r.width > 1 && r.height > 1 && s.visibility !== 'hidden')) return false; const x = r.left + r.width / 2, y = r.top + r.height / 2; if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) return false; const t = document.elementFromPoint(x, y); return t === b || b.contains(t); };
  const p = window.__page, on = document.querySelector('#on'); return { on: p.quiet.on, way: seen(on), label: on.textContent, list: [...document.querySelectorAll('button, a[href]')].map((b, i) => [i, (b.closest('[id]')?.id || '') + ': ' + (b.textContent.trim() || b.getAttribute('aria-label') || b.title || b.id).slice(0, 40), seen(b)]).filter((q) => q[2]).map((q) => q.slice(0, 2)) }; })()"""


def desk(hand, budget, base):
    """The open Earth with all its instruments: a hand that presses whatever it has not pressed yet, up to four deep, and must always come back out with Escape or a button that says so."""
    c, end = hand.c, time.time() + budget
    def fresh():
        c.goto(f"{base}?desk"); c.wait("window.__page && document.body.classList.contains('ready') && !__pelagos.cam.fly", 30); time.sleep(0.5); hand.trail = ["the open Earth"]
    def out():
        """Out again: at most four times Escape, or a button that closes."""
        for i in range(5):
            s = c.eval(DESK)
            if s["way"] or s["on"]:
                return True
            shut = next((k for k, t in s["list"] if re.search(r": (×|leave|back to the globe|close|done|sounding line|Sounding line)$", t)), None)
            if i % 2 and shut is not None:
                c.eval(f"(document.querySelectorAll('button, a[href]')[{shut}].click(), true)")
            else:
                for kind in ("keyDown", "keyUp"):
                    c.call("Input.dispatchKeyEvent", type=kind, key="Escape", code="Escape", windowsVirtualKeyCode=27)
            time.sleep(0.5)
        return False
    fresh()
    while time.time() < end:
        for _ in range(4):
            try:
                s = c.eval(DESK)
            except RuntimeError:
                break
            if s["on"] or not s["list"]:
                break
            new = [q for q in s["list"] if q[1] not in hand.done and not q[1].startswith("on:")]
            if not new:
                break
            i, label = hand.dice.choice(new); hand.done.add(label); hand.trail.append(label); c.eval(f"(document.querySelectorAll('button, a[href]')[{i}].click(), true)"); time.sleep(0.45)
        try:
            n = c.eval(DESK)
        except RuntimeError:
            fresh(); continue
        if not n["on"] and not n["way"] and not any(re.search(r": (×|leave|back to the globe|close|done|sounding line|Sounding line)$", t) for _, t in n["list"]):
            hand.note("on the open Earth: neither the story nor a way out is in sight", {"title": ", ".join(t for _, t in n["list"][:8])})
        if n["on"] or not out():
            if not n["on"]:
                hand.note("on the open Earth: no way out", {"title": ", ".join(t for _, t in n["list"][:8])})
            fresh()
        hand.trail = hand.trail[-3:]


def main() -> int:
    ap = argparse.ArgumentParser(); ap.add_argument("--only", default=""); ap.add_argument("--size", default="1440x900"); ap.add_argument("--artifacts", type=Path, default=ROOT / "artifacts"); ap.add_argument("--port", type=int, default=0); ap.add_argument("--budget", type=float, default=45); ap.add_argument("--seed", type=int, default=1); ap.add_argument("-v", action="store_true"); a = ap.parse_args()
    sys.stdout.reconfigure(encoding="utf-8"); w, h = map(int, a.size.split("x")); touch = w < 768; server = None; t0 = time.time()
    if a.port:
        base = f"http://127.0.0.1:{a.port}/"
    else:
        from check_shores import serve
        server = serve(a.artifacts); base = f"http://127.0.0.1:{server.server_port}/"
    failed = 0
    try:
        for name in (a.only.split(",") if a.only else SCENES):
            with Chrome() as c:
                c.call("Emulation.setDeviceMetricsOverride", width=w, height=h, deviceScaleFactor=1, mobile=touch); c.call("Emulation.setTouchEmulationEnabled", enabled=touch, maxTouchPoints=5); c.call("Page.addScriptToEvaluateOnNewDocument", source=CLOCK)
                hand = Hand(c, (w, h), a.seed)
                try:
                    if name == "desk":
                        desk(hand, a.budget, base)
                    else:
                        scene(hand, name, a.budget, base)
                    if name not in ("water", "desk"):
                        doors(hand, name, base)
                except (TimeoutError, RuntimeError) as e:
                    hand.note(f"stopped: {str(e)[:160]}")
                for e in c.events:
                    if e["method"] == "Runtime.exceptionThrown":
                        hand.note("thrown: " + str(e["params"]["exceptionDetails"].get("exception", {}).get("description"))[:300])
                print(f"{'FAIL' if hand.bad else 'ok  '} {a.size} {name}: {len(hand.done)} different presses, {time.time() - t0:.0f} s", flush=True); failed += bool(hand.bad)
                for b in hand.bad:
                    print("     ", b)
                if a.v:
                    for d in sorted(hand.done):
                        print("       .", d)
    finally:
        if server:
            server.shutdown()
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
