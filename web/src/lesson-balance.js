// Does water run downhill? The sea beside the Gulf Stream is a hill. One says which way a float will go,
// lets it go, and then takes the world apart: how fast the Earth turns, how steep the hill is, how much
// friction there is, where the float starts. Afterwards the same arrow is held against the model's own
// currents, anywhere on Earth, and against real buoys.
//
// The float is a thought experiment (balance.js): one body of water on the model's sea surface, held
// still, with three forces. The currents it is compared with come from the model and know nothing of it.
import { el } from "./ui.js";
import { slopeAt, balanceFlow, dropParcel, turnBetween, coriolis, G, DRAG } from "./balance.js";
import { n0 } from "./stops.js";
import { hoursOf } from "./artifacts.js";
import { HUE, Forces, figure } from "./diagram.js";
import { slider } from "./stage.js";

const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), D = Math.PI / 180, unit = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };
const button = (text, fn, props = null) => { const b = el("button", props, text); b.addEventListener("click", fn); return b; };
const FLOAT = [37.84, -68.88], TALL = 250000, LOOK = { toward: 62, lean: 50 };      // on the flank of the stream, where the slope is steep and even
const ELSEWHERE = [["the Gulf Stream", 37.84, -68.88, 1.5], ["south of Africa", -40.5, 17, 1.6], ["the equator", 0.4, -140, 1.7], ["the Southern Ocean", -45.5, 60, 1.7]];
// A guess in words: angle to the push down the slope, degrees clockwise.
export const meant = (off) => (Math.abs(off) < 40 ? "down" : Math.abs(off) > 140 ? "up" : off > 0 ? "right" : "left");

export class Balance {
  static STEPS = [["where", "the hill"], ["guess", "a guess"], ["try", "let go"], ["sea", "the model's sea"], ["buoys", "real buoys"]];
  constructor(core, stage, handle) { Object.assign(this, { core, stage, handle, step: null, mine: null, spin: 1, steep: 1, drag: 1, at: FLOAT, from: FLOAT, clock: 0, hold: 0, idle: 0, trails: [], goals: {}, s: 0, sample: true, t: 0 }); }
  height = (lat, lon) => this.core.layers?.sample("height", lat, lon)?.[0] ?? NaN;

  async begin() {
    const { core } = this;
    core.S.tall.hills = TALL; core.setScene({ surface: "height", shape: "hills", current: false }, { fresh: true }); core.flyTo(34, -62, Math.min(core.fitted, 2.6));
    this.stage.show({ step: "where", kind: "model", ask: "Is the sea flat?", say: "Fetching the height of the sea…", tool: [], facts: [], acts: [] });
    await core.loadLayers(["height", "ground"]); if (this.over) return;
    if (!core.layers?.get("height")) throw new Error("It needs the heights of the sea, and they did not arrive.");
    this._slope(); this.ready = true; this.go("where");
  }
  _slope() { const s = slopeAt(this.height, ...this.from); if (!s) return false; this.slope = s; this.down = s.map((x) => -x); this.up = unit(s); this.right = [this.up[1], -this.up[0]]; this.flow = balanceFlow(s, this.from[0]); return true; }
  look(far = this.core.mobile ? 0.36 : 0.25) { this.core.travel(this.from, { look: { ...LOOK, far } }); }

