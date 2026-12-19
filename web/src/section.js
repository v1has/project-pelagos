// Section: an instrument, opened from the observatory and closed back into it. The globe keeps a part of
// the window, the rest is chart paper on which every quantity along one great circle is laid out
// (track.js, chart.js). Both show the same line, the same place on it and the same moment.
//
// Coming in, the line itself makes the way: it leaves the globe, straightens, and becomes the upper
// edge of the chart. What the visitor had on the globe before is put back on leaving.
import { SHAPES, remarks } from "./scene.js";
import { el, setChildren } from "./ui.js";
import { button, setText, askLine } from "./parts.js";
import { n0 } from "./stops.js";
import { fmtLat, fmtLon } from "./geo.js";
import { Track, SECTIONS } from "./track.js";
import { Chart } from "./chart.js";

const MAGENTA = "#f2559b", clamp = (x, a, b) => Math.min(b, Math.max(a, x)), smooth = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
let share = 0.47;                       // of the window's width that the globe has; kept for the next time

// o: {id} a section of track.js, {from, to}, {through: [lat, lon]}, or nothing.
export function openSection(page, host, o = {}) {
  const { core } = page, { S, cam } = core, restore = core.remember(), tape = () => page.phone() && innerHeight > innerWidth, land = () => page.phone() && innerWidth > innerHeight, off = [];
  const on = (name, f) => { const g = (...a) => { if (page.section === me) f(...a); }; core.on(name, g); off.push(g); };
  let now = null, fly = 0, way = 1, sinking = null, seenT = null, full = false;
  page.leaveAll(); core.washDye(); core.setPicked(null); const turn = S.turn; S.turn = false; core.turning(); S.reading = true;      // the Earth holds still under the line

  // ---------------------------------------------------------------- the paper
  const title = el("h2"), note = el("p", { class: "s-note" }), length = el("span", { class: "s-length" }), box = el("div", { id: "chart" }), tall = el("div", { class: "s-adjust" });
  const names = SECTIONS.map((p) => button(p.name, () => choose(p), { "aria-pressed": "false" })), list = el("nav", { class: "s-names", "aria-label": "sections" }, names);
  const pick = el("select", { class: "s-pick", "aria-label": "section" }, SECTIONS.map((p) => el("option", { value: p.id }, p.name)), el("option", { value: "own" }, "your own line"));
  pick.addEventListener("change", () => { const p = SECTIONS.find((x) => x.id === pick.value); if (p) choose(p); else draw(); });
  const csv = button("copy as CSV", (e) => { const b = e.currentTarget, t = "copy as CSV"; navigator.clipboard.writeText(track.csv()).then(() => setText(b, "copied"), () => setText(b, "the browser refused")); setTimeout(() => setText(b, t), 1600); });
  const cut = button("cut the Earth open here", () => (core.cut?.active ? core.closeCut() : core.openCut(track.from, track.to))), scale = button("true scale", () => core.cut.toScale(core.cut.goal === 1 ? core.cut.most : 1), { hidden: "" });
  const draw = () => { page.sheet?.(false); askLine(core, "Pull a new line across the Earth, or press where it begins and where it ends.", (a, b) => { now = null; lay(a, b); chart.resize(); }); words(); };
  const to = el("span"), nextB = button("", () => choose(following()), { class: "s-next" }); setChildren(nextB, "next", to);
  const following = () => SECTIONS[(SECTIONS.indexOf(now) + 1) % SECTIONS.length];      // after one's own line: the first
  const grip = el("div", { class: "s-grip", role: "slider", tabindex: "0", "aria-label": "how much of the window the globe has", "aria-valuemin": "34", "aria-valuemax": "66" }, el("i"));
  const leaveB = button("back to the globe", () => leave(), { class: "s-leave" });
  setChildren(host, grip, el("header", null, el("div", { class: "s-top" }, title, leaveB), el("div", { class: "s-row" }, pick, length, nextB), note, list), box, el("footer", null, tall, el("div", { class: "s-acts" }, button("draw your own line", draw), cut, scale, csv)));
  const track = new Track(core), chart = new Chart(core, box, track, { phone: tape, onMove: () => { if (tape()) follow = 1; if (core.cut?.active) core.cut.probe = track.s; } });
  let follow = 0;

  // ---------------------------------------------------------------- how the window is divided
  const edge = () => Math.round(innerWidth * share);
  function room() {
    if (tape()) { const top = innerHeight - host.offsetHeight; return { x: 12, y: 10, w: innerWidth - 24, h: Math.max(120, top - 20) }; }
    const x = edge(); return { x: 24, y: 40, w: x - 48, h: innerHeight - (land() ? 80 : 190) };
  }
  function divide(x) { share = clamp(x, land() ? 0.4 : 0.34, 0.66); place(); page.layout(); chart.resize(); }
  function place() { host.style.setProperty("--edge", `${edge()}px`); grip.setAttribute("aria-valuenow", `${Math.round(100 * share)}`); }
  grip.addEventListener("pointerdown", (e) => { e.preventDefault(); grip.setPointerCapture(e.pointerId); grip.focus({ preventScroll: true }); }); grip.addEventListener("pointermove", (e) => { if (e.buttons) divide(e.clientX / innerWidth); });
  grip.addEventListener("keydown", (e) => { const d = { ArrowLeft: -0.02, ArrowRight: 0.02 }[e.key]; if (d) { divide(share + d); e.preventDefault(); e.stopPropagation(); } });
  grip.addEventListener("dblclick", () => divide(0.47));

  // ---------------------------------------------------------------- the line
  // See all of it, from right above its middle, as near as it allows.
  function frameIt() { const m = track.here(0.5), r = room(), k = clamp(Math.sin(Math.min(1.5, track.km / 6371 / 2)), 0.05, 1); core.travel(m, { dist: Math.min(core.fitted, 1 + (0.86 * innerHeight / Math.min(r.w, r.h) > 1 ? 1 : 1) * Math.max(0.3, 3.6 * k)) }); }
  function lay(from, to, { go = true } = {}) { track.set(from, to); if (go) frameIt(); if (core.cut?.active) core.closeCut(); chart.draw(); chart.hang(); words(); }
  function choose(p) { now = p; track.s = 0.5; core.setPicked(null); if (core.cut?.active) core.closeCut(); core.setScene(p.scene, { fresh: true }); lay(p.from, p.to); chart.resize(); }
  const press = cam.onPress, endAt = (x, y, reach) => [track.from, track.to].findIndex((q) => { const p = q && core.locate(...q); return p && Math.hypot(p[0] - x, p[1] - y) < reach; });
  cam.onPress = (x, y, finger) => {
    if (core.guest || core.cut?.active || cam.map) return press(x, y, finger);
    const i = endAt(x, y, finger ? 32 : 18);
    if (i >= 0) return { move: (px, py) => { const q = core.pickAt(px, py), other = i ? track.from : track.to; if (!q || core.kmBetween(q, other) < 150) return; now = null; lay(i ? track.from : q, i ? q : track.to, { go: false }); }, end: () => chart.resize() };
    const s = near(x, y, finger ? 26 : 14); if (s === null) return press(x, y, finger);
    chart.move(s); return { move: (px, py) => { const t = near(px, py, 1e9); if (t !== null) chart.move(t); }, end: () => {} };      // the place on the line can be led from the globe too
  };
  function near(x, y, reach) { let best = null, d = reach; for (let i = 0; i < track.at.length; i += 3) { const p = core.locate(...track.at[i]); if (!p) continue; const l = Math.hypot(p[0] - x, p[1] - y); if (l < d) { d = l; best = i / (track.at.length - 1); } } return best; }

  // ---------------------------------------------------------------- every frame: the line on the globe, on its way, and on the paper
  on("frame", (dt, ink) => {
    if (!track.at) return;
    fly = core.still ? (way > 0 ? 1 : 0) : clamp(fly + (way * dt) / (way > 0 ? 1.5 : 0.75), 0, 1); host.style.setProperty("--in", smooth((fly - 0.45) / 0.5).toFixed(3));
    if (way < 0 && fly <= 0) { done(); return; }
    if (follow > 0 && !cam.fly && !cam.pose) { const p = track.here(), k = 1 - Math.exp(-dt * 6); cam.lat += (p[0] - cam.lat) * k; cam.lon += (((p[1] - cam.lon + 540) % 360) - 180) * k; follow -= dt; }
    const c = box.getBoundingClientRect(), y0 = c.top, g = ink._on(), open = core.cut?.active;
    g.save(); g.beginPath(); if (tape()) g.rect(0, 0, innerWidth, host.getBoundingClientRect().top); else g.rect(0, 0, edge(), innerHeight); g.clip();      // what belongs to the globe ends where the paper begins
    if (!open) { ink.path(track.at, { color: MAGENTA, width: 2 }); for (const q of [track.from, track.to]) ink.dot(...q, { r: 5.5, fill: "#04060a", ring: MAGENTA, width: 2 }); }
    const at = open ? null : ink.dot(...track.here(), { r: 5, fill: "#fff", ring: "#04060a", width: 1.5 }); g.restore();
    g.setLineDash([]); g.strokeStyle = MAGENTA; g.lineWidth = 1.6;
    if (fly < 1) {                // each point goes its own way, one after the other, from its place on the Earth to its place on the paper
      const n = 60; g.beginPath(); let was = false;
      for (let i = 0; i <= n; i++) { const s = i / n, p = core.locate(...track.here(s)), e = smooth(fly * 1.7 - 0.7 * s); if (!p) { was = false; continue; } const q = [c.left + clamp(chart.X(s), -20, c.width + 20), y0], x = p[0] + (q[0] - p[0]) * e, y = p[1] + (q[1] - p[1]) * e - 60 * Math.sin(e * Math.PI) * (1 - fly); was ? g.lineTo(x, y) : g.moveTo(x, y); was = true; }
      g.stroke();
    } else { g.beginPath(); g.moveTo(c.left + Math.max(0, chart.X(0)), y0); g.lineTo(c.left + Math.min(c.width, chart.X(1)), y0); g.stroke(); }
    if (at && at[0] < edge() && fly === 1 && !page.phone() && !core.S.picked && !core.guest) {       // the sounding line, from its place on the Earth to the chart
      const x = c.left + chart.X(track.s), y = y0 - 4;
      const tag = page.section.chart.hair.firstChild.getBoundingClientRect(), [ex, ey] = tag.width ? [tag.left, tag.top + tag.height / 2] : [x, y];      // it ends at the words, not across them
      for (const [color, width] of [["rgba(4,6,10,0.55)", 3], ["rgba(255,255,255,0.75)", 1]]) { g.strokeStyle = color; g.lineWidth = width; g.beginPath(); g.moveTo(...at); g.bezierCurveTo(at[0] + (ex - at[0]) * 0.35, ey, ex - 50, ey, ex, ey); g.stroke(); }
    }
  });

  // ---------------------------------------------------------------- words
  function words() {
    const s = S.scene, t = SHAPES[s.shape].tall;
    setText(title, now ? now.name : "Your own line"); setText(note, now ? now.note : "Lead the line along the chart, or along the globe. Its two ends can be dragged to any other place.");
    setText(length, `${n0(track.km)} km, ${fmtLat(track.from[0])} ${fmtLon(track.from[1])} to ${fmtLat(track.to[0])} ${fmtLon(track.to[1])}`); pick.value = now ? now.id : "own"; setText(to, `: ${following().name}`); nextB.setAttribute("aria-label", `next section: ${following().name}`);
    names.forEach((b, i) => b.setAttribute("aria-pressed", `${SECTIONS[i] === now}`)); setText(cut, core.cut?.active && !core.cut.closing ? "close the cut" : "cut the Earth open here"); scale.hidden = !core.cut?.active; if (core.cut?.active) setText(scale, core.cut.goal === 1 ? "tall again" : "true scale");
    const said = remarks(s).filter((r) => !r.startsWith("These are surface")).join(" "); if (tall || said) setText(tall, said); else setText(tall, "");
  }
  on("scene", () => { chart.show(); words(); }); on("cut", words); on("play", words);
  on("loaded", () => { track.read(); chart.show(); words(); });
  on("probe", (at) => { if (at && core.cut?.active) chart.move(at.x); });
  on("tick", () => { if (S.playing || seenT !== S.t || !full) { track.read(); seenT = S.t; full = track.d.speed.some((v) => v !== null); chart.draw(); } });
  const size = new ResizeObserver(() => { place(); chart.resize(); if (tape()) page.layout(); }); size.observe(box);

  // ---------------------------------------------------------------- leaving
  // back: false if something else takes the globe at once.
  function leave(back = true) {
    if (way < 0) return;
    if (core.guest?.line) core.setGuest(null); if (core.cut?.active) core.closeCut(); core.setPicked(null);
    way = -1; me.back = back; if (!back) { fly = 0; done(); } else { document.body.classList.remove("drawn"); }
  }
  function done() {
    cam.onPress = press; S.reading = false; size.disconnect(); page.section = null; host.hidden = true; setChildren(host);
    const here = page.here; if (me.back !== false) { restore(); page.here = here; } else { S.turn = turn; core.turning(); }
    page.layout(); page.say();
  }
  const me = { leave, room, track, chart, choose, lay, get now() { return now; }, divide, get fly() { return fly; } };
  page.section = me; host.hidden = false; place();
  if (o.from && o.to) { core.prepare(S.scene); lay(o.from, o.to, { go: false }); }
  else if (o.through) { lay(core.offset(...o.through, -1100, 0), core.offset(...o.through, 1100, 0), { go: false }); }
  else { const p = SECTIONS.find((x) => x.id === o.id) || SECTIONS[0]; now = p; track.set(p.from, p.to); core.setScene(p.scene, { fresh: true }); }
  page.layout(); chart.resize(); chart.show(); words(); frameIt();
  core.loadLayers(["height", "push", "stretch", "ground", "coverage"]);
  if (!page.phone()) leaveB.focus({ preventScroll: true });
  return me;
}
