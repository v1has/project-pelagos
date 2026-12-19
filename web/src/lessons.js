// Experiments a visitor takes part in. Each begins with a question one can answer by hand on the
// globe, hands over an instrument, shows what happens, and then lets go: the last step is always
// free exploration with the same instrument. Nothing advances by reading on; every step follows
// from something the visitor did.
//
// A lesson talks through a Bench (question, words, instrument, facts, actions), which every page
// lays out in its own way, and draws on the globe through core's guest hooks and ink layer.
import { el, setChildren } from "./ui.js";
import { slopeAt, balanceFlow, dropParcel, turnBetween, coriolis, G } from "./balance.js";
import { LESSONS } from "./lesson-list.js";
import { n0 } from "./stops.js";
import { hoursOf } from "./artifacts.js";

export const HUE = { you: "#ffb28a", push: "#ffd166", turn: "#b9a3ff", water: "#ffffff", balance: "#b9a3ff", model: "#4fe0d2", buoy: "#f4efe2" };
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), D = Math.PI / 180;
const bearing = ([e, n]) => (Math.atan2(e, n) / D + 360) % 360, unit = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };
const km = (x) => (x < 10 ? `${x.toFixed(1)} km` : `${n0(x)} km`);
const button = (text, fn, props = null) => { const b = el("button", props, text); b.addEventListener("click", fn); return b; };
const swatch = (c) => el("i", { class: "l-dot", style: { "--c": c } });

// The place on a page where a lesson speaks. root is filled once; show() replaces only what is given.
export class Bench {
  constructor(root, lesson, leave) {
    this.ask = el("h2", { class: "l-ask" }); this.say = el("div", { class: "l-say", role: "status" }); this.tool = el("div", { class: "l-tool" });
    this.facts = el("dl", { class: "l-facts" }); this.acts = el("div", { class: "l-acts" }); this.root = root;
    setChildren(root, el("div", { class: "l-head" }, el("span", null, lesson.title), button("leave", leave, { class: "l-leave" })), this.ask, this.say, this.tool, this.facts, this.acts);
  }
  // say: list of paragraphs. facts: [[colour or null, name, value]]. acts: [[label, fn, main?]]
  show({ ask, say, tool, facts, acts }) {
    if (ask !== undefined) this.ask.textContent = ask;
    if (say !== undefined) setChildren(this.say, [say].flat().filter(Boolean).map((t) => el("p", null, t)));
    if (tool !== undefined) setChildren(this.tool, tool);
    if (facts !== undefined) this.fact(facts);
    if (acts !== undefined) setChildren(this.acts, acts.filter(Boolean).map(([t, f, main]) => button(t, f, main ? { class: "main" } : null)));
  }
  fact(list) {                  // often: keep nodes, change text
    const box = this.facts;
    while (box.children.length > list.length) box.lastChild.remove();
    list.forEach(([c, name, value], i) => {
      const row = box.children[i] || box.appendChild(el("div", null, el("dt"), el("dd"))), [dt, dd] = row.children, key = `${c}|${name}`;
      if (row.dataset.key !== key) { row.dataset.key = key; setChildren(dt, c && swatch(c), name); }
      if (dd.textContent !== value) dd.textContent = value;
    });
  }
}

// A small round compass that shows a direction and can be turned with the arrow keys.
function compass(onTurn) {
  const c = el("canvas", { class: "l-compass", role: "slider", tabindex: "0", "aria-label": "direction you expect, degrees from north", "aria-valuemin": "0", "aria-valuemax": "359", "aria-valuenow": "0" });
  c.width = c.height = 144;
  let deg = null;
  const draw = () => {
    const g = c.getContext("2d"); g.setTransform(2, 0, 0, 2, 72, 72); g.clearRect(-36, -36, 72, 72);
    g.strokeStyle = "#5b6673"; g.lineWidth = 1; g.beginPath(); g.arc(0, 0, 27, 0, 7); g.stroke();
    for (let k = 0; k < 16; k++) { const a = (k * Math.PI) / 8, r = k % 4 ? 25 : 22; g.beginPath(); g.moveTo(r * Math.sin(a), -r * Math.cos(a)); g.lineTo(27 * Math.sin(a), -27 * Math.cos(a)); g.stroke(); }
    g.fillStyle = "#9aa5b1"; g.font = "9px ui-monospace, Consolas, monospace"; g.textAlign = "center"; g.fillText("N", 0, -29.5);
    if (deg === null) return;
    const a = deg * D, s = Math.sin(a), k = -Math.cos(a); g.strokeStyle = g.fillStyle = HUE.you; g.lineWidth = 2;
    g.beginPath(); g.moveTo(-16 * s, -16 * k); g.lineTo(12 * s, 12 * k); g.stroke();
    g.beginPath(); g.moveTo(20 * s, 20 * k); g.lineTo(10 * s - 5 * k, 10 * k + 5 * s); g.lineTo(10 * s + 5 * k, 10 * k - 5 * s); g.fill();
  };
  c.set = (x) => { deg = x; c.setAttribute("aria-valuenow", String(Math.round(x))); draw(); };
  c.addEventListener("keydown", (e) => { const d = { ArrowRight: 10, ArrowUp: 10, ArrowLeft: -10, ArrowDown: -10 }[e.key]; if (d) { c.set((((deg ?? 0) + d) % 360 + 360) % 360); onTurn(deg); e.preventDefault(); e.stopPropagation(); } });
  const at = (e) => { const r = c.getBoundingClientRect(), x = e.clientX - r.left - r.width / 2, y = e.clientY - r.top - r.height / 2; if (Math.hypot(x, y) > 4) { c.set((Math.atan2(x, -y) / D + 360) % 360); onTurn(deg); } };
  c.addEventListener("pointerdown", (e) => { try { c.setPointerCapture(e.pointerId); } catch { /* synthetic */ } at(e); });
  c.addEventListener("pointermove", (e) => { if (e.buttons) at(e); });
  draw();
  return c;
}

