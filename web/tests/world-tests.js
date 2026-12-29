// One story through one world: its order, its clocks, and the numbers it speaks about cities and about the whole Earth.
import { SCORE, LANDMARKS, after, World, BEGIN, BACK, OUT, FREE } from "../src/world.js";
import { BEATS, LONG, beatAt } from "../src/gulf.js";
import { Layers } from "../src/layers.js";
import { DecodePool } from "../src/decode-pool.js";
import { createContext } from "../src/gl.js";
import { blur, Outlines } from "../src/veils.js";
import { reading } from "../src/parts.js";
import { cities, unpack, relief } from "../src/city.js";
import { CITIES, ROUTE, ROOF, TIDES, tides, TIDE, levelAt, toScale, fromScale, hypsometry } from "../src/climb.js";

export function registerWorldTests(test, { assert, close }) {
  const order = SCORE.map((s) => s.id);

  test("world: left alone, the story goes through every scene once and ends", () => { const seen = new Set(), way = []; let at = "water"; while (at) { way.push(at); seen.add(at); at = after(at, seen); } assert(way.join() === order.join(), way.join()); });
  test("world: whoever goes his own way still meets every scene once", () => {
    for (const first of order) { const seen = new Set(), way = []; let at = first; while (at) { assert(!seen.has(at), `${at} twice after starting with ${first}`); way.push(at); seen.add(at); at = after(at, seen); } assert(way.at(-1) === order.at(-1) && way.length === order.length - order.indexOf(first), `from ${first} to the end: ${way}`); }
    assert(after("last", new Set(order)) === null && order.at(-1) === "last", "no end");
  });
  test("world: every light on the Earth leads into a scene, and every city is one of the journey", () => {
    for (const m of LANDMARKS) { assert(order.includes(m.go[0]), m.id); if (m.go[0] === "land") assert(CITIES.some((c) => c.id === m.go[1] && c.name === m.name), m.id); assert(Math.abs(m.at[0]) <= 90 && Math.abs(m.at[1]) <= 180, m.id); }
    assert(LANDMARKS.filter((m) => m.go[0] === "land").length === CITIES.length, "a city without a light");
  });

  test("oil: the days of 2010 run on without a jump, one subject at a time", () => {
    let was = beatAt(0).day; assert(was === -3, "it begins before the fire"); for (let s = 0; s <= LONG; s += 1 / 60) { const { day } = beatAt(s); assert(day >= was && day - was < 0.05, `from day ${was} to ${day} within one frame`); was = day; }
    close(was, BEATS[BEATS.length - 1].to, 1e-9, "the last day"); for (const b of BEATS.slice(0, -1)) assert(b.light.filter((x) => x >= 0.9).length <= 1, `${b.id}: more than one thing at full light`);
  });
  test("veils: blurring keeps what there is, and spreads it evenly", () => {
    const w = 31, h = 21, a = new Uint8Array(w * h); a[10 * w + 15] = 255; for (let r = 3; r < 6; r++) for (let c = 3; c < 6; c++) a[r * w + c] = 200; const b = blur(a.map((v) => v), w, h, 1); assert(b[10 * w + 14] === b[10 * w + 16] && b[9 * w + 15] === b[11 * w + 15], "lopsided"); assert(b[10 * w + 15] > b[10 * w + 14], "no top");
    const full = blur(new Uint8Array(w * h).fill(90), w, h, 3); assert(full.every((v) => v === 90), "an even field changed");
  });

  test("cities: a packed ground comes back as it was, and a broken one is refused", () => {
    const n = 2, road = new Int16Array([1, 2, 100, 200, 50, -100]), raw = new Uint8Array(n * n + road.byteLength); raw.set([10, 5, 255, 1]); raw.set(new Uint8Array(road.buffer), n * n); const { q, seg } = unpack(raw, n, road.length, 1000);
    assert([...q].join() === "10,15,255,0", `${[...q]}`); assert([...seg].map((v) => v.toFixed(3)).join() === "0.100,0.200,0.333,0.150,0.100,0.333", `${[...seg]}`);
    for (const bad of [() => unpack(raw.slice(1), n, road.length, 1000), () => { const r = raw.slice(); r[n * n + 2] = 9; unpack(r, n, road.length, 1000); }]) { let no = false; try { bad(); } catch { no = true; } assert(no, "not refused"); }
  });
  test("cities: six, with ground for each, and the lowest comes first", async () => {
    const d = await cities("../data/cities/index.json"), by = CITIES.map((c) => d.cities.find((x) => x.id === c.id)); assert(by.every(Boolean), "a city without ground"); const low = by.map((c) => c.lower["2"]); assert(low[0] === Math.max(...low), "the first is not the lowest");
    for (const c of by) { const k = Object.keys(c.lower).sort((a, b) => a - b).map((m) => c.lower[m]); assert(k.every((v, i) => !i || v >= k[i - 1]) && k[k.length - 1] <= 1, `${c.id}: ${k}`); }
  });
  test("cities: the story goes to three by itself, and every word of them, of the roof and of the sea stands long enough", () => {
    assert(ROUTE.length === 3 && ROUTE.map((k) => CITIES[k]?.id).join() === "jakarta,shanghai,venice", ROUTE.join()); for (const [i, r] of ROOF.entries()) { const end = ROOF[i + 1]?.[0] ?? 37.3, need = reading(r[1], r[2]); assert(end - r[0] + (i ? 0 : 2) > need - 0.4, `${r[1]} ${end - r[0]} s for words that take ${need.toFixed(1)}`); }
  });
  test("Venice: the tides are those of the table", () => {
    assert(TIDES.town.length === 2025 - TIDES.from + 1 || TIDES.town.length === 2024 - TIDES.from + 1, `${TIDES.town.length} years`); assert(tides(2020, 2030, TIDES.sea, 2020) === 68 && tides(2020, 2030) === 3, "since the barrier");
    assert(tides(1924, 1950) < tides(1998, 2024) / 3, "more often now"); assert(tides(1924, 1924) === 0, "an empty span");
  });

  test("planet: the sea moves without a jump and stands still where it is spoken about", () => {
    const end = TIDE[TIDE.length - 1][0]; let was = levelAt(0); close(was, 0, 1e-9, "today"); for (let s = 0; s <= end; s += 1 / 60) { const m = levelAt(s); assert(Number.isFinite(m) && Math.abs(toScale(m) - toScale(was)) < 0.012, `${was} to ${m} m within one frame`); was = m; }
    close(levelAt(12), -130, 1e-9, "the ice age"); close(levelAt(28), 70, 1e-9, "all the ice");
  });
  test("planet: the scale can be read both ways", () => { for (const m of [-130, -40, 0, 1, 70, 1000, 4500, 8849]) close(fromScale(toScale(m)), m, 1e-6 * Math.max(1, Math.abs(m)), `${m} m`); close(toScale(-130), 0, 1e-12, "bottom"); close(toScale(8849), 1, 1e-12, "top"); });
  test("planet: land and water are counted as a hand count would", () => {
    // Half sea of 4 km, a quarter land at 105 m, a quarter at 2005 m, all along the equator.
    const g = { lat0: 0, dlat: 1, nlat: 1, lon0: -180, dlon: 1, nlon: 360 }, d = new Int16Array(720); for (let c = 0; c < 360; c++) d[2 * c] = c < 180 ? -4000 : c < 270 ? 105 : 2005; const h = hypsometry(d, g);
    close(h.share(1000), 0.5, 1e-9, "half the land lies under 1000 m"); close(h.share(70), 0, 1e-9, "none under 70 m"); close(h.share(3000), 1, 1e-9, "all"); close(h.water(1000), (180 * 1000 + 90 * 895) / (180 * 4000), 1e-9, "water for 1000 m"); close(hypsometry(d.map((v) => v / 5), g, 5).water(1000), h.water(1000), 1e-9, "in units of five metres");
  });
  test("planet: on the heights of the page, a higher sea needs as much water as the books would say", async () => {
    const L = new Layers(createContext(Object.assign(document.createElement("canvas"), { width: 8, height: 8 })), new DecodePool(1, { useWorkers: false }), { base: "../data/layers" }); await L.load("ground"); const g = L.get("ground"), h = hypsometry(g.d, g.grid, g.scales[0]);
    // Charette and Smith 2010: mean depth 3 682 m. A sea higher by a hundredth of the ocean therefore stands about 37 m higher, less what spreads over the land.
    close(h.water(40), 0.0113, 0.0012, "water for 40 m"); close(h.share(70), 0.09, 0.03, "land below 70 m"); assert(h.share(4500) > 0.98 && h.share(4500) < 1, `${h.share(4500)} below 4 500 m`);
  });

  test("city: the drawn ground has no needles, small water lies as high as its land, and the coast goes down to the sea", async () => {
    const n = 120, q = new Uint8Array(n * n).fill(60), at = (r, c) => r * n + c;      // counts of 0.25 m from -10: all land at +5 m
    q[at(30, 30)] = 160; q[at(30, 60)] = 0; for (let r = 80; r < 84; r++) for (let c = 30; c < 34; c++) q[at(r, c)] = 255; for (let r = 0; r < n; r++) for (let c = 90; c < n; c++) q[at(r, c)] = 255;
    const s = await relief(q, n, 0.25, -10); close(s[at(50, 40)], 5, 0.01); assert(Math.abs(s[at(30, 30)] - 5) < 0.5, `a roof of 30 m stands at ${s[at(30, 30)]}`); assert(Math.abs(s[at(30, 60)] - 5) < 0.5, `a pit lies at ${s[at(30, 60)]}`); close(s[at(82, 32)], 5, 0.5); close(s[at(50, 112)], 0, 0.01);
    let most = 0; for (let c = 1; c < n; c++) most = Math.max(most, Math.abs(s[at(50, c)] - s[at(50, c - 1)])); assert(most < 1.3, `the coast breaks off by ${most} m in one cell`);
  });
  test("oil of 2010: a day on which the satellite saw next to nothing does not make the slick go out", async () => {
    const gl = createContext(document.createElement("canvas")), sq = (a, b, d) => [[a, b], [a, b + d], [a + d, b + d], [a + d, b]], days = [{ t: 0, rings: [sq(1, 1, 3)] }, { t: 1, rings: [sq(1, 1, 3)] }, { t: 2, rings: [] }, { t: 3, rings: [sq(1, 2, 3)] }, { t: 9, rings: [sq(8, 8, 1)] }];
    const a = new Outlines(gl, [0, 10, 0, 10], { w: 64, h: 64 }), b = new Outlines(gl, [0, 10, 0, 10], { w: 64, h: 64 }); await a.load(days); await b.load(days, { keep: 3 });
    assert(a.area[2] === 0, "the empty day is empty"); close(b.area[2] / b.area[1], 1, 0.01); assert(b.area[4] < 0.2 * b.area[1], "after six days without an image the old ones are forgotten"); assert(a.covers(3) === b.covers(3), "how much was ever seen does not depend on it"); a.dispose(); b.dispose(); gl.getExtension("WEBGL_lose_context")?.loseContext();
  });

  // A stage without a globe: scenes only have a name, and what a scene may say about itself. Entered without a city, the cities count as walked through.
  const stage = (still = false) => { const went = [], quiet = { core: { still, cam: {}, S: {}, setPlaying() {} }, act: null, been: new Set(), page: { layout() {}, greet() {}, toStory() { quiet.world.start(); quiet.world.forward(); } }, early() {}, water() { went.push("water"); quiet.act = null; }, finale() { went.push("end"); quiet.act = null; }, enter(id, arg) { went.push(arg ? `${id}:${arg}` : id); const k = arg ? CITIES.findIndex((c) => c.id === arg) : ROUTE[0], on = CITIES[ROUTE[ROUTE.indexOf(k) + 1]]; quiet.act = { name: id, k, get whole() { return id !== "land" || !arg || (!on && !quiet.world.thread); }, rest: () => ({ id: "land", arg: on.id, label: `next: ${on.name}` }) }; return Promise.resolve(); } }; quiet.world = new World(quiet); quiet.away = () => { quiet.world.left(); quiet.act = null; }; const leave = quiet.away; return { quiet, world: quiet.world, went, leave }; };
  const press = (w) => { w.went = -1e4; w.forward(); };
  test("the opening: the Earth is free, nothing follows by itself, and the one button leads into the story", () => {
    const { world, went } = stage(); assert(world.free && !world.on && !world.on_.hidden && world.line.hidden && world.way().label === BEGIN && world.way().lit); world.ready(1); assert(!world.wait, "out here nothing is counted down"); for (let i = 0; i < 400; i++) { world.tick(0.1); world.outside(0.1); } assert(!went.length, "40 seconds alone, and still free");
    world.on_.click(); assert(went.join() === "water" && !world.free && !world.line.hidden, went.join());
  });
  test("the opening: the light goes down once, a hand or some seconds bring it back, and pressing the button is the story", () => {
    const { world, went, quiet } = stage(); document.body.append(world.on_); try { world.invite(); assert(world.invited && document.body.classList.contains("invited")); world.lift(); assert(!world.invited && !document.body.classList.contains("invited") && !went.length); world.invite(); for (let i = 0; i < 150; i++) world.outside(0.1); assert(!world.invited && !went.length, "no answer is one too"); world.invite(); world.on_.click(); assert(!world.invited && went.join() === "water"); quiet.act = null; world.invite(); assert(!world.invited, "not a second time once it has begun"); } finally { world.on_.remove(); document.body.classList.remove("invited", "lined"); }
  });
  test("the way on: it is there at every moment, says what comes, and pressing nothing else goes through all scenes to the end", () => {
    const { world, went } = stage(); world.start(); press(world); world.seen.add("water"); for (let i = 0; i < SCORE.length; i++) { const w = world.way(), to = SCORE[i + 1]; assert(!world.on_.hidden && w.label === (to ? `next: ${to.name}` : "to the end"), `after ${world.at} it says ${w.label}`); press(world); } assert(went.join() === [...order, "end"].join(), went.join()); assert(world.way().label === FREE, world.way().label); press(world); assert(world.free && world.way().label === "from the beginning", world.way().label);
  });
  test("the way on: two presses in one breath are one", () => { const { world, went } = stage(); world.start(); world.went = -1e4; world.forward(); world.forward(); assert(went.length === 1, went.join()); });
  test("the way on: it fills while a scene stands, starts anew under a hand, and holds still as long as a finger is down", () => {
    const { world } = stage(); world.go("wave"); let done = 0; world.ready(10, () => done++, "go on"); assert(world.way().label === "go on" && world.way().lit); world.wait.left = 2; close(world.way().x, 0.8, 1e-9); world.touch(); assert(world.wait.left === 14 && world.way().x === 0, `${world.wait.left}`); world.touch(); assert(world.wait.left === 14); press(world); assert(done === 1 && !world.wait);
    const calm = stage(true).world; calm.go("wave"); calm.ready(10); assert(calm.way().x === 1, "where nothing moves by itself it is full at once");
  });
  test("the way on: a scene that does not come is offered up after a while, and taken back if it comes after all", () => {
    const { world, quiet } = stage(); world.go("wave"); quiet.act.phase = "coming"; for (let i = 0; i < 190; i++) world._late(0.1); assert(!world.wait, "19 seconds are not late"); for (let i = 0; i < 20; i++) world._late(0.1); assert(world.way().lit && world.way().label === "next: the sea itself", world.way().label);
    quiet.act.phase = "guess"; world._late(0.1); assert(!world.wait, "it came"); quiet.act.phase = "coming"; for (let i = 0; i < 210; i++) world._late(0.1); quiet.act.phase = "broken"; world.ready(5); world._late(0.1); assert(world.wait, "what the scene itself says stays");
  });
  test("the thread: a place pressed on the globe is a visit, and leads back to the free Earth; the story keeps its place", () => {
    const { world, went, leave } = stage(); world.start(); world.visit("land", "venice"); assert(world.way().label === OUT && !world.begun, "before the story"); press(world); assert(world.free && !world.act && world.line.hidden && world.way().label === BEGIN, world.way().label);
    world.go("wave"); world.seen.add("oil"); leave(); assert(world.free && world.way().label === BACK); world.visit("land", "shanghai"); assert(world.way().label === OUT, `in Shanghai: ${world.way().label}`); press(world); assert(world.at === "wave" && !world.seen.has("land"), "one city is not all of them"); press(world); assert(went.at(-1) === "sea" && !world.free, went.join());
    world.go("land", "jakarta"); leave(); world.visit("roof"); leave(); press(world); assert(went.at(-1) === "land:shanghai", went.join());
  });
  test("the thread: a scene left in the middle is taken up in the middle", async () => {
    const { world, quiet, went, leave } = stage(); world.go("oil"); quiet.act.progress = 0.4; leave(); assert(!world.seen.has("oil")); const enter = quiet.enter; let sought = null; quiet.enter = (...a) => { const p = enter(...a); quiet.act.seek = (x) => (sought = x); return p; }; press(world); await null; await null; assert(went.at(-1) === "oil" && sought === 0.4, `${went} ${sought}`);
  });
  test("the thread: it goes along to another page and back, and nonsense in the store is not believed", () => {
    const was = sessionStorage.getItem("pelagos-story"); try { const a = stage().world; a.go("land", "venice"); a.seen.add("oil"); a.keep(); const b = stage().world; assert(b.recall() && b.at === "land" && b.seen.has("oil") && b.seen.has("land") && b.begun && b.way().label === BACK && b._to().id === "roof", b.way().label); sessionStorage.setItem("pelagos-story", '{"at":"x","seen":["<b>"]}'); assert(!stage().world.recall()); sessionStorage.setItem("pelagos-story", "{"); assert(!stage().world.recall()); }
    finally { if (was === null) sessionStorage.removeItem("pelagos-story"); else sessionStorage.setItem("pelagos-story", was); }
  });
}
