// Pieces that any page around the engine needs: the clock, the readings at a place, what a cut or a
// patch of dye has to say, the release lab, experiments, the divider between forecast and reference.
// They bring their behaviour and plain markup (base.css); where they stand is the page's business.
import { el, setChildren, oceanStepLabel } from "./ui.js";
import { fmtLat, fmtLon } from "./geo.js";
import { SURFACES, clockOf } from "./scene.js";
import { LESSONS } from "./lesson-list.js";
import { fmtTime } from "./core.js";
import { n0 } from "./stops.js";

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const $ = (id) => document.getElementById(id);
export const button = (text, fn, props = null) => { const b = el("button", props, text); b.addEventListener("click", fn); return b; };
// A button that is held, not pressed: set(true) as long as the hand is on it. It says so in small words and has a colour of its own,
// and whoever lets go too soon is told. A click that no hand made (a screen reader's) holds it for a while.
export function holder(label, set, hint = "press and hold") {
  const say = el("small", null, hint), b = el("button", { class: "hold", type: "button", "aria-pressed": "false" }, el("span", null, label, say)); let since = 0, timer = 0;
  const hold = (v) => {
    if (v === since > 0) return; const long = v ? 0 : performance.now() - since; since = v ? performance.now() : 0; clearTimeout(timer); b.classList.toggle("on", v); b.setAttribute("aria-pressed", `${v}`);
    if (v) { say.textContent = "keep holding"; timer = setTimeout(() => { say.textContent = "now let go"; }, 3000); } else if (long < 600) { say.textContent = "keep it pressed"; timer = setTimeout(() => { say.textContent = hint; }, 3500); } else say.textContent = hint;
    navigator.vibrate?.(v ? 20 : 8); set(v);
  };
  let hand = 0; b.addEventListener("pointerdown", (e) => { if (e.button) return; hand = e.timeStamp; try { b.setPointerCapture(e.pointerId); } catch { /* synthetic */ } hold(true); }); for (const n of ["pointerup", "pointercancel", "lostpointercapture", "blur", "keyup"]) b.addEventListener(n, () => hold(false));
  b.addEventListener("keydown", (e) => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); e.stopPropagation(); if (!e.repeat) hold(true); } }); b.addEventListener("contextmenu", (e) => e.preventDefault());
  b.addEventListener("click", (e) => { if (e.detail || e.timeStamp - hand < 1000) return; hold(true); setTimeout(() => hold(false), 4000); }); return b;
}
export const km = (x) => `${n0(x < 100 ? x : Math.round(x / 10) * 10)} km`;
export const setText = (n, t) => { if (n.textContent !== t) n.textContent = t; };

