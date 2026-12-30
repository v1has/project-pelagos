// The observatory: one large Earth, the choices on its edge (arcs.js, on a phone dial.js), names of
// places on it (hotspots.js), words and the map key in the corners a circle leaves free. Section,
// experiments are ways of using the same globe; their code comes when they are opened.
// The Earth is open or closed (unfold.js): open, all this stands around it; closed, a story runs on it (quiet.js, world.js).
import { createCore } from "./core.js";
import { SHAPES, VIEWS, DRAINED, viewLike, titleOf, remarks, clockOf, needsOcean } from "./scene.js";
import { $, button, setText, mountPanels, mountSplit, wireClock, wireKeys, openLink, beginLesson, creditText, troubleText, about, askLine, hint } from "./parts.js";
import { TITLE, answer, lettering, matter, write } from "./hand.js";
import { el, setChildren } from "./ui.js";
import { n0 } from "./stops.js";
import { categories } from "./categories.js";
import { Arcs } from "./arcs.js";
import { Dial } from "./dial.js";
import { Hotspots } from "./hotspots.js";
import { placeOf } from "./places.js";
import { drawKey } from "./key.js";
import { corona, equator } from "./corona.js";
import { Quiet } from "./quiet.js";
import { Unfold } from "./unfold.js";

// What is offered beneath the Earth beside the journey: the lab, by the question it answers. It took the place of the experiment "adrift".
const LAB = { ask: "What happens to something lost at sea?", hint: "Let oil, a person or a raft go on any sea, and see where three days take it." };
const PHONE = matchMedia("(max-width: 820px), (max-height: 520px)"), clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const status = (t, bad) => { $("status").textContent = t; $("status").classList.toggle("bad", !!bad); if (bad) $("status").hidden = false; };
const rect = (id) => $(id).getBoundingClientRect(), box = (r) => [r.left, r.top, r.right, r.bottom];