  go(step) {
    if (!this.ready || this.over) return;
    const { core, stage } = this, was = this.step; this.step = step; this.idle = 0; this.press_ = core.touch ? "Tap" : "Press"; core.S.trail = 1;
    if (step === "where") {
      core.setScene({ surface: "height", shape: "hills", current: false }); core.S.tall.hills = 120000; core.untilt(); core.flyTo(37.5, -66, core.mobile ? 1.5 : 1.42); this._profile();
      stage.show({ step, kind: "model", ask: "The sea has a hill in it", say: [`Off the American coast the water stands about a metre higher on the ocean side of the Gulf Stream than on the coast side. On the globe it is drawn ${n0(120000)} times too tall.`, "Lead the mark across it."], tool: [this.figure], acts: [["go down to the slope", () => this.go("guess"), true]] });
    } else if (step === "guess") {
      core.setScene({ surface: "height", shape: "hills", current: false }); core.S.tall.hills = TALL; if (was !== "try") { this.from = FLOAT; this._slope(); this.look(); }
      const words = [["down", "down the slope"], ["left", "along it, high side on its right"], ["right", "along it, high side on its left"], ["up", "up the slope"]];
      this.picks = words.map(([id, t]) => { const b = button(t, () => { this.aim({ down: this.down, up: this.up, left: this.right.map((x) => -x), right: this.right }[id]); }, { "aria-pressed": "false" }); b.dataset.id = id; return b; });
      stage.show({ step, kind: "thought", ask: "Which way will the float go?", say: [`It lies on the side of the hill, at rest, on the real, turning Earth. Pull an arrow out of it, press the sea where you think it will go, or choose:`], tool: [el("div", { class: "l-picks" }, this.picks)], facts: [],
        acts: this.mine ? this._letGo() : [], now: "" });
      if (this.mine) this.aim(this.mine);
    } else if (step === "try") {
      core.setScene({ surface: "height", shape: "hills", current: false }); if (!["guess", "try"].includes(was)) { core.S.tall.hills = TALL; this.look(); }
      if (was === "guess") { this.spin = 1; this.steep = 1; this.drag = 1; this.trails = []; } this._bench(); this.run(); this.told = null;
    } else if (step === "sea") {
      core.setScene({ current: true }); core.S.trail = 0.55; this.at = this.from; this.told = null; this.keep = null;
      if (!core.tilt || core.tilt.goal !== 1) { core.S.tall.hills = 100000; core.flyTo(...this.at, 1.5); }
      stage.show({ step, kind: "model", ask: "Does the model's sea obey?", say: "", tool: [el("div", { class: "l-places" }, ELSEWHERE.map(([name, la, lo, d]) => button(name, () => { core.untilt(); core.S.tall.hills = 100000; core.flyTo(la, lo, d); this.at = [la, lo]; })))], facts: [], acts: [["ask the real buoys", () => this.go("buoys"), true]] });
    } else if (step === "buoys") this._askBuoys();
  }

  // ---------------------------------------------------------------- the hill: a figure one can walk across
  _profile() {
    if (this.figure) return;
    const W = 336, H = 128, c = figure(W, H, "Height of the sea along a line of 600 km across the stream"), d = this.up, lo = FLOAT[0], line = [];
    this.place = (x) => [lo + (x * d[1]) / 111.2, FLOAT[1] + (x * d[0]) / (111.2 * Math.cos(lo * D))];
    for (let x = -300; x <= 300; x += 10) { const z = this.height(...this.place(x)); if (Number.isFinite(z)) line.push([x, z]); }
    const zs = line.map((p) => p[1]), a = Math.min(...zs), b = Math.max(...zs), X = (x) => W / 2 + (x / 300) * (W / 2 - 14), Y = (z) => 88 - ((z - a) / (b - a)) * 62; this.x = -120; this.rise = b - a;
    this._drawProfile = () => {
      const g = c.pen(), z = this.height(...this.place(this.x)); g.beginPath(); line.forEach(([x, q], i) => (i ? g.lineTo(X(x), Y(q)) : g.moveTo(X(x), Y(q)))); g.lineTo(X(300), 108); g.lineTo(X(-300), 108); g.closePath(); g.fillStyle = "#10333d"; g.fill();
      g.beginPath(); line.forEach(([x, q], i) => (i ? g.lineTo(X(x), Y(q)) : g.moveTo(X(x), Y(q)))); g.strokeStyle = "#9fe6ea"; g.lineWidth = 1.8; g.stroke();
      g.fillStyle = "rgba(255,255,255,.5)"; g.fillRect(X(this.x) - 0.5, 14, 1, 94); g.beginPath(); g.arc(X(this.x), Y(z), 6, 0, 7); g.fillStyle = "#fff"; g.fill();
      g.fillStyle = "#e9f3f2"; g.textAlign = this.x > 150 ? "right" : "left"; g.fillText(`${z < 0 ? "−" : "+"}${Math.abs(z).toFixed(2)} m`, X(this.x) + (this.x > 150 ? -11 : 11), 22); g.fillStyle = "#93a0a8"; g.textAlign = "left"; g.fillText("towards the coast", 14, 123); g.textAlign = "right"; g.fillText("600 km, towards the open sea", W - 14, 123);
    };
    const lead = (e) => { this.x = clamp(((c.where(e)[0] - W / 2) / (W / 2 - 14)) * 300, -300, 300); this.walked = true; this._drawProfile(); this._walk(); };
    c.classList.add("live"); c.tabIndex = 0; c.setAttribute("role", "slider"); c.addEventListener("pointerdown", (e) => { e.preventDefault(); try { c.setPointerCapture(e.pointerId); } catch { /* synthetic */ } lead(e); }); c.addEventListener("pointermove", (e) => { if (e.buttons) lead(e); });
    c.addEventListener("keydown", (e) => { const k = { ArrowLeft: -10, ArrowRight: 10 }[e.key]; if (!k) return; e.preventDefault(); e.stopPropagation(); this.x = clamp(this.x + k, -300, 300); this.walked = true; this._drawProfile(); this._walk(); });
    this.figure = c; this._drawProfile();
  }
  _walk() { const z = this.height(...this.place(this.x)), near = (d) => this.height(...this.place(clamp(this.x + d, -300, 300))), s = ((near(15) - near(-15)) / 30) * 100, t = Math.abs(s); this.figure.setAttribute("aria-valuetext", `${z.toFixed(2)} m`); this.stage.show({ now: t > 0.6 ? `Steep here: ${t.toFixed(1)} m in 100 km. On land you would not notice it.` : t > 0.2 ? `${n0(t * 100)} cm in 100 km.` : "Nearly level here." }); }