// The one panel that comes when something is asked for. The most particular thing is shown:
// an experiment, the lab, a cut, dye, a place. onChange(name or null) when that changes.
// place(ll): what else the page can do at a place, [[label, fn, main?], ...]. sure(run, thing): asked how sure the way of a thing is.
export function mountPanels(core, host, { onChange = () => {}, place: also = () => [], sure: sureOf = () => {} } = {}) {
  const box = (id, label) => el("section", { id, class: "panel", "aria-label": label, hidden: "" });
  const place = box("place", "Values at this place"), dye = box("dye", "Dye"), cut = box("cut", "Cut through the Earth"), lab = box("lab", "Release lab"), lesson = box("lesson", "Experiment");
  setChildren(lab, el("div", { class: "head" }, el("span", null, "release lab"), el("button", { id: "lab-close", "aria-label": "close the release lab" }, "×")), el("div", { class: "seg", id: "lab-modes", role: "group", "aria-label": "experiment" }),
    el("p", { id: "lab-ask" }), el("div", { id: "lab-examples" }), el("div", { id: "lab-body", "aria-live": "off" }), el("canvas", { id: "lab-chart", role: "img", hidden: "" }), el("div", { class: "note", id: "lab-note" }), el("button", { id: "lab-open", hidden: "" }));
  setChildren(host, lesson, lab, cut, dye, place);

  // ---- a place. A row's name puts that quantity on the globe.
  const SHOW = { pred: "wspeed", ref: "wspeed", ocean: "cspeed", height: "height", push: "push", stretch: "stretch", floor: "floor", geoid: "geoid" };
  const rows = el("div", { class: "rows" }), where = el("span"), acts = el("div", { class: "acts" });
  setChildren(place, el("div", { class: "head" }, where, button("×", () => core.setPicked(null), { "aria-label": "forget this place" })), rows, acts);
  function renderPlace() {
    const [lat, lon] = core.S.picked, list = core.readings(lat, lon);
    setText(where, `${fmtLat(lat)}  ${fmtLon(lon)}`);
    const gap = list.find((r) => r.state === "gap" || r.state === "edge");
    const shown = list.filter((r) => r.state !== "gap" && r.state !== "edge" && r.state !== "land");
    const key = shown.map((r) => r.id).join() + (gap?.why || "");
    if (rows.dataset.key !== key) {
      rows.dataset.key = key;
      setChildren(rows, shown.map((r) => el("div", { class: "row" }, button(r.label, () => core.setScene({ surface: SHOW[r.id] }), { title: "show on the globe" }), el("b"), el("i"))), gap && el("p", { class: "why" }, `Sea: ${gap.why}.`));
    }
    shown.forEach((r, i) => { const n = rows.children[i]; setText(n.children[1], r.state === "loading" ? "…" : `${r.value} ${r.unit}`); setText(n.children[2], r.more); });
    const ink = core.pourable(lat, lon) && core.inkFor(lat, lon), all = ["height", "push", "stretch", "ground"].every((n) => core.layers?.get(n)), k = `${core.S.picked}${ink}${all}${!!core.cam.map}`;
    if (acts.dataset.key !== k) {
      acts.dataset.key = k;
      setChildren(acts, also(core.S.picked).filter(Boolean).map(([t, f, main]) => button(t, f, main ? { class: "main" } : null)), ink && button(ink === "air" ? "let smoke go" : "pour dye", () => core.pour(...core.S.picked, core.inkFor(...core.S.picked) === "air" ? 300 : 80)),
        !core.cam.map && button("cut here", () => core.openCut(core.offset(...core.S.picked, -1500, 0), core.offset(...core.S.picked, 1500, 0))), !all && button("all values", (e) => { setText(e.currentTarget, "fetching…"); core.loadLayers(["height", "push", "stretch", "ground"]); }));
    }
  }

  // ---- dye, and what else can be let go in its place (afloat.js). The names are written out here: that part comes when it is asked for.
  const dyeWords = el("p"), floatWords = el("p", { "aria-live": "polite" }), things = [["oil", "oil"], ["person", "a person"], ["raft", "a raft"]].map(([id, name]) => { const b = button(name, () => core.letGo(id), { "data-thing": id }); return b; });
  const sure = button("how sure?", () => sureOf(core.dye.run, core.afloat.thing)), longer = button("on to three days", () => core.letGo(core.afloat.thing, 72)), voice = el("p", { class: "voice" }), what = el("div", { class: "what" }, floatWords, el("div", { class: "acts" }, things), el("div", { class: "acts more" }, longer, sure), voice), dyeName = el("span", null, "dye");
  setChildren(dye, el("div", { class: "head" }, dyeName, button("×", () => core.washDye(), { "aria-label": "wash the dye away" })), dyeWords, what);
  function renderDye() {
    const d = core.dyeFacts(); if (!d) return;
    const lost = d.lost > 0.03 ? ` ${Math.round(100 * d.lost)} % met land or the edge of the data.` : "", a = core.afloat, f = a?.facts(), can = !d.air && d.error !== "land" && !!core.src.ref;
    setText(dyeName, d.air ? "smoke" : "dye");
    setText(dyeWords, d.error === "land" ? (d.air ? "No wind data here." : "Land, or no data: nothing to pour into.") : d.error ? `Stopped: ${d.error}` : d.long === undefined ? "…"
      : `${Math.round(d.hours)} hours. ${km(d.start)} across at first, now ${km(d.long)} by ${km(d.wide)}.${d.frozen ? " The current is held still." : ""}${lost}`);
    what.hidden = !can; if (!can) return;
    for (const b of things) { const id = b.dataset.thing, on = a?.busy ? a.busy === id : a?.thing === id; b.setAttribute("aria-pressed", `${on}`); b.classList.toggle("busy", a?.busy === id); }
    // A name never tells how sure one can be; the way to that is beside it.
    setText(floatWords, a?.error || (a?.busy ? "Fetching the wind of these days…" : !f ? "What if it were not water?" : f.hours < 1 ? `Both begin at the same place. The wind pushes only the ${f.thing}.`
      : `${{ oil: "The oil", person: "The person", raft: "The raft" }[f.thing]}${f.km === null ? "" : ` is ${km(f.km)} from the dye: that is the wind.`}${f.land > 0.005 ? ` ${f.land < 0.01 ? "Fewer than 1" : Math.round(100 * f.land)} of 100 specks met land.` : ""}`));
    longer.hidden = !(f?.thing === "oil" && a.hours < Math.min(72, core.dye.run.hours)); sure.hidden = !f;
    setText(voice, !f ? "" : f.thing === "oil" ? "Computed, not a forecast: currents and wind of January 2022. Oil also ages and mixes in, and that is left out." : "Computed, not a forecast: currents and wind of January 2022.");
  }

  // ---- a cut
  const cutTitle = el("h2"), cutText = el("p"), cutProbe = el("p", { class: "probe" }), cutActs = el("div", { class: "acts" });
  setChildren(cut, cutTitle, cutText, cutProbe, cutActs);
  let probed = null;
  function renderCut() {
    const c = core.cut; if (!c?.active || c.closing) return;
    const z = c.profile.map((p) => p.ground).filter((v) => v < 0), real = c.goal === 1, n = c.quakes.length, below = !c.below ? "" : ` ${c.below === n ? "All" : n0(c.below)} of them lie deeper than this picture reaches.`;
    setText(cutTitle, `${km(c.f.km)} through the Earth`);
    setText(cutText, real ? `Nothing is exaggerated now. The ocean is the film along the top. ${n ? `The rings are the ${n0(n)} earthquakes from 19 Nov–19 Dec 2026 (M4.5+), projected from up to ${c.quakeKm} km on either side at their measured depth.${below}` : "No listed earthquake from 19 Nov–19 Dec 2026 lies within 200 km of this cut."}`
      : !z.length ? "All of it land. Pull a thread across an ocean to see the water stand on its floor."
        : `The water is ${n0(-z.reduce((a, b) => a + b, 0) / z.length)} m deep on average and ${n0(-Math.min(...z))} m at most, averaged over ${core.cellKm()} km and drawn ${n0(c.goal)} times too tall. Its colour only means depth: these data say nothing about the water below the surface.`);
    setText(cutProbe, probed ? `${fmtLat(probed.lat)} ${fmtLon(probed.lon)}: ${probed.ground < 0 ? `seafloor ${n0(-probed.ground)} m down` : `land, ${n0(probed.ground)} m up`}` : "");
    if (cutActs.dataset.real !== `${real}`) {
      cutActs.dataset.real = `${real}`;
      setChildren(cutActs, button(real ? "tall again" : "true scale", () => core.cut.toScale(real ? core.cut.most : 1), { class: "main" }),
        button("copy as CSV", (e) => { const b = e.currentTarget; navigator.clipboard.writeText(core.cut.csv()).then(() => (b.textContent = "copied"), () => (b.textContent = "the browser refused")); }), button("close", () => core.closeCut()));
    }
  }
  core.on("probe", (at) => { const c = core.cut; c.probe = at ? at.x : null; probed = at && c.profile[Math.round(at.x * (c.profile.length - 1))]; renderCut(); });

  let was = null;
  const current = () => (core.lesson ? "lesson" : core.lab?.active ? "lab" : core.cut?.active && !core.cut.closing ? "cut" : core.dye?.run ? "dye" : core.S.picked ? "place" : null);
  function update() {
    const now = current();
    for (const [k, n] of Object.entries({ lesson, lab, cut, dye, place })) n.hidden = k !== now;
    if (now === "place") renderPlace(); else if (now === "dye") renderDye(); else if (now === "cut") renderCut();
    if (now !== was) { was = now; document.body.dataset.panel = now || ""; onChange(now); }
  }
  for (const e of ["pick", "dye", "cut", "lab", "lesson", "tick", "loaded", "scene"]) core.on(e, update);
  core.on("pull", (d, x, y) => { pulled = d === null ? null : [d, x, y]; });
  let pulled = null;
  core.on("frame", (dt, pen) => { if (pulled) pen.text(`${km(pulled[0])}${pulled[0] < 250 ? ", pull further" : ""}`, pulled[1] + 18, pulled[2] - 16, { size: 13 }); });
  update();
  return { get current() { return was; }, lesson };
}