async function main() {
  const core = await createCore({ canvas: $("globe"), inkCanvas: $("ink"), status }), { S, cam } = core, body = document.body;
  if (core.catalogEmpty) { status("No forecast artifacts found.\nGenerate or download one, place it in artifacts/<id>/, and reload.", true); return; }
  // open: the panel that is out. here: the place one has gone to. section: set while it runs.
  const page = { core, open: null, here: null, section: null, layout, visit, view, say, phone: () => PHONE.matches, startSection, begin, leaveAll, explore, toStory, into }, fold = (page.fold = new Unfold(core, () => middle));
  core.on("frame", (dt, ink) => { if (!page.quiet?.on) fold.before(dt, ink); });      // before all that is drawn around the globe; and after it, below
  let follow = [], choosing = false, walls = [], right = innerWidth, middle = [innerWidth / 2, innerHeight / 2];

  // ---------------------------------------------------------------- what can be started
  const line = () => askLine(core, "Pull a line across the Earth, or press where it begins and where it ends.", (a, b) => core.openCut(a, b));
  const TOOLS = [
    { id: "section", label: "Section", hint: "Every quantity along one line", start: () => startSection(page.here?.section ? { id: page.here.section } : S.picked ? { through: S.picked } : {}) },
    { id: "sound", label: "Sounding line", hint: "From the wind down to the shape of level", on: () => !!core.sound, start: () => { if (core.sound) core.endSound(); else { $("sounding").hidden = false; core.startSound($("sounding")); } } },
    { id: "lab", label: "Release lab", hint: "Let something go, and see where it drifts and how sure that is", on: () => !!core.lab?.active, start: () => (core.lab?.active ? core.lab.close() : core.openLab(S.scene.wind && !needsOcean(S.scene) ? "wind" : "afloat")) },
    { id: "cut", label: "Cut", hint: "Open the Earth along a line", start: line },
    { id: "map", label: "Flat map", hint: "All oceans at once, equal in area", on: () => !!cam.map, start: () => core.setMap(!cam.map) },
  ];
  const cats = categories(core, { here: () => page.here, view, visit });
  const tools = { id: "tools", label: "Tools", act: true, current: () => TOOLS.find((t) => t.on?.())?.id ?? null, choose: (id) => [...TOOLS, ...TRY].find((t) => t.id === id).start(),
    items: [{ id: "travel", label: "Travel", mark: true }, ...TOOLS.map((t) => ({ id: t.id, label: t.label, mark: true }))] };
  const TRY = [{ id: "travel", start: () => into("travel") }];

  // ---------------------------------------------------------------- going somewhere
  function leaveAll() { if (core.cut?.active) core.closeCut(); if (core.lab?.active) core.lab.close(); if (core.sound) core.endSound(); if (cam.map) core.setMap(false); }
  function visit(p, { pick = true } = {}) {
    if (!p) return; if (p.go) { into(...p.go); return; }
    choosing = true; page.here = p; leaveAll(); core.washDye();
    core.setScene(p.scene, { fresh: true });
    core.travel(p.at, { dist: p.far, look: p.look ? { ...p.look, far: p.look.far * (PHONE.matches ? 1.35 : 1) } : null });
    core.setPicked(pick && !PHONE.matches ? p.at : null); choosing = false; say();
  }
  function view(id) { page.here = null; core.setPicked(null); core.setView(id); }
  async function begin(id, from) { if (page.section) page.section.leave(false); await beginLesson(core, id, panels, page, from); }
  let opening = false;
  async function startSection(o = {}) {
    if (page.section || opening) return;
    opening = true; const M = await core.toLoad(() => import("./section.js")); opening = false; if (M) M.openSection(page, $("paper"), o);
  }
  answer(document);

  // ---------------------------------------------------------------- composition
  // The Earth is as large as the window allows and runs out of it above and below. On a phone its lower
  // edge is the dial; on its side, the right edge.
  function layout(now = false) {
    const w = innerWidth, h = innerHeight, phone = PHONE.matches, land = phone && w > h, { open } = page, busy = ["cut", "lab", "lesson"].includes(open);
    body.classList.toggle("phone", phone); body.classList.toggle("land", land); body.classList.toggle("tall", phone && !land); body.classList.toggle("short", phone && h < 700); if (phone && !page.quiet?.on) body.style.setProperty("--top", `${Math.round(rect("head").bottom)}px`);
    let room, fill = 1, dial = null;
    if (page.quiet?.on) {        // the quiet page: the whole Earth and nothing beside it
      const got = !page.quiet.shelf.hidden, r = phone && !land ? Math.min(0.47 * w, 0.36 * h) : land ? 0.46 * h : Math.min((got ? 0.35 : 0.43) * h, 0.46 * w), x = land ? w - r - 24 : page.quiet.act && !phone ? Math.max(w / 2, Math.min(w * 0.6, w - 1.02 * r - 10)) : w / 2, y = (phone ? (land ? 0.48 : got ? 0.36 : 0.42) : got ? 0.385 : 0.46) * h; core.setRoom({ x: x - r, y: y - r, w: 2 * r, h: 2 * r }, { now });
      dials.layout({ side: "bottom", centre: null, edge: 0, radius: 200, visible: false }); arcs.layout([0, h], 152, false); walls = []; right = w - 20; return;
    }
    // Where the answers would run into the key, the description gives way.
    crowd();
    if (page.section) { room = page.section.room(); fill = 0.94; }
    else if (!phone) {
      const left = open === "lesson" ? 432 : 0;
      if (open === "lesson") room = { x: left, y: 0, w: w - left, h };
      else if (open === "cut") room = { x: w * 0.2, y: 70, w: w * 0.76, h: h - 190 };
      else { const r = Math.min(0.56 * h, 0.325 * w), x = w * 0.525 + (open ? 18 : 0); room = { x: x - r, y: h / 2 - r, w: 2 * r, h: 2 * r }; }
    } else if (open) {       // a sheet is out: the Earth has what is above it, or beside it
      const s = rect("panel"), air = land ? { x: 0, y: 0, w: Math.max(0.4 * w, s.left), h } : { x: 0, y: 44, w, h: Math.max(0.28 * h, s.top - 44) };
      const r = busy && open !== "cut" ? Math.min(air.w, air.h) / 2 : 0.5 * Math.min(air.w * 1.06, air.h * 1.06); room = { x: air.x + air.w / 2 - r, y: air.y + air.h / 2 - r, w: 2 * r, h: 2 * r };
    } else if (land) {
      const edge = rect("tabs").left - 138, r = Math.min(0.56 * h, 0.5 * (edge - 20)); room = { x: edge - 2 * r, y: h / 2 - r, w: 2 * r, h: 2 * r }; dial = { side: "right", centre: [edge - r, h / 2], edge, radius: r };
    } else {
      $("dial").style.setProperty("--foot", `${h - rect("foot").top}px`);
      const top = rect("head").bottom + 6, edge = rect("foot").top - rect("dial").height, r = Math.max(60, Math.min(0.56 * w, (edge - top) / 2)), y = edge - r; room = { x: w / 2 - r, y: y - r, w: 2 * r, h: 2 * r }; dial = { side: "bottom", centre: [w / 2, y], edge, radius: r };
    }
    core.setRoom(room, { now, fill }); middle = [room.x + room.w / 2, room.y + room.h / 2];
    const quiet = page.section || busy || core.sound;
    dials.layout({ ...(dial || { side: land ? "right" : "bottom", centre: null, edge: 0, radius: 200 }), visible: !!dial && !quiet });
    const wide = w < 1180 ? 152 : 186; arcs.layout([rect("tools").bottom + 18, (rect("try").height ? rect("try").top : h - 20) - 16], wide, !phone && !quiet);
    $("sounding").style.setProperty("--x", `${phone ? 34 : wide - 60}px`);
    body.classList.toggle("quiet", !!quiet); body.classList.toggle("drawn", !!page.section);
    measure();
  }
  function crowd() {
    body.classList.remove("crowded", "cramped", "packed"); if (body.classList.contains("land") && !page.section) { const a = rect("foot"), b = rect("try"); body.classList.toggle("packed", a.top < b.bottom + 2 && b.top < a.bottom); }       // on a phone on its side the offer of the journey gives way to tall controls
    if (PHONE.matches || page.section || !page.open) return;
    const full = () => rect("panel").bottom > rect("foot").top - 8;
    if (full()) { body.classList.add("crowded"); if (full()) body.classList.add("cramped"); }
  }
  // What names on the globe must not cover.
  function measure() {
    if (page.quiet?.on) return; crowd();
    walls = ["mast", "head", "panel", "foot", "tools", "try", "hint", ...(page.quiet?.world.invited ? [] : ["on"]), ...(body.classList.contains("tall") ? ["dial"] : [])].filter((id) => $(id).offsetWidth && !$(id).hidden && getComputedStyle($(id)).visibility !== "hidden").map((id) => box(rect(id)));
    right = PHONE.matches ? (innerWidth > innerHeight ? rect("tabs").left - 130 : innerWidth - 6) : arcs.visible ? (arcs.G ? arcs.G.x : innerWidth - 190) - 8 : innerWidth - 20;
  }

  // ---------------------------------------------------------------- words
  const moving = (s) => (s.current && s.wind ? "Wind above, water below, ten days in January 2022. Bright is fast." : s.current ? "The water at the surface of the sea, ten days in January 2022. Bright is fast." : s.wind ? "Wind ten metres up. What moves is a forecast by a weather model that learned from the past. Bright is fast." : "");
  function say() {
    const s = S.scene, v = viewLike(s), { here } = page;
    setText($("kicker"), here || v ? "" : "mixed by you");
    const t = here ? here.name : titleOf(s), kind = matter(s); if ($("title").textContent !== t) { setText($("title"), t); write($("title"), TITLE[kind], core.still); }
    setText($("text"), here ? here.note : about(core, s.surface) || moving(s)); setText($("remark"), remarks(s).join(" "));
    setText($("sources"), creditText(core)); setText($("trouble"), troubleText(core));
    $("now").hidden = clockOf(s) === "none" && !core.lab?.active; for (const n of ["play", "speed", "scrub"]) $(n).hidden = !core.timed();
    adjust(); arcs.update(); dials.update();
    for (const [t, b] of toolButtons) if (t.on) b.setAttribute("aria-pressed", `${t.on()}`);
    const go = $("go"), key = PHONE.matches && here ? here.id : ""; if (go.dataset.key !== key) { go.dataset.key = key; setChildren(go, key && [here.lesson && button("try it yourself", () => begin(here.lesson), { class: "main" }), here.section && button("section", () => startSection({ id: here.section })), button("values", () => core.setPicked(here.at))]); }
    if (PHONE.matches) layout(); else measure();
  }
  // What the present scene lets one adjust: whose wind, how much too tall, how much water, from where.
  function adjust() {
    const s = S.scene, tall = SHAPES[s.shape].tall, tilted = core.tilt?.goal === 1, key = `${s.shape}|${s.wind || ["wspeed", "werror"].includes(s.surface)}|${S.windSrc}|${tilted}|${!!cam.map}`, at = $("adjust"); if (at.dataset.key === key) { for (const f of follow) f(); return; }
    at.dataset.key = key; follow = [];
    const slide = (name, text, value, set) => { const b = el("b", null, text()), i = el("input", { type: "range", min: "0", max: "1000", "aria-label": name }); i.value = String(Math.round(1000 * value())); i.addEventListener("input", () => { set(i.value / 1000); setText(b, text()); }); follow.push(() => { if (document.activeElement !== i) i.value = String(Math.round(1000 * value())); setText(b, text()); }); return el("label", null, el("span", null, name, " ", b), i); };
    setChildren(at,
      (s.wind || s.surface === "wspeed") && core.src.ref && el("div", { class: "seg", role: "group", "aria-label": "wind from" }, [["pred", "forecast"], ["ref", "reference"], ["both", "compare"]].map(([k, t]) => button(t, () => core.setWind(k), { "aria-pressed": `${S.windSrc === k}` }))),
      tall && slide("raised", () => (!(S.tall[s.shape] > 1) ? "true scale" : `${n0(S.tall[s.shape])} times too tall`), () => Math.log(S.tall[S.scene.shape] ?? 1) / Math.log(tall[1]), (x) => { const t = tall[1] ** x, u = 10 ** Math.max(0, Math.floor(Math.log10(t)) - 1); S.tall[s.shape] = Math.max(1, Math.round(t / u) * u); }),
      s.shape === "floor" && slide("sea level", () => (S.scene.sea > -1 ? "as it is" : S.scene.sea <= DRAINED ? "no water left" : `${n0(-S.scene.sea)} m lower`), () => (S.scene.sea / DRAINED) ** 0.6, (x) => core.setScene({ shape: "floor", sea: DRAINED * x ** (1 / 0.6) })),
      s.shape !== "ball" && !cam.map && button(tilted ? "look straight down" : "look across it", () => { if (core.tilt?.goal === 1) core.untilt(); else core.travel([cam.lat, cam.lon], { look: { toward: 20, lean: 52, far: clamp(cam.dist - 1, 0.4, 0.9) } }); adjust(); }));
  }

  // ---------------------------------------------------------------- assembling
  const arcs = new Arcs(core, $("arcs"), cats), dials = new Dial(core, $("dial"), $("tabs"), [...cats, tools], { onTab: (c) => { body.dataset.tab = c.id; } });
  const spots = new Hotspots(core, $("names"), { here: () => page.here, visit, walls: () => [...walls, ...[...document.querySelectorAll("#arcs button, #arcs .name")].filter((b) => b.offsetWidth && getComputedStyle(b).visibility !== "hidden").map((b) => box(b.getBoundingClientRect()))], right: () => right, passed: (p) => fold.passed(p), off: () => !!(page.quiet?.on || cam.map || core.cut?.active || core.lab?.active || core.guest || page.section || core.sound || (PHONE.matches && page.open)) });
  lettering.then(() => { spots.measure(); layout(); });
  const toolButtons = TOOLS.map((t) => { const b = button(t.label, t.start, { title: t.hint, ...(t.on ? { "aria-pressed": "false" } : {}) }); return [t, b]; });
  setChildren($("tools"), toolButtons.map(([, b]) => b));
  // Beneath the Earth stands the journey, and beside it one experiment. The rafts, the hill in the sea and the rest are stops on the journey, what
  // the story tells is in the story, and the way into the story is the one button in the corner (world.js): nothing is offered twice.
  const travel = button("", () => into("travel"), { class: "go", title: "Eight places, and at each something to find, to guess or to do." });
  const nameTravel = () => { const t = page.quiet?.trip, n = t?.done.size ?? 0; setChildren(travel, el("small", null, n && n < 8 ? `${n} of 8 places seen` : "eight places, eight questions"), el("b", null, n && n < 8 ? "Travel on" : "Travel the Earth")); };
  const ask = button("", () => core.openLab("afloat"), { title: LAB.hint, class: "q" }); setChildren(ask, el("small", null, "try it"), el("b", null, LAB.ask)); setChildren($("try"), travel, ask);
  const panels = mountPanels(core, $("panel"), { onChange: (k) => { page.open = k; layout(); say(); }, sure: (run, thing) => core.openLab("afloat", { at: [run.lat, run.lon], t0: run.t0, thing, still: run.frozen }), place: (ll) => {
    const at = page.here && ll === page.here.at ? page.here : null;
    return [at?.lesson && ["try it yourself", () => begin(at.lesson), true], ["section through here", () => startSection(at?.section ? { id: at.section } : { through: ll }), !at?.lesson]];
  } }); page.panels = panels;
  wireClock(core, { play: $("play"), scrub: $("scrub"), label: $("date"), speed: $("speed") });
  mountSplit(core);
  wireKeys(core, (k) => {
    if (page.quiet?.on) return page.quiet.key(k);
    if (k === "n" && !page.section) { toStory(); return true; }
    if (k === "Escape") { if (hint.cancel) hint.cancel(); else if (page.section) page.section.leave(); else if (core.sound) core.endSound(); else if (cam.map) core.setMap(false); else if (core.tilt) core.untilt(); else core.home(); return true; }
    const i = "1234567890".indexOf(k); if (i >= 0 && VIEWS[i] && !page.section) { view(VIEWS[i].id); return true; }
    return false;
  });
  core.on("scene", () => { if (!choosing && !page.section) page.here = null; say(); });
  core.on("pick", (ll) => { if (page.here && ll && ll !== page.here.at) { page.here = null; say(); } });
  core.on("sound", (l) => { $("sounding").hidden = !l; if (!l) setChildren($("sounding")); layout(); say(); });
  for (const e of ["loaded", "trouble", "cut", "lab", "play", "map"]) core.on(e, say);
  core.on("lost", () => { if (!page.quiet?.on) hint("This part did not arrive: the server of this page does not answer.", [["reload the page", () => location.reload()]]); });
  core.on("tick", () => { const l = cam.limb(); body.classList.toggle("close", !PHONE.matches && (!l || l.x - l.r < 250)); drawKey(core, $("key")); measure(); adjust(); });
  core.on("frame", (dt, ink) => { if (!page.quiet?.on) equator(core, ink, walls); });
  core.on("frame", (dt, ink) => corona(core, ink, dt, !PHONE.matches && !page.quiet?.on && !page.open && !page.section && !core.cut?.active, walls));

  const arrange = () => { spots.measure(); layout(true); say(); layout(true); };
  addEventListener("resize", arrange); new ResizeObserver(() => layout()).observe($("foot"));
  for (const id of ["head", "panel"]) new ResizeObserver(() => { if (PHONE.matches) layout(); else measure(); }).observe($(id));
  document.fonts?.ready.then(() => spots.measure());

  // ---------------------------------------------------------------- open and closed
  const GREET = core.touch ? "Turn the Earth with a finger. Tap a name to go there. Hold the sea to pour dye." : "Drag the Earth. Press a name to go there. Hold the sea to pour dye.";
  const settle = () => { layout(); say(); layout(); };
  // Out of the story or a journey: the instruments unfold around the Earth that is there.
  function explore() { page.quiet.stop(); history.replaceState(history.state, "", "?desk"); nameTravel(); fold.shut(); leaveAll(); view("currents"); core.setPlaying(true); settle(); fold.open(); }
  // Into it: they fold up, and what was open is put away. then(): what begins on the closed Earth.
  function close(then) {
    if (page.quiet.on) { then(); return; } if (fold.to === 0) return; hint.cancel?.(); hint(null); if (core.lesson) core.lesson.leave(false); if (page.section) page.section.leave(false); leaveAll(); core.setPicked(null);
    fold.close(() => { core.untilt(); page.here = null; core.setWind("pred"); history.replaceState(history.state, "", location.pathname); page.quiet.start(); layout(); core.home(); then(); });
  }
  function toStory() { close(() => page.quiet.world.forward()); }
  function into(name, arg = null) { close(() => page.quiet.world.visit(name, arg)); }
  page.quiet = new Quiet(page); nameTravel(); $("mast").addEventListener("click", () => { if (page.quiet.on) return; if (core.lesson) core.lesson.leave(false); if (page.section) page.section.leave(false); leaveAll(); view("currents"); core.home(); });
  core.on("frame", (dt, ink) => { fold.after(ink); if (!page.quiet.on) page.quiet.world.outside(dt); });

  // ---------------------------------------------------------------- arriving
  const q = new URLSearchParams(location.search), want = openLink(core), linked = [...q.keys()].some((k) => !["autorot", "on"].includes(k)), back = q.has("on") || performance.getEntriesByType("navigation")[0]?.type === "back_forward";
  // Whoever comes with an address that asks for something gets it; everybody else sees the Earth open.
  // ?voyage=3: the old address of the journey's third place.
  const shore = q.has("voyage") ? "travel" : ["water", "oil", "plastic", "wave", "sea", "land", "roof", "level", "last", "travel"].includes(q.get("shore")) ? q.get("shore") : null;      // ?shore=wave: straight into a scene of the story; &city=venice
  const plain = (!linked || shore); if (plain) { cam.lon = -57; if (back) page.quiet.world.recall(); if (q.has("on")) history.replaceState(history.state, "", shore ? `?shore=${shore}` : location.pathname); }      // from a street (sea-level/): the story knows where it was
  if (shore) page.quiet.start(); else if (!linked) { view("currents"); if (!back) fold.shut(true); } nameTravel();
  $("status").hidden = true; body.classList.add("ready"); arrange(); core.start();
  window.__pelagos = core; window.__page = page;
  if (q.get("autorot") === "0") { S.turn = false; core.turning(); }
  if (shore) { page.quiet.tried = true; if (shore === "travel") page.quiet.world.visit(shore, q.get("at") ?? q.get("voyage")); else page.quiet.world.go(shore, q.get("city")); }
  else if (q.get("place")) visit(placeOf(q.get("place")));
  else if (q.has("section")) startSection({ id: q.get("section") });
  else if (q.has("lab")) core.openLab("link");      // a release somebody has shared
  else if (q.get("lesson") === "adrift") core.openLab("afloat");      // the old address of what the lab does now
  else if (want) begin(want);
  else if (!linked && !core.still) { const to = cam.lon; cam.dist = core.fitted * 1.3; cam.lon = to + 42; core.flyTo(cam.lat, to, core.fitted, 2.8); }
  // First the Earth alone, with a short coloured scale at its edge; from there everything comes out, once around; then the light goes down once, and the story offers itself.
  if (plain && !shore && !back) fold.open(() => setTimeout(() => page.quiet.world.invite(GREET), core.still ? 300 : 900), 0.7);
  if (q.has("desk")) greet(GREET);
  // The code of the instruments comes while nobody waits for it, so that a line that breaks later breaks nothing here.
  setTimeout(() => { for (const f of [() => import("./section.js"), () => import("./cut.js"), () => import("./lab.js"), () => import("./lessons.js"), () => import("./travel.js")]) f().catch(() => { /* asked for again when it is needed */ }); }, 4000);
  function greet(text) { hint(text); const n = cam.hands, t = setInterval(() => { const busy = S.picked || page.open || page.section || page.quiet.on; if (cam.hands > n + 1 || busy) { clearInterval(t); setTimeout(() => { if (!hint.cancel) hint(null); }, busy ? 0 : 2500); } }, 250); }
  page.greet = greet;
}
main().catch((e) => { console.error(e); status(e.message, true); });
