"""Walk through the scenes of the world as a visitor does, with real mouse and touch events; and through the world itself, hands off and hands on.

    python scripts/check_shores.py [--only 390x844] [--story wave|oil|sea|land|roof|level|world|way|thread|travel|travel2] [--shots folder]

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

PARTS = ["#mast", "#seed", "#said", "#line", "#trip", "#on", "#marks .town:not(.off)", "#level .tick", "#from"]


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
        for i in range(12):         # a word may still be on its way
            try:
                at = self.v.button(name)
                break
            except TimeoutError:
                if i == 11:
                    raise
                time.sleep(0.3)
        self.v.press(*at)
        time.sleep(0.15)

    def at(self, lat, lon):
        self.v.press(*self.c.eval(f"__pelagos.locate({lat}, {lon})"))
        time.sleep(0.3)

    def phase(self, *names, wait=20):
        self.c.wait(f"{list(names)}.includes(__page.quiet.act?.phase)", wait)

    def rest(self, wait=8):
        self.c.wait("!__pelagos.cam.fly", wait)

    def free(self):
        """Out of everything: the instruments stand around the whole Earth again."""
        self.c.wait("!__page.quiet.act && !__page.quiet.on && __page.fold.u === 1 && !__pelagos.cam.fly", 15); time.sleep(0.4)

    def begin(self, story):
        self.c.goto(f"{self.url}?shore={story}")
        self.c.wait(f"window.__page?.quiet.act?.name === '{story}' && !['', 'coming'].includes(__page.quiet.act.phase)", 25)

    def wave(self):
        self.begin("wave"); self.phase("lifting", "running", wait=6); self.look("begins", "jumps up"); self.phase("running"); time.sleep(3); self.look("running"); self.c.wait("/How far will it be/.test(document.querySelector('#said').textContent)", 40); self.look("asks", "Put a finger"); self.rest()
        self.at(20, -170); self.look("guess", "in ten hours")
        jump = "(async () => {{ const a = __page.quiet.act; while (a.wave.t < {0} * 3600) {{ a.wave.run(40); await new Promise(requestAnimationFrame); }} return true; }})()"
        self.c.eval(jump.format(9.9)); self.phase("judged", "asked", wait=10); self.look("judged", "km"); self.press("go on")
        self.c.eval(jump.format(23.9)); self.phase("after", wait=12); self.rest(); self.look("after", "everywhere alike"); self.press("what drew them?"); self.look("floor", "bends light")
        self.v.press(*self.c.eval("(() => { const b = __page.quiet.act.buoys.find(b => { const p = __pelagos.locate(...b.at); return p && document.elementFromPoint(...p)?.id === 'globe'; }); return __pelagos.locate(...b.at); })()"))
        self.look("buoy", "extra water"); self.press("the whole wave"); self.press("shake the floor somewhere else"); time.sleep(1); self.rest(); self.look("elsewhere")

    def to(self, s, field="s"):
        """Further on in a scene, without waiting for it."""
        self.c.eval(f"(() => {{ const a = __page.quiet.act; __page.quiet.world.wait = null; a.{field} = {s}; return true; }})()"); time.sleep(0.9)

    def oil(self):
        self.begin("oil"); self.phase("summer"); self.look("begun", "20 April 2010")
        for s, name, words in ((21, "slick", "satellites"), (41, "shut", "Closed"), (53, "shore", "It reaches the land"), (67, "life", "each light is an animal")):
            self.to(s); self.look(name, words)
        self.to(90); self.phase("counted"); self.rest(); self.look("counted", "dead birds"); self.press("and the turtles?"); self.look("turtles", "turtles were found")
        self.c.eval("(__page.quiet.act.here(), true)"); self.phase("landed", wait=40); self.rest(); time.sleep(0.6); self.rest(); self.look("landed")
        self.c.eval("(__page.quiet.world.wait?.then(), true)"); self.phase("month", wait=40); time.sleep(0.3); self.rest(); self.look("month", "out of")
        self.press("from anywhere else"); self.phase("anywhere"); self.rest(); time.sleep(0.4); self.at(27.0, -90.5); self.phase("running", "landed", wait=30); self.phase("landed", wait=30); self.rest(); self.look("elsewhere")

    def fate(self):
        """Where the oil went: the sea cut open, the wind in the visitor's hand, the North Sea, and on to the 72 hours, always by the one button."""
        act = "__page.quiet.act"; self.begin("oil"); self.phase("summer"); self.to(90); self.phase("counted"); self.rest(); self.leads("counted", "where did the oil go?"); self.press("where did the oil go?"); self.c.wait(f"{act}.phase === 'below' && {act}.deep?.solo", 20)
        for s, name, words in ((1, "above", "lost sight of it"), (15, "calm", "they nearly agree"), (36, "two", "64 of 100 parts"), (40, "which", "cannot say which"), (52, "fuel", "85 of 100 parts, or 9"), (64, "whom", "birds and turtles"), (77, "choose", "chemicals")):
            self.c.eval(f"({act}.deep.s = {s}, true)"); time.sleep(1.2); self.look(name, words)
        self.leads("below", "does it have to be so?"); self.c.eval(f"({act}.deep.s = {act}.deep.long - 0.1, true)"); self.c.wait(f"{act}.deep.over", 5); time.sleep(0.4); self.look("yours", "fresh breeze"); self.press("heavy"); time.sleep(0.3); self.look("heavy", "are afloat"); self.press("light oil"); time.sleep(0.3); self.look("light", "58 of 100 parts are afloat")
        self.v.press(*self.c.eval("(() => { const r = document.querySelector('.blow input').getBoundingClientRect(); return [r.right - 3, r.y + r.height / 2]; })()")); time.sleep(1.5); self.look("strong", "3 of 100 parts are missing")
        if self.c.eval(f"{act}.deep.mine.wind") != 12:
            self.bad.append("the wind does not follow the hand")
        self.press("does it have to be so?"); self.phase("less"); time.sleep(3); self.look("less", "twenty times as much"); self.press("has anybody tried a spill?"); self.c.wait(f"{act}.phase === 'tried' && {act}.deep.s > 0", 12)
        for s, name, words in ((8, "poured", "on purpose"), (22, "seen", "The oil drifts south"), (33, "blind", "no picture"), (42, "back", "turned round"), (57, "models", "OpenOil also lets waves")):
            self.c.eval(f"({act}.deep.s = {s}, true)"); time.sleep(1); self.look(name, words)
        self.c.eval(f"({act}.deep.s = {act}.deep.long - 0.1, true)"); self.c.wait(f"{act}.deep.over", 5); time.sleep(0.4); self.look("missed", "would have been closer"); self.leads("tried", "where would it go now?"); self.press("where would it go now?"); self.c.wait(f"{act}.deep === null && ['loading', 'running'].includes({act}.phase)", 10)

    def sea(self):
        self.begin("sea"); self.phase("years"); time.sleep(3); self.look("years", "gauge"); self.to(2022.5, "year"); self.phase("all"); time.sleep(1); self.rest(12); self.look("all", "the sea has risen")
        self.v.press(*self.c.eval("(() => { const b = __page.quiet.act.d.find(b => { const p = __pelagos.locate(...b.at); return p && document.elementFromPoint(...p)?.id === 'globe'; }); return __pelagos.locate(...b.at); })()"))
        self.look("one", "mm a year"); self.press("all gauges"); time.sleep(0.4); self.press("stand in a street"); self.phase("towns"); self.rest(); time.sleep(0.4); self.rest(); self.look("towns", "Five streets")
        self.press("all gauges"); time.sleep(0.4); self.c.eval("(__page.quiet.world.wait.then(), true)"); self.phase("ice"); self.c.wait("__page.quiet.act.cold > 12", 20); self.look("ice", "eight kilometres"); self.c.eval("(__page.quiet.act.towns(), true)"); time.sleep(2.4); self.rest()
        self.press("Miami"); self.c.wait("location.search === '?at=miami' && window.__room?.W && document.body.classList.contains('ready')", 15)

    def land(self):
        for city, steps in {"amsterdam": ((3, "Every light"), (17, "lower than the sea"), (25, "dry because")), "jakarta": ((9, "sinking"), (26, "wall")), "shanghai": ((10, "bowl"), (20, "stopped")),
                            "venice": ((12, "Each flash"), (20, "out at sea"), (24.5, "stays outside")), "mumbai": ((14, "seven islands"),), "new-york": ((14, "half a metre"), (24, "a step"))}.items():
            self.c.goto(f"{self.url}?shore=land&city={city}"); self.c.wait(f"window.__page?.quiet.act?.phase === 'city' && !!__page.quiet.act.city", 25)
            for s, words in steps:
                self.to(s); self.look(f"{city}-{s}", words)

    def plastic(self):
        """Every beat with its words, a place asked, another wind, and plastic from the visitor's own place."""
        act = "__page.quiet.act"; self.begin("plastic"); self.phase("story")
        for s, name, words in ((5, "lego", "nearly five million"), (15, "five", "Five things"), (28, "matter", "What it is made of"), (40, "mouths", "brings plastic"), (47, "week", "two and a half Eiffel Towers"), (62, "stack", "five times Mount Everest"), (76, "january", "January"), (87, "july", "turned"), (100, "gather", "no island"), (114, "nets", "who has looked"), (128, "calm", "A net takes"), (138, "wind", "misses nine of ten"), (151, "grown", "algae"), (164, "asnow", "By 2050"), (172.5, "sea", "Clean only the open sea?"), (182, "less", "where it begins"), (194, "bags", "It has begun")):
            self.to(s); time.sleep(0.9); self.look(name, words)
        self.c.eval(f"({act}._back(0), true)"); self.leads("plastic-things", "where does it come from?"); self.press("where does it come from?"); self.leads("plastic-from", "where does it go?"); self.press("where does it go?"); self.leads("plastic-where", "and beneath?"); self.press("and beneath?"); self.leads("plastic-beneath", "what would change it?"); self.press("what would change it?"); time.sleep(0.4); self.leads("plastic-source", "next: a wave")
        self.to(112); self.c.wait("!__pelagos.cam.fly", 8); self.at(20, -60); self.look("asked", "has looked."); self.c.eval(f"({act}._back(196), true)"); self.c.wait(f"{act}.over", 6); time.sleep(0.4); self.press("another wind"); time.sleep(0.6); self.look("net", "of 100 pieces")
        self.c.eval(f"({act}._pick(), true)"); time.sleep(0.5); self.rest(); self.look("from", "A hundred pieces of plastic"); self.at(24, -40); self.c.wait(f"{act}.hours >= 120", 40); self.look("parted", "After five days")

    def last(self):
        """The end, a place asked who measured there, and the Earth left open."""
        act = "__page.quiet.act"; self.begin("last")
        for s, name, words in ((4, "ask", "How much do we really know"), (15, "seen", "the whole Earth"), (28, "watched", "ten centimetres"), (41, "moves", "was computed"), (55, "points", "tide gauges"), (70, "deep", "sea floor"), (87, "one", "ozone")):
            self.to(s); time.sleep(1.6); self.look(name, words)
        self.c.eval(f"({act}.seek(0.58), true)"); self.c.wait(f"!__pelagos.cam.fly && {act}.places.length > 2000", 10); time.sleep(0.5)
        self.v.press(*self.c.eval(f"(() => {{ for (const p of {act}.places) {{ const q = __pelagos.locate(...p.at); if (q && document.elementFromPoint(...q)?.id === 'globe') return q; }} }})()")); time.sleep(0.4); self.look("who")
        if not self.c.eval(f"{act}.asked > 0"):
            self.bad.append("a point pressed did not answer")
        self.c.eval("(__page.quiet.world.end(), true)"); time.sleep(1.5); self.look("end", "Enough to act on"); self.leads("after", "explore the Earth"); self.press("explore the Earth"); self.free()

    def roof(self):
        self.begin("roof"); self.c.wait("__pelagos.tilt?.x > 0.95", 12)
        for s, words in ((4, "Ganges"), (16, "stands up"), (24, "sea floor"), (31, "Lhasa")):
            self.to(s); time.sleep(0.8); self.look(f"{s}", words)

    def level(self):
        self.begin("level")
        for s, words in ((12, "The last ice age"), (27, "If all the ice"), (45, "no such water")):
            self.to(s); time.sleep(0.8); self.look(f"{s}", words)
        self.v.press(*self.c.eval("(() => { const b = [...document.querySelectorAll('#level .tick')].find(b => b.textContent === '1 000 m').getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; })()")); time.sleep(2.5)
        self.look("by-hand", "no such water"); m = self.c.eval("__pelagos.S.flood")
        if not 900 < m < 1100:
            self.bad.append(f"a press on 1 000 m brought the sea to {m} m")

    def world(self):
        """The Earth, free; the light goes down and the story offers itself. Once taken it runs by itself; then a hand pauses, leaves, wanders and comes back."""
        c = self.c; c.goto(self.url); c.wait("window.__page && __pelagos.src.ocean?.shown && document.body.classList.contains('ready')"); time.sleep(0.5); self.look("arrival")
        c.wait("__page.fold.u > 0.4 && __page.fold.u < 0.9", 10); self.look("unfolding"); c.wait("__page.quiet.world.invited", 10); time.sleep(1.4); middle = c.eval("(() => { const r = document.querySelector('#on').getBoundingClientRect(), a = document.querySelector('#ask').getBoundingClientRect(); return [Math.abs(r.x + r.width / 2 - innerWidth / 2), r.x, innerWidth - r.right, a.top - r.bottom, innerHeight - a.bottom]; })()")
        if middle[0] > 3 or min(middle[1:]) < 4:
            self.bad.append(f"the story does not offer itself in the middle: {middle}")
        if self.shots:
            (self.shots / f"{self.tag}-invited.jpg").write_bytes(base64.b64decode(c.call("Page.captureScreenshot", format="jpeg", quality=80)["data"]))
        self.press("look around first"); time.sleep(1.4); self.leads("free", "begin the story"); c.eval("(__page.quiet.world.idle = 60, true)"); time.sleep(0.6)
        if c.eval("__page.quiet.on || __page.fold.u < 1"):
            self.bad.append("the free Earth did not stay free")
        self.press("begin the story"); c.wait("__page.quiet.asking && !__pelagos.cam.fly && !!__page.quiet.world.wait", 10); time.sleep(0.4); self.look("asked", "Let a drop of dye fall"); self.at(31, -77.5); c.wait("!!__page.quiet.tale", 10); c.wait("__page.quiet.tale?.told && !__pelagos.cam.fly", 25); time.sleep(0.8); self.look("found")
        c.eval("(__page.quiet.world.wait.left = 0.1, __page.quiet.world.idle = 60, true)"); c.wait("__page.quiet.beneath?.on && !!__page.quiet.world.wait && !__pelagos.tilt?.moving", 25); time.sleep(0.5); self.look("beneath-by-itself", "press and hold")
        c.eval("(__page.quiet.world.wait.left = 0.1, true)"); c.wait("__pelagos.afloat?.facts()?.hours > 20", 25); time.sleep(0.2); self.look("oil-by-itself", "the wind")
        c.wait("__pelagos.afloat?.facts()?.hours > 70", 40); time.sleep(0.3)
        if not c.eval("!!__page.quiet.world.wait && !__page.quiet.act"):
            self.bad.append("the oil had no time to end")
        self.v.press(*c.eval("(() => { const b = document.querySelector('#hold').getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; })()")); c.eval("(__page.quiet.world.wait.left = 0.1, true)"); time.sleep(1.2)
        if c.eval("!!__page.quiet.act || !__page.quiet.world.paused"):
            self.bad.append("it went on although it was paused")
        self.v.press(*c.eval("(() => { const b = document.querySelector('#hold').getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; })()")); c.eval("(__page.quiet.world.wait && (__page.quiet.world.wait.left = 0.1), true)"); c.wait("__page.quiet.act?.name === 'oil'", 15); self.phase("summer")
        if self.v.touch:
            self.press("explore")
        else:                       # drawn back until the whole Earth is in the window, the scene lets go
            c.wait("!__pelagos.cam.fly", 10)
            for _ in range(60):
                c.call("Input.dispatchMouseEvent", type="mouseWheel", x=900, y=400, deltaX=0, deltaY=240)
                time.sleep(0.06)
                if c.eval("!__page.quiet.act"):
                    break
        self.free(); time.sleep(1); self.look("wandering")
        light = c.eval("(() => { const b = [...document.querySelectorAll('#names .tag.live')].find(b => /a city by the sea|an oil spill|a wave|the highest land/.test(b.textContent)); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()")
        if light:
            self.v.press(*light)
        elif not self.v.touch:
            self.bad.append("no place on the Earth can be entered")
        if light:
            c.wait("!!__page.quiet.act && !['', 'coming', 'flying'].includes(__page.quiet.act.phase)", 25); time.sleep(0.5); self.look("place"); self.press("explore"); self.free()
        self.leads("open", "back to the story"); c.eval("(__page.quiet.world.idle = 27, true)"); time.sleep(0.6)
        if c.eval("__page.quiet.on"):
            self.bad.append("who had left the story was pulled back into it")
        self.press("back to the story"); c.wait("!!__page.quiet.act", 10)

    def on(self):
        """The one button that leads on: it must be there, inside the window, and say something. What it says."""
        time.sleep(0.2); t = self.c.eval("(() => { const b = document.querySelector('#on'), r = b.getBoundingClientRect(); return !b.hidden && r.width && r.right <= innerWidth && r.bottom <= innerHeight ? b.textContent : ''; })()")
        if not t:
            self.bad.append(f"no way on; it says {self.c.eval(SAID)[:80]!r}")
        return t

    def leads(self, name, want):
        got = self.on(); self.look(name)
        if got != want:
            self.bad.append(f"{name}: the way on says {got!r}, not {want!r}")

    def waits(self, name, yes=True):
        """Left alone, it must go on from here; or, while something the visitor asked for is running, must not."""
        if self.c.eval("!!__page.quiet.world.wait") != yes:
            self.bad.append(f"{name}: {'nothing will ever follow' if yes else 'the story would cut this off'}")

    def way(self):
        """Every place where somebody might stand and not know what to press."""
        c = self.c; act = "__page.quiet.act"; again = "(async () => {{ const a = __page.quiet.act; while (a.wave.t < {0} * 3600) {{ a.wave.run(40); await new Promise(requestAnimationFrame); }} return true; }})()"
        self.begin("wave"); self.phase("running"); self.leads("wave-runs", "next: the sea itself")
        c.eval(again.format(23.9)); self.phase("after", wait=12); self.rest(); self.leads("wave-after", "what drew them?"); self.press("what drew them?"); self.leads("wave-floor", "next: the sea itself"); self.press("shake the floor somewhere else"); self.waits("where else?"); time.sleep(0.5); self.rest(); self.at(5, -160); self.phase("lifting", "running"); self.waits("a wave of one's own", False)
        self.press("next: the sea itself"); c.wait(f"{act}?.name === 'sea' && {act}.phase === 'years'", 25); self.leads("sea-runs", "to today"); self.press("to today"); self.phase("all"); self.waits("the gauges"); self.leads("sea-all", "how much ice is that?"); self.press("how much ice is that?"); self.phase("ice"); self.waits("the ice"); self.leads("sea-ice", "next: cities by the sea")
        self.begin("oil"); self.phase("summer"); self.leads("oil-runs", "what was found"); self.press("what was found"); self.phase("counted"); self.leads("oil-counted", "where did the oil go?")
        c.eval(f"({act}.anywhere(), true)"); self.waits("from where?"); self.leads("oil-anywhere", "next: what does not go away"); c.eval(f"({act}.pour([60, 90]), true)"); c.wait(f"{act}.phase === 'anywhere'", 30); time.sleep(0.2); self.waits("no data here")

    def thread(self):
        """A city left, a detour to another, the instruments and back, a street and back: the story knows where it was."""
        c = self.c; act = "__page.quiet.act"
        c.goto(f"{self.url}?shore=land&city=amsterdam"); self.phase("city"); self.leads("city", "next: Jakarta"); self.press("explore"); self.free(); self.leads("left", "back to the story")
        c.eval("(__page.into('land', 'venice'), true)"); self.phase("city", wait=25); self.leads("detour", "back to the Earth"); self.press("back to the Earth"); self.free(); self.press("back to the story"); c.wait(f"{act}?.k === 0 && {act}.phase === 'city'", 25)
        c.eval(f"({act}.s = 0.8 * {act}.long, true)"); time.sleep(0.3)      # nearly all has been said: then it is the next city's turn
        self.press("explore"); self.free(); self.leads("back-from-desk", "back to the story"); self.press("back to the story"); c.wait(f"{act}?.k === 1 && {act}.phase === 'city'", 25)
        # Down into a street and back into the story.
        c.goto(f"{self.url}?shore=land&city=new-york"); self.phase("city"); c.eval("(['jakarta', 'shanghai', 'venice'].forEach((x) => __page.quiet.been.add(x)), true)"); self.to(20); self.press("stand in a street"); room = "location.pathname.endsWith('/sea-level/') && window.__room?.W && document.body.classList.contains('ready')"
        c.wait(room, 20); time.sleep(0.5); self.bad += [f"street: {f}" for f in c.eval(f"{FAULTS}({['#mast', '#ways button', '#towns button', '#left-out', '#said', '#from', '#on']})")]
        self.press("next: the highest land"); c.wait(f"window.__page && {act}?.name === 'roof'", 25)
        if not c.eval("__page.quiet.world.seen.has('land')"):
            self.bad.append("coming back from the street the story had forgotten where it was")

    def travel(self):
        """The journey as far as the forecast: at every place nobody does anything, and is shown; only a raft is pressed."""
        self._journey(0, 4)

    def travel2(self):
        """The rest of it, with the clock running faster; left in the middle, taken up again, and to its end."""
        self._journey(4, 8)

    def _journey(self, first, last):
        c = self.c; act = "__page.quiet.act"; at = f"{act}.station.id"
        c.goto(f"{self.url}?shore=travel&at={first + 1}"); c.wait(f"window.__page && {act}?.name === 'travel' && {act}.phase === 'ask'", 25); said = c.eval("window.__page.quiet.act.marks.length")
        if said != 8:
            self.bad.append(f"{said} places")
        if first:
            c.eval(f"(['fast', 'hill', 'rafts', 'storm'].forEach((x) => {act}.done.add(x)), true)")
        for i, (name, next_) in enumerate((("fast", "the hill in the sea"), ("hill", "the rafts"), ("rafts", "North Atlantic"), ("storm", "Mid-Atlantic Ridge"), ("ridge", "Agulhas Current"), ("dye", "Indian Ocean low"), ("low", "Mariana Trench"), ("deep", None))[first:last], first):
            c.wait(f"{at} === '{name}' && !['coming', 'broken'].includes({act}.phase) && !!__page.quiet.world.wait && !__pelagos.cam.fly", 30); c.eval("(__pelagos.src.ocean?.shown, true)"); time.sleep(0.8); self.look(f"{i + 1}-asks", "")
            if name == "rafts":      # somebody presses a raft: that one is the guess
                self.press("raft A")
            else:
                self.on(); c.eval("(__page.quiet.world.wait.left = 0.1, true)")
            if name in ("rafts", "dye"):
                c.wait(f"{act}.phase === 'running' && __pelagos.S.playing", 20); c.eval("(__pelagos.S.speed = 30, true)")
            c.wait(f"{act}.done.has('{name}') && !!__page.quiet.world.wait && ({act}.station.lead ?? 1) >= 1 || {act}.phase === 'broken'", 60); self.rest(); time.sleep(0.5); self.look(f"{i + 1}-shown")
            if c.eval(f"{act}.phase") == "broken":
                self.bad.append(f"{name}: its data did not come")
            if name == "rafts":
                self.press("could one have known?"); c.wait(f"{act}.phase === 'map'", 5); time.sleep(0.6); self.look("3-map", "Bright water")
            if name == "dye":
                self.press("explore"); self.free(); c.eval("(__page.into('travel'), true)"); c.wait(f"{act}?.name === 'travel' && {at} === 'low'", 25); continue
            if next_:
                self.leads(f"{i + 1}-on", f"next: {next_}"); self.press(f"next: {next_}")
        if last < 8:
            return
        self.press("arrive"); self.phase("arrived"); self.rest(); self.leads("arrived", "explore the Earth"); self.press("explore the Earth"); self.free()


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--angle", default="default"); ap.add_argument("--artifacts", type=Path, default=ROOT / "artifacts"); ap.add_argument("--only", default=""); ap.add_argument("--story", default=""); ap.add_argument("--shots", type=Path, default=None)
    a = ap.parse_args(); sys.stdout.reconfigure(encoding="utf-8"); srv, wrong = serve(a.artifacts), 0
    for w, h, touch in SCREENS:
        if not f"{w}x{h}".startswith(a.only):
            continue
        with Chrome(a.angle) as c:
            c.call("Emulation.setDeviceMetricsOverride", width=w, height=h, deviceScaleFactor=2 if touch else 1, mobile=touch); c.call("Emulation.setTouchEmulationEnabled", enabled=touch, maxTouchPoints=5)
            for story in ("world", "way", "thread", "travel", "travel2", "wave", "oil", "fate", "plastic", "last", "sea", "land", "roof", "level"):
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