export async function beginLesson(core, id, panels, page = null, from = null) {
  const L = await core.toLoad(() => import("./lessons.js"));
  return L ? L.startLesson(core, id, panels.lesson, page, undefined, from) : null;
}
// A line of advice at the foot of the page. acts: [[label, fn], ...]. hint(null) takes it away.
// hint.cancel: set while something waits for the visitor; Escape calls it.
export function hint(text, acts = [], cancel = null) {
  const n = $("hint"); hint.cancel = cancel; n.hidden = !text;
  setChildren(n, text && el("span", null, text), acts.map(([t, f]) => button(t, f)), text && button("×", () => (cancel ? cancel() : hint(null)), { "aria-label": "dismiss" }));
}
// Ask for a line on the globe: pulled in one movement, or its two ends pressed one after the other.
// Turning the globe is not possible meanwhile; zooming is. done(a, b).
export function askLine(core, text, done) {
  let from = null;
  const end = () => { core.setGuest(null); hint(null); };
  core.setPicked(null); core.washDye(); if (core.cut?.active) core.closeCut(); if (core.cam.map) core.setMap(false); core.untilt();
  const point = (ll) => {
    if (!from) { from = ll; hint("Now press where it ends.", [["start again", () => { from = null; hint(text, [], end); }]], end); }
    else if (core.kmBetween(from, ll) < 250) hint("Those two are too close together. Press a place further away.", [], end);
    else { const a = from; end(); done(a, ll); }
  };
  core.setGuest({ line: true, grip: () => true, tap: () => true,
    press: (x, y) => {
      const at = core.pickAt(x, y); if (!at) return null;
      const p = core.pull(at, (a, b) => { if (core.kmBetween(a, b) > 250) { end(); done(a, b); } else hint("That is too short. Pull further, 250 km at least.", [], end); }); let far = 0;
      return { move: (a, b) => { far = Math.max(far, Math.hypot(a - x, b - y)); if (far > 8) p.move(a, b); }, end: (a, b, off) => { p.end(a, b, off); if (far <= 8 && !off) point(at); } };
    },
    ink: (pen) => { if (from) pen.dot(...from, { r: 6, fill: "#04060a", ring: "#fff", width: 2 }); } });
  hint(text, [], end);
}
export { LESSONS };