// ------------------------------------------------------------------ 1. which way does the water run?
const FLOAT = [37.84, -68.88];        // on the flank of the Gulf Stream, where the slope is steep and even
const ELSEWHERE = [["the Gulf Stream", 37.84, -68.88, 1.5], ["south of Africa", -40.5, 17, 1.6], ["the equator", 0.4, -140, 1.7], ["the Southern Ocean", -45.5, 60, 1.7]];

class Balance {
  constructor(core, bench) { Object.assign(this, { core, bench, step: "predict", mine: null, spin: 0, run: null, clock: 0, ghosts: [], tried: new Set(), at: FLOAT }); this.sample = true; }
  height = (lat, lon) => this.core.layers.sample("height", lat, lon)?.[0] ?? NaN;

  async begin() {
    const { core } = this;
    this.tall = core.S.tall.hills; core.S.tall.hills = 250000;
    core.setScene({ surface: "height", shape: "hills" }, { fresh: true });
    core.tiltTo(...FLOAT, { toward: 62, lean: 50, far: core.mobile ? 0.46 : 0.36 });
    await core.loadLayers(["height", "ground"]);
    if (!core.layers?.get("height")) { this.bench.show({ ask: "This experiment needs the sea heights, and they could not be loaded.", say: [], tool: [], acts: [] }); return; }
    this.slope = slopeAt(this.height, ...FLOAT); this.down = this.slope.map((x) => -x); this.flow = balanceFlow(this.slope, FLOAT[0]);
    const f = this.core.layers.entries.find((l) => l.name === "height");
    this.date = f.valid[0].slice(0, 10);
    this.dial = compass((deg) => this.aim([Math.sin(deg * D), Math.cos(deg * D)]));
    this.bench.show({ ask: "Which way will the float drift?",
      say: [`You are looking along the Gulf Stream. The sea on your right really stands about a metre higher than on your left; here the hill is drawn ${n0(250000)} times too tall.`,
        `${core.touch ? "Put a finger" : "Press"} on the white float and pull an arrow the way you think the water carries it.`], tool: [this.dial], facts: [], acts: [] });
  }
  aim(v) {
    if (this.step !== "predict") return;
    this.mine = unit(v); this.dial.set(bearing(v));
    if (!this.ready) { this.ready = true; this.bench.show({ acts: [["let the float go", () => this.release(), true]] }); }
  }
  // Pull an arrow out of the float.
  press(x, y, finger) {
    const p = this.core.locate(...FLOAT);
    if (this.step !== "predict" || !this.dial || !p || Math.hypot(x - p[0], y - p[1]) > (finger ? 44 : 26)) return null;
    const pull = (a, b) => { const v = [a - p[0], b - p[1]], to = Math.hypot(...v) > 14 && this.core.ink.bearingOf(...FLOAT, v); if (to) this.aim(to); };
    return { move: pull, end: (a, b, off) => !off && pull(a, b) };
  }
  grip(x, y) { const p = this.step === "predict" && this.core.locate(...FLOAT); return !!p && Math.hypot(x - p[0], y - p[1]) < 26; }