  // ---------------------------------------------------------------- the guess
  _letGo() { return [["let it go", () => this.go("try"), true], ["undo", () => { this.mine = null; this.picks.forEach((b) => b.setAttribute("aria-pressed", "false")); this.stage.show({ acts: [], now: "" }); }]]; }
  aim(v) {
    if (this.step !== "guess") return;
    const first = !this.mine; this.mine = unit(v); const m = meant(turnBetween(this.down, this.mine)); this.picks.forEach((b) => b.setAttribute("aria-pressed", `${b.dataset.id === m}`));
    this.stage.show({ now: { down: "You say: down the slope.", up: "You say: up the slope.", left: "You say: along the slope, with the high water on its right.", right: "You say: along the slope, with the high water on its left." }[m], ...(first ? { acts: this._letGo() } : {}) });
  }
  _toward(x, y) { const p = this.core.locate(...this.from); if (!p) return null; const v = [x - p[0], y - p[1]]; return Math.hypot(...v) > 14 ? this.core.ink.bearingOf(...this.from, v) : null; }

  // ---------------------------------------------------------------- letting go, and changing the world
  _bench() {
    const turning = (k) => (k === 0 ? "stands still" : k === 1 ? "turns as it does" : k < 0 ? `turns backwards at ${Math.round(-100 * k)} %` : `turns at ${Math.round(100 * k)} %`);
    this.forces ||= new Forces();
    const set = (k) => (x) => { this._keep(); this[k] = x; this.run(); };
    this.sliders = { spin: slider("The Earth", { real: 100, min: -100, max: 100, step: 10, value: 100 * this.spin, say: (x) => turning(x / 100), set: (x) => set("spin")(x / 100) }), steep: slider("The slope is", { real: 100, min: 20, max: 300, step: 20, value: 100 * this.steep, say: (x) => (x === 100 ? "as steep as it is" : `${(x / 100).toFixed(1)} times as steep`), set: (x) => set("steep")(x / 100) }),
      drag: slider("Friction", { min: 0, max: 10, step: 1, value: this.drag, say: (x) => (x === 0 ? "none" : x === 1 ? "stops it in about a day" : `${x} times that`), set: set("drag") }) };
    this.list = el("ul", { class: "l-goals" }, [["down", "Make it run straight down."], ["other", "Make it run along the slope the other way."], ["leak", "Let the Earth turn as it does, and still make it lose height."]].map(([id, t]) => { const n = el("li", null, t); n.dataset.id = id; n.classList.toggle("done", !!this.goals[id]); return n; }));
    this.stage.show({ step: "try", kind: "thought", tool: [el("div", { class: "l-bench" }, this.forces.cv, el("div", null, Object.values(this.sliders))), this.list], facts: [],
      acts: [["to the model's sea", () => this.go("sea"), true], ["again", () => { this.clock = this.hold = 0; }], ["as it was", () => { this.spin = this.steep = this.drag = 1; this.from = FLOAT; this._slope(); this.trails = []; this.sliders.spin.put(100); this.sliders.steep.put(100); this.sliders.drag.put(1); this.run(); }]] });
  }
  _keep() { if (this.path?.length > 30 && this.shown > 30) { const key = `${this.spin}|${this.steep}|${this.drag}|${this.from}`; if (!this.trails.some((t) => t.key === key)) this.trails.push({ key, path: this.path.filter((_, i) => i % 6 === 0).map((p) => [p.lat, p.lon]) }); if (this.trails.length > 4) this.trails.shift(); } }
  // Work out the way of the float under the present conditions, and what is to be said about it.
  run() {
    const h = (a, b) => this.steep * this.height(a, b); this.clock = this.hold = this.shown = 0;
    this.path = dropParcel(h, ...this.from, { spin: this.spin, hours: this.spin ? 60 : 15, drag: Math.max(1e-7, this.drag * DRAG) });
    const a = this.path[0], b = this.path.at(-1) || a; if (!a) return;
    const km = [(b.lon - a.lon) * 111.2 * Math.cos(a.lat * D), (b.lat - a.lat) * 111.2], off = turnBetween(this.down, km), end = this.height(b.lat, b.lon), fell = this.height(a.lat, a.lon) - end; this.off = off;
    this.met = { down: this.spin === 0 && Math.abs(off) < 40, other: this.spin < 0 && Math.abs(Math.abs(off) - 90) < 50, leak: this.spin === 1 && this.drag >= 6 }; this.words();
  }
  words() {
    const { spin, steep, drag } = this, m = this.mine && meant(turnBetween(this.down, this.mine)), south = this.from[0] < 0, plain = steep === 1 && drag === 1, key = `${spin}|${steep}|${drag}|${this.from}`; if (key === this.told) return; this.told = key;
    const first = !this.seen && spin === 1 && plain; let ask, say;
    if (spin === 1 && plain) {
      const real = south ? "right" : "left";
      ask = !m ? "It runs along the hill" : m === real ? "It runs along the hill, as you said" : "It runs along the hill";
      say = [first && m ? { down: "It set out down the slope, as you said, and was turned aside.", up: "It never climbed. It set out down the slope and was turned aside.", [real]: "It set out down the slope and was turned aside until the high water lay on its right.", [real === "left" ? "right" : "left"]: "Along the slope was right. Only the other way round." }[m] : "It sets out down the slope, is turned aside, and ends up running along it.", "What holds it up there? Change the world and find out."];
    } else if (spin === 0) { ask = "Straight down"; say = [`${m === "down" ? "This is the world you had in mind. " : ""}On an Earth that stood still the sea could not keep a hill. The water would run off it within days.`, "So it is the turning that holds it. Give a little of it back."]; }
    else if (spin < 0) { ask = "Along the hill, the other way"; say = ["Turned backwards, the Earth pulls moving water to the left instead of the right. South of the equator the ground really does turn that way under the sea, and currents there keep the high water on their left."]; }
    else if (drag >= 6) { ask = "Friction lets it slide"; say = ["Now it loses height even though the Earth turns. Friction slows it, slow water is pulled aside less, and the push wins a little. In the open sea there is hardly any friction. In the last metres above the floor, and right under the wind, there is."]; }
    else if (drag === 0) { ask = "Nothing to settle it"; say = ["Without friction it overshoots, swings back, and goes on in loops along the slope. Drifting buoys do write such loops after a storm."]; }
    else if (steep !== 1) { ask = steep > 1 ? "Steeper, so faster" : "Flatter, so slower"; say = [`The push is ${steep.toFixed(1)} times as strong, and the float settles at about ${steep.toFixed(1)} times the speed. Only then is it pulled aside hard enough to hold against the push. So the slope of the sea tells how fast the water runs. Satellites read currents that way.`]; }
    else { ask = "It depends on the turning"; say = [`The push down the slope has not changed. But the pull of the turning Earth grows with the speed of the water and with the speed of the turning. At ${Math.round(100 * spin)} % the float ${Math.abs(this.off) < 60 ? "gets a good way down" : "is still turned aside"}${Math.abs(this.off) < 60 ? " before it is turned aside" : ""}.`]; }
    if (first) this.seen = true;
    this.stage.show({ ask, say });
  }
  _scene_try(dt) {
    const path = this.path; if (!path?.length) { this.stage.show({ now: "There is no water here in the model. Drag the float back to the sea." }); return; }
    const last = path.at(-1).h; if (!this.lifted) this.clock = Math.min(last, this.clock + dt * (this.spin ? 8 : 3));
    if (this.clock >= last && (this.hold += dt) > 2.5) { this._keep(); this.clock = this.hold = 0; }
    const i = Math.min(path.length - 1, Math.round(this.clock * 6)), p = (this.now = path[i]); this.shown = Math.max(this.shown, i);
    const v = Math.hypot(p.u, p.v), fall = 100 * (this.height(...this.from) - this.height(p.lat, p.lon)), up = unit([p.sx, p.sy]), right = [up[1], -up[0]];
    this.forces.show({ push: G * Math.hypot(p.sx, p.sy), f: coriolis(p.lat, this.spin), drag: this.drag * DRAG, v: [p.u * right[0] + p.v * right[1], p.u * up[0] + p.v * up[1]] });
    this.stage.fact([[HUE.water, `after ${Math.round(p.h)} hours`, `${v.toFixed(1)} m/s`], [null, fall < -0.5 ? "higher by" : "down the hill by", `${Math.abs(fall).toFixed(0)} cm`]]);
    if (this.clock > 0.7 * last) for (const [id, ok] of Object.entries(this.met)) if (ok && !this.goals[id]) { this.goals[id] = true; [...this.list.children].find((n) => n.dataset.id === id)?.classList.add("done"); }
  }