// Time: play, scrub, date. Returns update(), also called by the engine.
export function wireClock(core, { play, scrub, label, speed }) {
  const { S } = core; let days = "";
  const show = () => { if (play) { setText(play, S.playing ? "❚❚" : "▶"); play.setAttribute("aria-label", S.playing ? "pause" : "play"); } };
  play?.addEventListener("click", () => core.setPlaying(!S.playing));
  if (speed) { speed.value = String(S.speed); speed.addEventListener("change", () => (S.speed = +speed.value)); }
  scrub?.addEventListener("input", () => { const [a, b] = core.span(); core.go(a + (b - a) * (+scrub.value / 10000)); });
  const update = () => {
    const [a, b] = core.span(), part = `${Math.max(2, 2400 / (b - a || 240)).toFixed(3)}%`; if (scrub && part !== days) { days = part; scrub.style.setProperty("--part", part); }      // one part is one day
    if (scrub && document.activeElement !== scrub || S.playing) { if (scrub) scrub.value = String(Math.round((10000 * (S.t - a)) / (b - a || 1))); }
    if (label) setText(label, dateText(core));
    scrub?.setAttribute("aria-valuetext", fmtTime(S.t));
  };
  core.on("play", show); core.on("tick", update); show(); update();
  return update;
}
export function dateText(core) { return clockOf(core.S.scene) === "none" ? "no date: it hardly changes" : fmtTime(core.S.t); }
// How old the current shown is: an analysis, a short forecast, or between two steps.
export function stepText(core) {
  const o = core.src.ocean; if (!o) return "";
  const [i0, i1, w] = core.stepWeights();
  return oceanStepLabel(o.entry.tau_hours, i0, i1, w, o.covers(core.S.t), fmtTime(o.times[w < 0.5 ? i0 : i1])).text;
}

export function creditText(core) { const [list, when] = core.credits(); return list.map(([n, k]) => `${n} (${k})`).join(", ") + (when ? `. ${when[0].toUpperCase()}${when.slice(1)}.` : ""); }
export function troubleText(core) { return [...core.errors, ...(core.layers?.errors || [])].map(([k, v]) => `${k}: ${v}`).join(" · "); }