  release() {
    this.step = "try";
    const slider = el("input", { type: "range", min: "-100", max: "100", step: "5", value: "0", "aria-label": "how fast the Earth turns, per cent of its real rate" }), out = el("output", null, "stands still");
    const name = (k) => (k === 0 ? "stands still" : k === 1 ? "turns as it does" : k < 0 ? `turns the other way, ${Math.round(-100 * k)} %` : `turns at ${Math.round(100 * k)} %`);
    slider.addEventListener("input", () => { let k = +slider.value / 100; if (Math.abs(k) < 0.08) k = 0; this.setSpin(k); out.textContent = name(k); });
    slider.addEventListener("change", () => { const g = this.path; if (g?.length > 30 && !this.ghosts.some((o) => o.spin === this.spin)) this.ghosts.push({ spin: this.spin, path: g.map((p) => [p.lat, p.lon]) }); if (this.ghosts.length > 5) this.ghosts.shift(); });
    this.slider = slider;
    this.bench.show({ ask: "What if the Earth stood still?", tool: [el("label", { class: "l-spin" }, el("span", null, "the Earth ", out), slider, el("span", { class: "l-ends" }, el("i", null, "backwards"), el("i", null, "still"), el("i", null, "as it is")))], acts: [] });
    this.setSpin(0); this.words();
  }
  setSpin(k) {
    this.spin = k; this.clock = 0; this.hold = 0;
    this.path = dropParcel(this.height, ...FLOAT, { spin: k, hours: k ? 60 : 30 });
    if (Math.abs(k) >= 0.95) this.tried.add(Math.sign(k)); else if (k) this.tried.add(0.5);
    this.words();
  }
  words() {
    if (this.step !== "try") return;
    const near = Math.abs(turnBetween(this.down, this.mine)), k = this.spin, key = `${k === 0 ? 0 : Math.sign(k) * (Math.abs(k) >= 0.95 ? 2 : 1)}|${this.tried.has(1)}`;
    if (key === this.said) return;
    this.said = key;
    const say = k === 0 ? [near < 45 ? "Straight down the hill, just as you drew it. On an Earth that stood still the sea could not keep a hill at all: it would run flat within days." : "Straight down the hill, whatever you drew. On an Earth that stood still the sea could not keep a hill at all: it would run flat within days.", "Now turn the Earth up, slowly."]
      : k >= 0.95 ? ["It starts downhill, is bent to the right, and ends up running along the hillside.", "The push down the hill is as strong as before. But the faster water moves, the harder the turning Earth draws it to the right, until that pull holds it against the push. Then it can only go along the hill."]
        : k <= -0.95 ? ["Along the hill again, the other way. South of the equator the Earth turns the other way under your feet, and there the sea really does this."]
          : [`It bends to the ${k > 0 ? "right" : "left"} as it picks up speed. ${k > 0 ? "Turn the Earth up to its real rate." : "Turn it on, all the way back."}`];
    this.bench.show({ ask: k === 0 ? "What if the Earth stood still?" : "What holds the water on the hill?", say, acts: this.tried.has(1) ? [["compare with the model's ocean", () => this.reveal(), true]] : [] });
  }

  reveal() {
    const { core } = this;
    this.step = "reveal"; this.ghosts = [];
    core.setScene({ current: true }); core.S.trail = 0.5;
    this.bench.show({ ask: "Along the hill, not down it", tool: [this.section()], say: ["Now with the model's currents. Nobody told the arrow of balance about them: it is worked out from the slope and the Earth's turning alone."],
      acts: [["ask the real buoys", () => this.askBuoys(), true], ["test it anywhere", () => this.free()]] });
  }
  // Across the stream, from the low side to the high: slope, push, turning, and the current through the page.
  section() {
    // As one sees it from the float, looking along the stream: the high side is on the right in the north.
    const c = el("canvas", { class: "l-section", role: "img", "aria-label": "Cross-section: the sea surface falls across the stream; the push down the slope and the pull of the turning Earth cancel; the current flows through the page." });
    const W = 320, H = 132, k = 2; c.width = W * k; c.height = H * k;
    const g = c.getContext("2d"), d = unit(this.slope), lo = FLOAT[0], line = [];
    for (let x = -260; x <= 260; x += 13) { const lat = lo + (x * d[1]) / 111.2, lon = FLOAT[1] + (x * d[0]) / (111.2 * Math.cos(lo * D)), z = this.height(lat, lon); if (Number.isFinite(z)) line.push([x, z]); }
    const zs = line.map((p) => p[1]), a = Math.min(...zs), b = Math.max(...zs), X = (x) => W / 2 + (x / 260) * (W / 2 - 12), Y = (z) => 78 - ((z - a) / (b - a)) * 52;
    g.scale(k, k); g.font = "10px ui-monospace, Consolas, monospace";
    g.beginPath(); line.forEach(([x, z], i) => (i ? g.lineTo(X(x), Y(z)) : g.moveTo(X(x), Y(z)))); g.lineTo(X(line.at(-1)[0]), 108); g.lineTo(X(line[0][0]), 108); g.closePath(); g.fillStyle = "#0f3340"; g.fill();
    g.beginPath(); line.forEach(([x, z], i) => (i ? g.lineTo(X(x), Y(z)) : g.moveTo(X(x), Y(z)))); g.strokeStyle = "#9fe6ea"; g.lineWidth = 1.5; g.stroke();
    const y0 = Y(this.height(...FLOAT)) + 16, arrow = (dx, color, text) => { g.strokeStyle = g.fillStyle = color; g.lineWidth = 2; g.beginPath(); g.moveTo(W / 2 + Math.sign(dx) * 9, y0); g.lineTo(W / 2 + dx, y0); g.stroke(); g.beginPath(); g.moveTo(W / 2 + dx + Math.sign(dx) * 7, y0); g.lineTo(W / 2 + dx, y0 - 4); g.lineTo(W / 2 + dx, y0 + 4); g.fill(); g.textAlign = dx > 0 ? "left" : "right"; g.fillText(text, W / 2 + dx + Math.sign(dx) * 11, y0 + 3.5); };
    arrow(-44, HUE.push, "push"); arrow(44, HUE.turn, "turning");
    const into = this.flow[1] * d[0] - this.flow[0] * d[1] > 0;      // right on the page is uphill; into the page is 90 degrees to the left of that
    g.strokeStyle = HUE.model; g.lineWidth = 1.5; g.beginPath(); g.arc(W / 2, y0, 7, 0, 7); g.stroke();
    if (into) { g.beginPath(); g.moveTo(W / 2 - 4, y0 - 4); g.lineTo(W / 2 + 4, y0 + 4); g.moveTo(W / 2 + 4, y0 - 4); g.lineTo(W / 2 - 4, y0 + 4); g.stroke(); } else { g.fillStyle = HUE.model; g.beginPath(); g.arc(W / 2, y0, 2.5, 0, 7); g.fill(); }
    g.fillStyle = "#9aa5b1"; g.textAlign = "left"; g.fillText(`${(b - a).toFixed(1)} m`, 2, 12); g.textAlign = "center"; g.fillText(`520 km across · the current runs ${into ? "into" : "out of"} the page`, W / 2, 124);
    return c;
  }
  compare(lat, lon) {
    const s = slopeAt(this.height, lat, lon), uv = this.core.uv("ocean", lat, lon, true);
    if (!s || !uv || !Number.isFinite(uv[0])) return null;
    const b = balanceFlow(s, lat), model = Math.hypot(...uv);
    return { slope: s, steep: Math.hypot(...s), balance: b, vb: Math.hypot(...b), model: uv, v: model, off: turnBetween(b, uv), miss: Math.hypot(b[0] - uv[0], b[1] - uv[1]) };
  }
  factsAt(q) {
    const metres = q.steep * 1e5, list = [[HUE.push, "slope of the sea", `${metres < 1 ? `${Math.round(metres * 100)} cm` : `${metres.toFixed(2)} m`} in 100 km`], [HUE.balance, "current by balance", q.vb > 9.9 ? "impossibly fast" : `${q.vb.toFixed(2)} m/s`], [HUE.model, "current in the model", `${q.v.toFixed(2)} m/s`], [null, "between the two", `${Math.round(Math.abs(q.off))}°`]];
    if (this.step !== "free" && this.mine) list.push([HUE.you, "your arrow was off by", `${Math.round(Math.abs(turnBetween(this.mine, q.model)))}°`]);
    return list;
  }