  // ---------------------------------------------------------------- the model's sea: the same arrow, held against its currents
  compare(lat, lon) {
    const s = slopeAt(this.height, lat, lon), uv = this.core.uv("ocean", lat, lon, true); if (!s || !uv || !Number.isFinite(uv[0])) return null;
    const b = balanceFlow(s, lat); return { slope: s, steep: Math.hypot(...s), balance: b, vb: Math.hypot(...b), model: uv, v: Math.hypot(...uv), off: turnBetween(b, uv), miss: Math.hypot(b[0] - uv[0], b[1] - uv[1]) };
  }
  verdict(q) {
    const off = Math.abs(q.off), ok = off < 30 && q.miss < 0.5 * Math.max(q.v, q.vb);
    if (Math.abs(this.at[0]) < 5) return "Near the equator the turning Earth hardly pulls sideways at all. No slope can be held that way, and the formula breaks down. Here wind, and waves along the equator, rule the currents.";
    if (q.v < 0.08 && q.vb < 0.08) return "Hardly any slope, hardly any current. Try where the hills are steep.";
    if (ok) return "Here they agree: slope and turning explain this current.";
    if (off < 30) return `Right direction, wrong speed. ${q.vb > q.v ? "Where a stream curves around a high it can be faster than balance, and around a low slower." : "Curved streams and wind add to it."} The grid also smooths the slope.`;
    return "Not here. The wind drives the top few metres its own way, and small, fast eddies are not in balance. Coasts and shallow water break it too.";
  }
  _scene_sea() {
    const q = (this.q = this.compare(...this.at)), key = `${this.at.map((x) => x.toFixed(2))}|${!!q}`; const move = `${this.core.touch ? "Tap" : "Press"} anywhere, or drag the mark, and find a place where they disagree.`;
    if (!q) { this.stage.fact([]); if (key !== this.told && this.core.value("cspeed", ...this.at) !== null) { this.told = key; const t = this.core.stateOf(NaN, ...this.at).text || "no data here"; this.stage.show({ say: move, now: `${t[0].toUpperCase()}${t.slice(1)}.` }); } return; }
    const m = q.steep * 1e5; this.stage.fact([[HUE.push, "slope of the sea", `${m < 1 ? `${Math.round(m * 100)} cm` : `${m.toFixed(2)} m`} in 100 km`], [HUE.balance, "current by balance", q.vb > 9.9 ? "impossibly fast" : `${q.vb.toFixed(2)} m/s`], [HUE.model, "current in the model", `${q.v.toFixed(2)} m/s`], [null, "between the two", `${Math.round(Math.abs(q.off))}°`]]);
    if (key !== this.told) { this.told = key; this.stage.show({ say: [`The violet arrow is worked out from the slope and the turning alone. The green one is what the model's water does. Nobody told one about the other.`, move], now: this.verdict(q) }); }
  }