// The divider while forecast (left) and reference (right) are compared: one camera, one clock.
export function mountSplit(core) {
  const bar = el("div", { class: "bar", role: "slider", tabindex: "0", "aria-label": "divider between forecast and reference", "aria-valuemin": "0", "aria-valuemax": "100", "aria-valuenow": "50" });
  const box = el("div", { id: "split", hidden: "" }, el("span", { class: "l" }, "‹ forecast"), el("span", { class: "r" }, "reference ›"), bar);
  const set = (x) => { core.setSplit(x); box.style.setProperty("--x", `${100 * core.split}%`); bar.setAttribute("aria-valuenow", Math.round(100 * core.split)); };
  bar.addEventListener("pointerdown", (e) => { e.preventDefault(); bar.focus(); try { bar.setPointerCapture(e.pointerId); } catch { /* synthetic */ } });
  bar.addEventListener("pointermove", (e) => { if (e.buttons) set(e.clientX / innerWidth); });
  bar.addEventListener("keydown", (e) => { const d = { ArrowLeft: -0.02, ArrowRight: 0.02 }[e.key]; if (d) { set(core.split + d); e.preventDefault(); e.stopPropagation(); } });
  document.body.append(box); set(0.5);
  // It begins in the middle of the globe, wherever that is beside a sheet.
  const centre = () => { const r = core.room; if (r && !box.hidden) set(clamp((r.x + r.w / 2) / innerWidth, 0.1, 0.9)); };
  const show = () => { const was = box.hidden; box.hidden = !(core.S.windSrc === "both" && core.S.scene.wind && !core.cut?.active); if (was && !box.hidden) requestAnimationFrame(centre); };
  core.on("scene", show); core.on("cut", show);
}

// Escape puts away what is on top, one thing at a time; space stops the clock; , and . step it.
export function wireKeys(core, other = () => false) {
  addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const at = e.target, typing = /^(INPUT|SELECT|TEXTAREA)$/.test(at.tagName);
    if (e.key === "Escape") { if (core.lesson) core.lesson.leave(); else if (core.cut?.active) core.closeCut(); else if (core.lab?.active) return; else if (core.dye?.run) core.washDye(); else if (core.S.picked) core.setPicked(null); else other("Escape"); return; }
    if (typing) return;
    if (e.key === " " && at.tagName !== "BUTTON" && at.getAttribute("role") !== "button") { const run = core.lesson?.run; if (run?.toggle) run.toggle(); else core.setPlaying(!core.S.playing); e.preventDefault(); }
    else if ((e.key === "," || e.key === ".") && !core.lesson) core.go(core.S.t + (e.key === "." ? 6 : -6));
    else if (other(e.key)) e.preventDefault();
  });
}

// "?view=eddies", or parts: "?surface=height&shape=hills&current=1"; "&at=37.8,-68.9,1.4". Anything else is ignored.
export function openLink(core) {
  const q = new URLSearchParams(location.search), at = /^(-?\d{1,2}(?:\.\d+)?),(-?\d{1,3}(?:\.\d+)?)(?:,(\d(?:\.\d+)?))?$/.exec(q.get("at") ?? "");
  if (q.get("view")) core.setView(q.get("view"), { fly: !at });
  else if (["surface", "shape", "wind", "current"].some((k) => q.has(k))) core.setScene({ surface: q.get("surface") ?? "none", shape: q.get("shape") ?? "ball", wind: q.get("wind") === "1", current: q.get("current") === "1" }, { fresh: true });
  if (at && Math.abs(+at[1]) <= 85) { core.cam.lat = +at[1]; core.cam.lon = +at[2]; if (+at[3] > 1.05) core.cam.dist = +at[3]; core.S.turn = false; core.turning(); }
  return LESSONS.some((l) => l.id === q.get("lesson")) ? q.get("lesson") : null;
}

// How a quantity is spread over the sea or the Earth, for a key: heights 0..1 per bin.
// hi: where the key ends, if before the range of the quantity.
export function spread(core, id, hi) { const d = core.distribution(id); if (!d) return null; const b = [...d.bins].slice(0, hi ? Math.round((d.bins.length * (hi - d.lo)) / (d.hi - d.lo)) : undefined), top = Math.max(...b); return top ? b.map((v) => v / top) : null; }
export const valueAt = (core, id) => { const ll = core.S.picked || core.S.hover; return ll && id !== "none" ? core.value(id, ...ll, !!core.S.picked) : null; };
export const about = (core, id) => { const f = SURFACES[id]; if (!f.what) return ""; try { return typeof f.what === "function" ? f.what(core.layers?.stats() || {}) : f.what; } catch { return ""; } };

// How many seconds words need that somebody sees for the first time, beside a picture that moves: two seconds to look, then 160 words a minute,
// the most that captions for grown-ups should ask (DCMP, Captioning Key). Reading alone goes faster, but then nobody has seen the picture.
// Small print is for those who want it, so it counts half. Whatever changes its words by itself has to leave them at least this long.
const count = (t) => (String(t || "").match(/[\p{L}\p{N}][^\s]*/gu) || []).length;
export const reading = (title, text = "", small = "") => 2 + (count(title) + count(text) + 0.5 * count(small)) / 2.67;