  async askBuoys() {
    if (!this.buoys) {
      this.bench.show({ acts: [] });
      try {
        const { loadDrifters } = await import("./drifters.js"), { positionAt, distanceKm } = await import("./release.js");
        const d = await loadDrifters("data/drifters.json"), t = hoursOf("2022-01-05T12:00:00Z");
        this.buoys = d.drifters.map((b) => {       // motion over two days around the moment of the heights
          const p = positionAt(b.observed, t - 24), q = positionAt(b.observed, t + 24), m = positionAt(b.observed, t);
          if (!p || !q || !m) return null;
          const s = Math.abs(m[0]) > 5 ? slopeAt(this.height, ...m) : null, e = distanceKm(m[0], p[1], m[0], q[1]) * Math.sign((((q[1] - p[1]) + 540) % 360) - 180), n = (q[0] - p[0]) * 111.2, v = (Math.hypot(e, n) * 1000) / 172800;
          if (!s) return null;
          return { at: m, v, move: [e, n], off: turnBetween(balanceFlow(s, m[0]), [e, n]), down: turnBetween(s.map((x) => -x), [e, n]), track: b.observed.filter((o) => Math.abs(o.tH - t) <= 24).map((o) => [o.lat, o.lon]) };
        }).filter(Boolean);
      } catch (e) { console.warn(e); this.bench.show({ say: "The buoys could not be loaded.", acts: [["test it anywhere", () => this.free(), true]] }); return; }
    }
    const fast = this.buoys.filter((b) => b.v > 0.2), share = (f) => Math.round((100 * fast.filter(f).length) / fast.length);
    this.step = "buoys"; this.core.untilt(); this.core.S.trail = 0.35; this.core.S.tall.hills = 60000; this.core.flyTo(33, -52, 2.05, 2.6);
    this.bench.show({ ask: "Do real buoys do it too?", tool: [this.rose(fast)],
      say: [`${fast.length} drifting buoys moved faster than 0.2 m/s on those two days. ${share((b) => Math.abs(b.off) < 45)} % of them went along the hillside, within 45° of balance; ${share((b) => Math.abs(b.down) < 45)} % went downhill. By chance it would be 25 % each.`,
        "Their tracks are measured. The slopes beneath them are the model's, and waves, wind and tides push them too: that is why the petals are wide."],
      facts: [], acts: [["test it anywhere", () => this.free(), true]] });
  }
  // How far each fast buoy's course lay from downhill: the petals.
  rose(list) {
    const c = el("canvas", { class: "l-section", role: "img", "aria-label": "Directions of the buoys relative to the slope" }), W = 320, H = 168, k = 2, n = 12, cnt = Array(n).fill(0);
    c.width = W * k; c.height = H * k;
    for (const b of list) cnt[Math.floor((((b.at[0] < 0 ? -b.down : b.down) + 15 + 360) % 360) / 30) % n]++;       // the southern half is mirrored, so both agree
    const g = c.getContext("2d"), most = Math.max(...cnt), cx = W / 2, cy = H / 2 + 2, R = 60; g.scale(k, k); g.font = "10px ui-monospace, Consolas, monospace"; g.textBaseline = "middle";
    for (const r of [0.5, 1]) { g.strokeStyle = "#26303c"; g.beginPath(); g.arc(cx, cy, R * r, 0, 7); g.stroke(); }
    cnt.forEach((v, i) => { const a = (i * 30 - 90 + 90) * D, r = 8 + (R - 8) * Math.sqrt(v / most); g.fillStyle = Math.abs(i * 30 - 90) <= 45 ? HUE.balance : HUE.buoy; g.globalAlpha = 0.85; g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, v ? r : 0, a + Math.PI / 2 - 14 * D, a + Math.PI / 2 + 14 * D); g.fill(); });
    g.globalAlpha = 1; g.textAlign = "center"; g.fillStyle = HUE.push; g.fillText("downhill", cx, cy + R + 11); g.fillStyle = "#9aa5b1"; g.fillText("uphill", cx, cy - R - 10);
    g.fillStyle = HUE.balance; g.textAlign = "right"; g.fillText("along, as", cx - R - 8, cy - 6); g.fillText("balance says", cx - R - 8, cy + 6); g.fillStyle = "#9aa5b1"; g.textAlign = "left"; g.fillText("along, the", cx + R + 8, cy - 6); g.fillText("other way", cx + R + 8, cy + 6);
    return c;
  }

  free() {
    this.step = "free"; this.mine = null; this.core.untilt(); this.core.S.trail = 0.8; this.core.S.tall.hills = 100000; this.at = FLOAT; this.found = false;
    if (this.core.cam.dist < 1.4 || this.core.cam.dist > 2.3) this.core.flyTo(34, -60, 1.8);
    this.bench.show({ ask: "Where does the balance fail?", say: [`${this.core.touch ? "Tap" : "Click"} the sea anywhere. Two arrows: what balance predicts, and what the model does. Most of the open ocean keeps to it. Find a place that does not.`],
      tool: [el("div", { class: "l-places" }, ELSEWHERE.map(([name, la, lo, d]) => button(name, () => { this.core.flyTo(la, lo, d); this.at = [la, lo]; })))], facts: [], acts: [["keep exploring without the lesson", () => this.core.lesson.leave(), true]] });
  }
  tap(ll) { if (this.step !== "free" || !ll) return this.step !== "free"; this.at = ll; return true; }
  verdict(q) {
    const [lat] = this.at, off = Math.abs(q.off), ok = off < 30 && q.miss < 0.5 * Math.max(q.v, q.vb);
    if (Math.abs(lat) < 5) return "Near the equator the turning Earth hardly pulls sideways at all. No slope can be held that way, and the formula breaks down. Here wind and waves along the equator rule the currents.";
    if (q.v < 0.08 && q.vb < 0.08) return "Hardly any slope, hardly any current. Try where the hills are steep.";
    if (ok) return "Balance holds here: slope and turning explain this current.";
    if (off < 30) return `Right direction, wrong speed. ${q.vb > q.v ? "Where a stream curves around a high, it can be faster than balance, and around a low slower." : "Curved streams and wind add to it."} The grid also smooths the slope.`;
    return "Not here. The wind drives the top few metres its own way, and small, fast eddies are not in balance. Coasts and shallow water break it too.";
  }

  frame(dt) {
    if (this.step === "try" && this.path?.length) {
      const last = this.path.at(-1).h;
      this.clock = Math.min(last, this.clock + dt * (this.spin ? 9 : 5));
      if (this.clock >= last && (this.hold += dt) > 2.5) { this.clock = this.hold = 0; }
      const p = this.path[Math.round(this.clock * 6)] || this.path.at(-1), v = Math.hypot(p.u, p.v), fall = 100 * (this.height(...FLOAT) - this.height(p.lat, p.lon));
      this.now = p;
      this.bench.fact([[HUE.water, `after ${Math.round(p.h)} hours`, `${v.toFixed(1)} m/s`], [null, fall < -0.5 ? "higher by" : "down the hill by", `${Math.abs(fall).toFixed(0)} cm`]]);
    } else if (["reveal", "free"].includes(this.step)) {
      const q = this.q = this.compare(...this.at);
      if (q) { this.bench.fact(this.factsAt(q)); if (this.step === "free") { const t = `${this.at}`; if (t !== this.told) { this.told = t; this.bench.show({ say: this.verdict(q) }); } } }
      else if (this.step === "free") {
        const h = this.height(...this.at), key = `${this.at}${Number.isFinite(h)}`;
        this.bench.fact([]);
        if (key !== this.told && this.core.value("cspeed", ...this.at) !== null) { this.told = key; this.bench.show({ say: this.core.stateOf(NaN, ...this.at).text || "no data here" }); }
      }
    }
  }
  ink(pen) {
    const big = 1 + 0.25 * (this.core.mobile ? 0 : 1), at = this.step === "free" ? this.at : FLOAT;
    if (this.step === "predict" || this.step === "try") {
      const d = unit(this.down || [0, 1]), side = (s) => [FLOAT[0] + (s * 190 * d[1]) / 111, FLOAT[1] + (s * 190 * d[0]) / 88];
      if (this.down) for (const [s, t] of [[-1, "high"], [1, "low"]]) { const p = this.core.locate(...side(s)); if (p) pen.text(t, p[0], p[1], { face: "voice", italic: true, size: 17, align: "center", color: "#e9f3f2" }); }
    }
    if (this.step === "predict" && this.down) {
      const p = pen.dot(...FLOAT, { r: 6, fill: "#fff", ring: "rgba(255,255,255,.5)", width: 1 });
      if (p && !this.mine) { const t = (performance.now() / 1400) % 1; pen.dot(...FLOAT, { r: 8 + 20 * t, fill: null, ring: `rgba(255,255,255,${0.6 * (1 - t)})` }); }
      if (this.mine) pen.arrowAt(...FLOAT, this.mine, 92, { color: HUE.you, width: 3, head: 13, label: "your guess" });
    }
    if (this.step === "try" && this.now) {
      for (const g of this.ghosts) if (g.spin !== this.spin) { pen.path(g.path, { color: "rgba(255,255,255,0.28)", width: 1, dash: [3, 4] }); }
      const p = this.now, path = this.path.slice(0, Math.round(p.h * 6) + 1), v = Math.hypot(p.u, p.v), a = G * Math.hypot(p.sx, p.sy), k = 64 / 1.3e-4;
      pen.arrowAt(...FLOAT, this.mine, 46, { color: HUE.you, width: 1.5, dash: [4, 4] });
      pen.path(path.map((q) => [q.lat, q.lon]), { color: "#fff", width: 2.2, fade: true });
      const len = (x) => clamp(x * k * big, 4, 110);
      pen.arrowAt(p.lat, p.lon, [-p.sx, -p.sy], len(a), { color: HUE.push, width: 2.4, label: "push" });
      const f = Math.abs(coriolis(p.lat, this.spin)) * v;
      if (f > 4e-6) pen.arrowAt(p.lat, p.lon, this.spin > 0 ? [p.v, -p.u] : [-p.v, p.u], len(f), { color: HUE.turn, width: 2.4, label: "turning" });
      pen.dot(p.lat, p.lon, { r: 5.5, fill: "#fff", ring: "#0a0f16", width: 1.5 });
    }
    if (this.step === "reveal" && this.q) {
      pen.arrowAt(...at, this.mine, 78, { color: HUE.you, width: 1.6, dash: [4, 4], label: "your guess" });
      this.pair(pen, at, 100);
    }
    if (this.step === "free") { pen.dot(...at, { r: 5, fill: "#fff", ring: "#0a0f16" }); if (this.q) { const p = unit(this.q.slope.map((x) => -x)); pen.arrowAt(...at, p, 34, { color: HUE.push, width: 1.8, label: "downhill" }); this.pair(pen, at, 80); } }
    if (this.step === "buoys") for (const b of this.buoys) { if (b.v < 0.2) continue; const ok = Math.abs(b.off) < 45; pen.path(b.track, { color: ok ? HUE.balance : HUE.buoy, width: 1.6 }); pen.arrowAt(...b.at, b.move, 12 + 22 * Math.min(1, b.v), { color: ok ? HUE.balance : HUE.buoy, width: 1.8, head: 8 }); }
  }
  pair(pen, at, most) {
    const q = this.q, top = Math.max(q.v, Math.min(q.vb, 3), 0.15), l = (v) => clamp((most * v) / top, 6, most);
    pen.arrowAt(...at, q.balance, l(q.vb), { color: HUE.balance, width: 5, head: 15, label: Math.abs(q.off) > 14 ? "balance" : null });
    pen.arrowAt(...at, q.model, l(q.v), { color: HUE.model, width: 2, head: 9, label: Math.abs(q.off) > 14 ? "model" : "balance and model" });
  }
  end() { this.core.S.tall.hills = this.tall; this.core.S.trail = 1; this.core.untilt(); }
}