  // ---------------------------------------------------------------- real buoys
  async _askBuoys() {
    const { core, stage } = this; core.setScene({ current: true }); core.untilt(); core.S.trail = 0.35; core.S.tall.hills = 60000; core.flyTo(33, -52, 2.05);
    stage.show({ step: "buoys", kind: "measured", ask: "Do real buoys do it too?", say: this.buoys ? undefined : "Fetching the tracks…", tool: [], facts: [], acts: [["back to the globe", () => this.handle.leave(), true]] });
    if (!this.buoys) {
      try {
        const { loadDrifters } = await import("./drifters.js"), { positionAt, distanceKm } = await import("./release.js"), d = await loadDrifters("data/drifters.json"), t = hoursOf("2022-01-05T12:00:00Z");
        this.buoys = d.drifters.map((b) => {       // motion over two days around the moment of the heights
          const p = positionAt(b.observed, t - 24), q = positionAt(b.observed, t + 24), m = positionAt(b.observed, t); if (!p || !q || !m) return null;
          const s = Math.abs(m[0]) > 5 ? slopeAt(this.height, ...m) : null, e = distanceKm(m[0], p[1], m[0], q[1]) * Math.sign((((q[1] - p[1]) + 540) % 360) - 180), n = (q[0] - p[0]) * 111.2, v = (Math.hypot(e, n) * 1000) / 172800;
          return s && { at: m, v, move: [e, n], off: turnBetween(balanceFlow(s, m[0]), [e, n]), down: turnBetween(s.map((x) => -x), [e, n]), track: b.observed.filter((o) => Math.abs(o.tH - t) <= 24).map((o) => [o.lat, o.lon]) };
        }).filter(Boolean);
      } catch (e) { console.warn(e); if (!this.over && this.step === "buoys") stage.show({ say: "The buoys could not be loaded. Everything else here works without them." }); return; }
    }
    if (this.over || this.step !== "buoys") return;
    this.least = 0.2; this.petals = figure(336, 168, "Directions of the buoys relative to the slope");
    stage.show({ tool: [this.petals, slider("Only buoys faster than", { min: 0, max: 0.6, step: 0.05, value: this.least, say: (x) => `${x.toFixed(2)} m/s`, set: (x) => { this.least = x; this._rose(); } })] }); this._rose();
  }
  // How far each buoy's course lay from downhill: the petals.
  _rose() {
    const list = this.buoys.filter((b) => b.v > this.least), share = (f) => Math.round((100 * list.filter(f).length) / Math.max(1, list.length)), c = this.petals, g = c.pen(), n = 12, cnt = Array(n).fill(0), cx = c.W / 2, cy = c.H / 2 + 1, R = 60;
    for (const b of list) cnt[Math.floor((((b.at[0] < 0 ? -b.down : b.down) + 15 + 360) % 360) / 30) % n]++;       // the southern half is mirrored, so both agree
    const most = Math.max(1, ...cnt); for (const r of [0.5, 1]) { g.strokeStyle = "#26303c"; g.beginPath(); g.arc(cx, cy, R * r, 0, 7); g.stroke(); }
    cnt.forEach((v, i) => { const a = i * 30 * D, r = 8 + (R - 8) * Math.sqrt(v / most); g.fillStyle = Math.abs(i * 30 - 90) <= 45 ? HUE.balance : HUE.buoy; g.globalAlpha = 0.85; g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, v ? r : 0, a + Math.PI / 2 - 14 * D, a + Math.PI / 2 + 14 * D); g.fill(); });
    g.globalAlpha = 1; g.textBaseline = "middle"; g.textAlign = "center"; g.fillStyle = HUE.push; g.fillText("downhill", cx, cy + R + 12); g.fillStyle = "#93a0a8"; g.fillText("uphill", cx, cy - R - 11); g.fillStyle = HUE.balance; g.textAlign = "right"; g.fillText("along, as", cx - R - 10, cy - 8); g.fillText("balance says", cx - R - 10, cy + 8); g.fillStyle = "#93a0a8"; g.textAlign = "left"; g.fillText("along, the", cx + R + 10, cy - 8); g.fillText("other way", cx + R + 10, cy + 8);
    this.stage.show({ say: [`${list.length} drifting buoys moved faster than that on 4 to 6 January. ${share((b) => Math.abs(b.off) < 45)} % went along the hillside, within 45° of balance, and ${share((b) => Math.abs(b.down) < 45)} % went downhill. By chance it would be 25 % each.`, "Their tracks are measured. The slopes beneath them are the model's, and waves, wind and tides push a buoy too. That is why the petals are wide."] });
  }

  // ---------------------------------------------------------------- hands
  _movable() { return this.step === "try" ? this.from : this.step === "sea" ? this.at : null; }
  press(x, y, finger) {
    if (!this.ready) return null;
    const reach = finger ? 44 : 26, near = (ll) => { const p = ll && this.core.locate(...ll); return !!p && Math.hypot(x - p[0], y - p[1]) < reach; };
    if (this.step === "guess" && near(this.from)) { const pull = (a, b) => { const to = this._toward(a, b); if (to) this.aim(to); else this.stage.show({ now: "Pull further, then the arrow appears." }); }; return { move: pull, end: (a, b, off) => { if (!off) pull(a, b); } }; }
    if (this.step === "try" && (near(this.from) || near(this.now && [this.now.lat, this.now.lon]))) { this._keep(); this.lifted = true; const put = (a, b) => this._put(this.core.pickAt(a, b)); return { move: put, end: () => { this.lifted = false; this.clock = this.hold = 0; } }; }
    if (this.step === "sea" && near(this.at)) { const put = (a, b) => { const ll = this.core.pickAt(a, b); if (ll) this.at = ll; }; return { move: put, end: () => {} }; }
    if (this.step === "where" && near(this.place(this.x))) return { move: (a, b) => { const ll = this.core.pickAt(a, b); if (!ll) return; const e = (ll[1] - FLOAT[1]) * 111.2 * Math.cos(FLOAT[0] * D), n = (ll[0] - FLOAT[0]) * 111.2; this.x = clamp(e * this.up[0] + n * this.up[1], -300, 300); this.walked = true; this._drawProfile(); this._walk(); }, end: () => {} };
    return null;
  }
  _put(ll) { if (!ll) return; const was = this.from; this.from = ll; if (!this._slope() || !Number.isFinite(this.height(...ll))) { this.from = was; this._slope(); this.stage.show({ now: "That is land, or water the model does not have. The float stays where it was." }); return; } this.stage.show({ now: "" }); this.run(); }
  grip(x, y) { const at = { guess: this.from, try: this.now && [this.now.lat, this.now.lon], sea: this.at, where: this.place?.(this.x) }[this.step], p = at && this.core.locate(...at); return !!p && Math.hypot(x - p[0], y - p[1]) < 26; }
  tap(ll, x, y) {
    if (!this.ready) return true;
    if (this.step === "guess") { const to = this._toward(x, y); if (to) this.aim(to); else this.stage.show({ now: "That is the float itself. Press the sea beside it, where you think it will go." }); }
    else if (this.step === "try" && ll) { this._keep(); this._put(ll); }
    else if (this.step === "sea" && ll) this.at = ll;
    return true;
  }

  frame(dt) {
    this.t += dt; if (!this.ready) return; this.idle += dt;
    if (this.step === "try") this._scene_try(dt); else if (this.step === "sea") this._scene_sea();
    else if (this.step === "where" && !this.walked && !this.core.cam.fly) { this.x = -120 + 130 * Math.sin(Math.min(6, this.idle) * 0.9); this._drawProfile(); }       // it shows by itself what can be moved
  }
  ring(pen, ll) { const t = (this.t / 1.5) % 1; pen.dot(...ll, { r: 9 + 18 * t, fill: null, ring: `rgba(255,255,255,${0.6 * (1 - t)})` }); }
  ink(pen) {
    if (!this.ready) return; const { core } = this, big = core.mobile ? 0.8 : 1;
    if (this.step === "where") { pen.path([-300, -200, -100, 0, 100, 200, 300].map(this.place), { color: "rgba(255,255,255,0.7)", width: 1.4, dash: [4, 4] }); pen.dot(...this.place(this.x), { r: 6, fill: "#fff", ring: "#04060a", width: 1.5 }); return; }
    if (this.step === "guess" || this.step === "try") {
      const side = (s) => [this.from[0] + (s * 190 * this.up[1]) / 111, this.from[1] + (s * 190 * this.up[0]) / 88];
      for (const [s, t] of [[1, "high"], [-1, "low"]]) { const p = core.locate(...side(s)); if (p) pen.text(t, p[0], p[1], { slope: 14, size: 18, align: "center", color: "#e9f3f2" }); }
    }
    if (this.step === "guess") {
      pen.dot(...this.from, { r: 6.5, fill: "#fff", ring: "#04060a", width: 1.5 });
      if (this.mine) pen.arrowAt(...this.from, this.mine, 92 * big, { color: HUE.you, width: 3, head: 13, label: "your guess" });
      else { this.ring(pen, this.from); if (this.idle > 2.5) { const a = this.idle * 0.7, grow = Math.min(1, (this.idle - 2.5) / 1.2); pen.arrowAt(...this.from, [Math.sin(a), Math.cos(a)], (30 + 50 * grow) * big, { color: "rgba(242,85,155,0.5)", width: 2.2, head: 11, dash: [5, 5] }); } }       // what one can do, shown
    }
    if (this.step === "try" && this.now) {
      const p = this.now, v = Math.hypot(p.u, p.v), k = 64 / 1.3e-4, len = (x) => clamp(x * k * big, 4, 120);
      for (const g of this.trails) pen.path(g.path, { color: "rgba(255,255,255,0.28)", width: 1, dash: [3, 4] });
      if (this.mine) pen.arrowAt(...this.from, this.mine, 46, { color: HUE.you, width: 1.5, dash: [4, 4] });
      pen.path(this.path.slice(0, Math.round(p.h * 6) + 1).map((q) => [q.lat, q.lon]), { color: "#fff", width: 2.2, fade: true }); pen.dot(...this.from, { r: 4, fill: null, ring: "rgba(255,255,255,0.8)", width: 1.4 });
      pen.arrowAt(p.lat, p.lon, [-p.sx, -p.sy], len(G * Math.hypot(p.sx, p.sy)), { color: HUE.push, width: 2.4, label: "push" });
      const f = Math.abs(coriolis(p.lat, this.spin)) * v; if (f > 4e-6) pen.arrowAt(p.lat, p.lon, coriolis(p.lat, this.spin) > 0 ? [p.v, -p.u] : [-p.v, p.u], len(f), { color: HUE.turn, width: 2.4, label: "turning" });
      pen.dot(p.lat, p.lon, { r: 6, fill: "#fff", ring: "#0a0f16", width: 1.5 }); if (this.clock < 3 && !this.moved) this.ring(pen, [p.lat, p.lon]);
    }
    if (this.step === "sea") {
      pen.dot(...this.at, { r: 6, fill: "#fff", ring: "#0a0f16", width: 1.5 }); const q = this.q; if (!q) return;
      const most = 96 * big, top = Math.max(q.v, Math.min(q.vb, 3), 0.15), l = (v) => clamp((most * v) / top, 6, most), apart = Math.abs(q.off) > 14;
      pen.arrowAt(...this.at, q.slope.map((x) => -x), 34, { color: HUE.push, width: 1.8, label: "downhill" }); if (this.mine && this.at === this.from) pen.arrowAt(...this.at, this.mine, 70, { color: HUE.you, width: 1.5, dash: [4, 4], label: "your guess" });
      pen.arrowAt(...this.at, q.balance, l(q.vb), { color: HUE.balance, width: 5, head: 15, label: apart ? "balance" : null }); pen.arrowAt(...this.at, q.model, l(q.v), { color: HUE.model, width: 2, head: 9, label: apart ? "model" : "balance and model" });
    }
    if (this.step === "buoys" && this.buoys) for (const b of this.buoys) { if (b.v < (this.least ?? 0.2)) continue; const c = Math.abs(b.off) < 45 ? HUE.balance : HUE.buoy; pen.path(b.track, { color: c, width: 1.6 }); pen.arrowAt(...b.at, b.move, 12 + 22 * Math.min(1, b.v), { color: c, width: 1.8, head: 8 }); }
  }
  end() {}
}