// ------------------------------------------------------------------ 2. which raft is torn apart?
const WIDE = 20;                   // km across a raft of eight floats, when let go
const THREE = [[37.2, -69.6], [34.2, -62], [40.2, -57]], LETTER = "ABC";

class Rafts {
  constructor(core, bench) { Object.assign(this, { core, bench, step: "place", rafts: [], best: null, log: [], sample: true }); }
  async begin() {
    const { core } = this;
    core.setScene({ current: true }, { fresh: true }); core.S.trail = 0.75;
    core.flyTo(36.5, -62, core.mobile ? 1.5 : 1.36);
    this.say();
    await core.loadLayers(["stretch"]);
    const w = core.layers?.entries?.find((l) => l.name === "stretch")?.valid.map(hoursOf);
    if (!w || !core.layers.get("stretch") || !core.src.ocean?.covers(w[0])) { this.bench.show({ ask: "This experiment needs the currents and the stretching map, and they could not be loaded.", say: [], tool: [], acts: [] }); return; }
    this.win = w; core.S.t = w[0]; core.setPlaying(false); core.jump();
  }
  say() {
    const n = this.rafts.length;
    this.bench.show({ ask: "Which raft will be torn apart?", tool: [], facts: [],
      say: n < 3 ? [`Put three rafts on the water. Each is a ring of eight floats, ${WIDE} km across. Then we let three days go by.`, n ? `${n} of 3.` : `${this.core.touch ? "Tap" : "Click"} the sea: in the stream, beside it, in a still patch.`]
        : [`Choose the raft you think will be drawn out furthest: ${this.core.touch ? "tap" : "click"} it.`],
      acts: n < 3 ? [["place them for me", () => { this.rafts = THREE.map((at) => this.make(at)); this.step = "bet"; this.say(); }]] : [...this.rafts.map((r, i) => [LETTER[i], () => this.go(i)])] });
  }
  make(at) { return { at, ring: null, tracks: null }; }
  tap(ll, x, y) {
    if (!ll || !this.win) return true;
    if (this.step === "bet") { const i = this.rafts.findIndex((r) => { const p = this.core.locate(...r.at); return p && Math.hypot(p[0] - x, p[1] - y) < 40; }); if (i >= 0) this.go(i); return true; }
    if (this.step !== "place" && this.step !== "hunt") return true;
    const v = this.core.value("cspeed", ...ll, false);
    if (!Number.isFinite(v)) { this.bench.show({ say: this.core.stateOf(v ?? NaN, ...ll).text || "No water here." }); return true; }
    if (this.step === "hunt") { this.hunt(ll); return true; }
    this.rafts.push(this.make(ll)); if (this.rafts.length === 3) this.step = "bet"; this.say(); return true;
  }
  async float(rafts) {
    const { releaseTracks, fieldSource, ring } = await import("./release.js"), all = rafts.flatMap((r) => ring(...r.at, WIDE / 2, 8)), [a, b] = this.win, turn = (this.turn = (this.turn || 0) + 1);
    let began = performance.now();
    const tracks = await releaseTracks(fieldSource(this.core.src.ocean), all, a, b, { dtS: 1800, onHour: () => { if (performance.now() - began < 7) return undefined; return new Promise((ok) => requestAnimationFrame(() => { began = performance.now(); ok(); })); } });
    if (turn !== this.turn || this.over) return false;
    const { positionAt, distanceKm } = await import("./release.js");
    rafts.forEach((r, i) => {
      r.tracks = tracks.slice(8 * i, 8 * i + 8);
      r.wideAt = (t) => { const p = r.tracks.map((tr) => positionAt(tr, Math.min(t, b))).filter(Boolean); let most = 0; for (let j = 0; j < p.length; j++) for (let k = 0; k < j; k++) most = Math.max(most, distanceKm(...p[j], ...p[k])); return { most, n: p.length, p }; };
      r.end = r.wideAt(b); r.rate = this.core.layers.sample("stretch", ...r.at)?.[0] ?? NaN;
    });
    return true;
  }
  async go(i) {
    this.bet = i; this.step = "wait";
    this.bench.show({ ask: `You say ${LETTER[i]}.`, say: "Working out three days of drift…", acts: [], tool: [] });
    let ok = false;
    try { ok = await this.float(this.rafts); } catch (e) { console.warn(e); this.bench.show({ say: "The currents could not be loaded for these days.", acts: [["leave", () => this.core.lesson.leave(), true]] }); }
    if (!ok) return;
    this.step = "run"; this.bench.show({ say: "Three days in the model's currents. Watch the rings." });
    this.core.S.t = this.win[0]; this.core.S.loop = null; this.core.setPlaying(true); this.core.S.speed = 9; this.core.jump();
  }
  // How the sea compares: share of it whose neighbours part more slowly than here.
  rank(rate) { const d = this.core.distribution("stretch"); if (!d || !Number.isFinite(rate)) return null; const n = d.bins.length, at = ((rate - d.lo) / (d.hi - d.lo)) * n; let below = 0, all = 0; d.bins.forEach((v, i) => { all += v; below += v * clamp(at - i, 0, 1); }); return below / all; }
  done() {
    this.step = "reveal"; this.core.setPlaying(false); this.core.S.t = this.win[1];
    const list = this.rafts.map((r, i) => ({ i, ...r.end })).sort((a, b) => b.most - a.most), w = list[0], right = w.i === this.bet;
    const order = [0, 1, 2].sort((a, b) => this.rafts[b].rate - this.rafts[a].rate), agree = order[0] === w.i;
    this.best = Math.max(...this.rafts.map((r) => r.end.most));
    this.core.setScene({ surface: "stretch" }); this.core.S.trail = 0.3;
    setTimeout(() => { if (!this.over) { this.core.setPlaying(false); this.core.S.t = this.win[1]; } }, 0);
    this.bench.show({ ask: right ? `${LETTER[w.i]} it was.` : `${LETTER[w.i]}, not ${LETTER[this.bet]}.`,
      say: [`Now the map under them appears: how fast neighbours part, worked out at every point of the sea for these same three days. ${agree ? `The raft on the brightest water went furthest.` : `It is no perfect oracle: the brightest of the three places was ${LETTER[order[0]]}. A raft is wider than the threads are.`}`,
        "The stream itself does not tear a raft. The edges do, where fast water lies beside slow."],
      acts: [["use the map", () => this.startHunt(), true]] });
  }
  startHunt() {
    this.step = "hunt"; this.rafts = []; this.core.S.trail = 0.35;
    this.bench.show({ ask: "Can you beat your raft?", say: `Now you have the map. ${this.core.touch ? "Tap" : "Click"} anywhere in the world to let another raft go, and try to have it drawn out further than ${km(this.best)}. Then try for a raft that stays whole.`, facts: [],
      acts: [["keep exploring without the lesson", () => this.core.lesson.leave(), true]] });
  }
  async hunt(ll) {
    const r = this.make(ll); this.rafts = [r]; this.step = "wait";
    this.core.S.t = this.win[0]; this.core.setPlaying(false); this.core.jump();
    try { if (!(await this.float([r]))) return; } catch (e) { console.warn(e); this.step = "hunt"; this.bench.show({ say: "The currents could not be loaded." }); return; }
    this.step = "hunting"; this.core.S.speed = 18; this.core.setPlaying(true);
  }
  hunted() {
    const r = this.rafts[0], m = r.end.most, was = this.best, rank = this.rank(r.rate);
    this.step = "hunt"; this.core.setPlaying(false); this.core.S.t = this.win[1]; this.best = Math.max(this.best, m);
    this.log = [m, ...this.log].slice(0, 4);
    this.bench.show({ say: [r.end.n < 8 ? `${8 - r.end.n} of 8 floats met land or left the data.` : m > was ? `${km(m)}. A new record; the old one was ${km(was)}.` : m < 1.4 * WIDE ? `${km(m)}. It hardly changed: calm water between the threads.` : `${km(m)}. The record stands at ${km(was)}.`,
      rank === null ? null : `Water here parts faster than in ${Math.round(100 * rank)} % of the sea.`], facts: [] });
  }
  frame() {
    const t = this.core.S.t, end = this.win?.[1];
    if (["run", "hunting"].includes(this.step)) {
      if (this.core.S.loop) this.core.S.loop = null;
      if (t >= end) { if (this.step === "run") this.done(); else this.hunted(); }
      else if (this.step === "run") this.bench.fact([[null, "after", `${Math.round(t - this.win[0])} hours`]]);
    }
    if (this.step === "reveal" || this.step === "hunt" || this.step === "wait") { if (this.core.S.playing && this.step !== "wait") { this.core.setPlaying(false); this.core.S.t = end; } }
    if (this.step === "reveal") this.bench.fact(this.rafts.map((r, i) => [i === this.bet ? HUE.you : HUE.buoy, `raft ${LETTER[i]}`, `${WIDE} → ${km(r.end.most)} · map: ${Number.isFinite(r.rate) ? `× ${Math.exp(3 * r.rate).toFixed(1)}` : "no data"}`]));
  }
  ink(pen) {
    const t = this.core.S.t;
    this.rafts.forEach((r, i) => {
      const c = this.bet === i && this.step !== "hunt" && this.step !== "hunting" ? HUE.you : HUE.buoy, name = this.rafts.length > 1 || this.step === "place" ? LETTER[i] : "";
      if (!r.tracks) { const p = pen.dot(...r.at, { r: 13, fill: "rgba(4,6,10,.35)", ring: c, width: 1.4 }); if (p) pen.text(name, p[0], p[1] + 0.5, { align: "center", face: "voice", size: 15, color: c }); return; }
      const now = r.wideAt(t); if (!now.n) return;
      for (const tr of r.tracks) pen.path(tr.filter((q) => q.tH <= t).map((q) => [q.lat, q.lon]), { color: c, width: 0.9, fade: true });
      pen.path([...now.p, now.p[0]], { color: c, width: 1, dash: [2, 3] });
      now.p.forEach((p) => pen.dot(...p, { r: 3.2, fill: c, ring: "#0a0f16", width: 1 }));
      const m = this.core.locate(now.p.reduce((s, p) => s + p[0], 0) / now.n, now.p[0][1]);
      if (m) pen.text(`${name} ${km(now.most)}`.trim(), m[0] + 14, m[1] - 18, { color: c, size: 13 });
    });
  }
  end() { this.over = true; this.core.S.trail = 1; this.core.S.speed = 6; this.core.S.loop = null; if (this.core.S.scene.surface !== "stretch") this.core.setPlaying(true); else this.core.setScene({ surface: "none" }); }
}

const MAKE = { balance: Balance, rafts: Rafts };
// Begin a lesson on this page. root: an element the page lays out. Returns {id, leave()}; onEnd runs after it.
export function startLesson(core, id, root, onEnd = () => {}) {
  core.lesson?.leave();
  const about = LESSONS.find((l) => l.id === id); if (!about) return null;
  if (core.lab?.active) core.lab.close();
  core.closeCut(); core.washDye(); core.endSound(); core.setPicked(null);
  const handle = { id, about, leave: () => { if (core.lesson !== handle) return; core.lesson = null; run.end(); core.setGuest(null); root.hidden = true; setChildren(root); onEnd(); core.emit("lesson", null); } };
  const bench = new Bench(root, about, () => handle.leave()), run = new MAKE[id](core, bench);
  handle.run = run; core.lesson = handle; root.hidden = false;
  core.setGuest(run); core.emit("lesson", handle);
  run.begin().catch((e) => { console.warn(e); bench.show({ say: "Something went wrong here. You can leave the experiment; nothing else is affected." }); });
  return handle;
}
