// The unified observatory: camera flights, the globe that unrolls, marks on the outline, labels, and
// what the journey and the experiments rely on.
import { Camera, flightPath, glideIn } from "../src/camera.js";
import { Tilt } from "../src/tilt.js";
import { limbSine } from "../src/corona.js";
import { weigh, collide } from "../src/hotspots.js";
import { PLACES, placeOf } from "../src/places.js";
import { LESSONS } from "../src/lesson-list.js";
import { SECTIONS } from "../src/track.js";
import { SURFACES, makeScene } from "../src/scene.js";
import { largest, STATIONS, TravelStory } from "../src/travel.js";
import { along, paced, swept, turnOf, Unfold } from "../src/unfold.js";
import { foldOf } from "../src/corona.js";
import { Balance, meant } from "../src/lesson-balance.js";
import { Rafts } from "../src/lesson-rafts.js";
import { angleBetween } from "../src/geo.js";
import { swell } from "../src/arcs.js";
import { CITIES, ROOF, tempo, voyage } from "../src/climb.js";
import { reading } from "../src/parts.js";

export function registerUnifiedTests(test, { assert, close }) {
  function withCamera(fn, W = 800, H = 600) {
    const c = document.createElement("canvas"); c.style.cssText = `position:fixed;left:0;top:0;width:${W}px;height:${H}px;opacity:0;pointer-events:none`; document.body.append(c);
    try { const cam = new Camera(c); cam.autoRotate = false; return fn(cam, c, W, H); } finally { c.remove(); }
  }
  const step = (cam, s) => { for (let t = 0; t < s; t += 1 / 60) cam.update(1 / 60, performance.now()); };

  test("flights: begin and end exactly, rise for long ways, never jump, and never leave the ceiling", () => {
    const ways = [[[0, 0, 1.4], [10, 10, 1.4]], [[38, -69, 1.5], [-39, 20, 1.5]], [[0, 179, 3], [0, -179, 3]], [[80, 10, 2], [80, -170, 2]], [[0, 0, 1.4], [0.1, 180, 1.4]], [[20, 20, 2], [20, 20, 2]], [[20, 20, 8], [20, 20, 1.2]]];
    for (const [a, b] of ways) for (const most of [4, 9]) {
      const f = flightPath(a, b, { most }), at = (s) => f.at(s), p0 = at(0), p1 = at(1); let last = p0, worst = 0, top = 0;
      close(angleBetween(p0, a), 0, 1e-6, "start"); close(angleBetween(p1, b), 0, 1e-6, "end"); close(p0[2], a[2], 1e-6, "start height"); close(p1[2], b[2], 1e-6, "end height");
      for (let i = 1; i <= 400; i++) { const p = at(i / 400); assert(p.every(Number.isFinite), "finite"); worst = Math.max(worst, angleBetween(p, last) / (p[2] - 0.98)); top = Math.max(top, p[2]); last = p; }
      assert(worst < 0.2, `jumps by ${worst}`); assert(top - 1 <= 1.021 * (Math.max(most, a[2], b[2]) - 1), `rose to ${top}`); assert(f.T > 0 && f.T <= 5, `takes ${f.T} s`);
    }
    const far = flightPath([38, -69, 1.4], [-39, 20, 1.4], { most: 9 }); assert(far.at(0.5)[2] > 2, "one sees the way from above");
  });
  test("flights: they start and end gently", () => { close(glideIn(0), 0, 1e-12, "start"); close(glideIn(1), 1, 1e-12, "end"); assert(glideIn(0.01) < 0.001 && 1 - glideIn(0.99) < 0.001, "soft"); let was = 0; for (let x = 0; x <= 1; x += 0.01) { assert(glideIn(x) >= was - 1e-12, "forward only"); was = glideIn(x); } });
  test("flights: a new goal on the way is taken without a jump; a touch ends every flight", () => withCamera((cam, c) => {
    Object.assign(cam, { lat: 0, lon: 0, dist: 3, shift: [0, 0] }); cam.flyTo(40, 60, 2, 2); step(cam, 0.8);
    const here = [cam.lat, cam.lon, cam.dist]; cam.flyTo(-30, 20, 1.6, 2); cam.update(1 / 60, performance.now());
    assert(angleBetween(here, [cam.lat, cam.lon]) < 0.06 && Math.abs(cam.dist - here[2]) < 0.15, "jumped"); step(cam, 2.5);
    close(cam.lat, -30, 1e-3, "arrived"); close(cam.dist, 1.6, 1e-3, "arrived"); cam.flyTo(50, 50, 3, 2); step(cam, 0.3);
    c.dispatchEvent(new PointerEvent("pointerdown", { pointerId: 1, clientX: 400, clientY: 300, bubbles: true })); c.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1, clientX: 400, clientY: 300, bubbles: true }));
    assert(!cam.fly, "still flying"); const p = cam.lat; step(cam, 0.5); close(cam.lat, p, 0.5, "goes on by itself");
  }));
  test("flights: a slanting view is given up when the globe is taken before it arrives", () => withCamera((cam) => {
    const t = new Tilt(cam, 10, 10, { yields: true }); for (let i = 0; i < 20; i++) t.update(1 / 60); cam.hands++; for (let i = 0; i < 200; i++) t.update(1 / 60);
    assert(t.done && cam.pose === null, "still slanting");
  }));

  test("outline: the circle of the globe is where the globe is drawn, and latitudes meet it there", () => withCamera((cam, _, W, H) => {
    for (const [lat, dist, shift] of [[0, 4, [0, 0]], [35, 3, [0.2, -0.1]], [-50, 6, [-0.3, 0.2]]]) {
      Object.assign(cam, { lat, lon: 20, dist, shift }); const l = cam.limb(), m = cam.matrices(W / H);
      for (let a = 0; a < 360; a += 15) { const q = [Math.cos((a * Math.PI) / 180), Math.sin((a * Math.PI) / 180)]; assert(cam.pick(l.x + q[0] * l.r * 0.995, l.y + q[1] * l.r * 0.995, m.inv, m.eye), "inside"); assert(!cam.pick(l.x + q[0] * l.r * 1.005, l.y + q[1] * l.r * 1.005, m.inv, m.eye), "outside"); }
      for (const la of [-20, 0, 15]) { const s = limbSine(la, lat, dist); if (Math.abs(s) > 0.95) continue; const c = Math.sqrt(1 - s * s) * 0.999, p = cam.pick(l.x - c * l.r, l.y - s * 0.999 * l.r, m.inv, m.eye); assert(p && Math.abs(p[0] - la) < 2.5, `${la}° found at ${p?.[0]}`); }
    }
    cam.setFlat(true); assert(cam.limb() === null, "a map has no outline"); cam.setFlat(false);
  }));

  test("labels: what is visited comes first, then what suits the colour; others stay away", () => {
    const gulf = placeOf("gulf"), low = placeOf("low"), drake = placeOf("drake"), o = (q, near = 1, here = null) => ({ quantity: q, here, near });
    assert(weigh(low, o("cspeed", 1, low)) > weigh(gulf, o("cspeed")), "visited"); assert(weigh(gulf, o("cspeed")) > weigh(drake, o("cspeed")) && weigh(drake, o("cspeed")) > 0, "rank"); assert(weigh(low, o("cspeed", 3)) === 0, "a low of gravity has no say about currents"); assert(weigh(drake, o("cspeed", 2)) > weigh(drake, o("cspeed", 1)), "more from near");
    assert(collide([0, 0, 10, 10], [12, 0, 20, 10]) && !collide([0, 0, 10, 10], [17, 0, 20, 10]), "with air between them");
  });
  test("places: each leads to a scene that exists, and to sections and experiments that exist", () => {
    const ids = new Set(PLACES.map((p) => p.id)); assert(ids.size === PLACES.length, "named once");
    for (const p of PLACES) { const s = makeScene(p.scene); assert(Object.keys(p.scene).every((k) => s[k] === p.scene[k]), `${p.id}: scene`); assert(p.with.every((q) => SURFACES[q]), `${p.id}: quantity`); assert(!p.section || SECTIONS.some((x) => x.id === p.section), `${p.id}: section`); assert(!p.lesson || LESSONS.some((x) => x.id === p.lesson), `${p.id}: experiment`); assert(!/\d{2}/.test(p.note.replace("10 900", "").replace("22 km", "").replace("10\u00a0900", "")), `${p.id}: numbers are read, not written`); }
  });

  test("journey: eight places, each asks and goes there; the search skips land and waits for data", () => {
    assert(STATIONS.length === 8 && new Set(STATIONS.map((s) => s.id)).size === 8 && new Set(STATIONS.map((s) => s.name)).size === 8, "eight"); for (const s of STATIONS) assert(s.ask.endsWith("?") && typeof s.enter === "function" && !["done", "press", "turn"].includes(s.id), s.id);
    const f = (a, b) => (b > 5 ? NaN : a + b); assert(String(largest(f, [0, 4, 0, 10], 1).at) === "4,5" && String(largest(f, [0, 4, 0, 10], 1, -1).at) === "0,0", "largest and smallest"); assert(largest(() => null, [0, 1, 0, 1]) === null, "not loaded");
  });
  test("journey: the way on leads to every place once, from wherever one begins", () => {
    for (const from of [0, 4, 7]) { const t = Object.assign(Object.create(TravelStory.prototype), { i: from, done: new Set(), quiet: {}, phase: "ask" }), been = []; for (let k = 0; k < 9 && t.i >= 0; k++) { been.push(t.i); t.done.add(STATIONS[t.i].id); const [label] = t.way(); assert(k === 7 ? label === "arrive" : label.startsWith("next: "), label); t.i = t._open(t.i); } assert(been.length === 8 && new Set(been).size === 8, `${from}: ${been}`); }
  });
  test("the open Earth: the hand goes once around, clockwise, without a step back", () => {
    let was = 0; assert(swept(0) === 0 && swept(1) === 1, "ends"); for (let u = 0; u <= 1; u += 0.02) { assert(swept(u) >= was, "back"); was = swept(u); }
    const m = [500, 400], at = [[600, 400], [500, 500], [400, 400], [500, 300]].map((p) => turnOf(p, m)); assert(at.join() === "0,0.25,0.5,0.75", `right, below, left, above: ${at}`); close(turnOf([600, 399], m, 0.1), 1 - 0.1 / (2 * Math.PI) - Math.atan(0.01) / (2 * Math.PI), 1e-9, "just before the beginning comes last");
    const k = paced([0.3, 0.2, 0.25, 0.8]); let at0 = 0; for (let x = 0; x <= 1.001; x += 0.01) { const a = along(k, x); assert(a >= at0, "never back"); at0 = a; } assert(along(k, 0) === 0 && along(k, 1) === 1, "all the way"); const slow = along(k, 0.42) - along(k, 0.32), fast = along(k, 0.62) - along(k, 0.52); assert(slow < 0.6 * fast, `it lingers where three lie together: ${slow} against ${fast}`);
    const view = (lat, more) => ({ cam: { lat, dist: 2.6, limb: () => ({ x: 500, y: 400, r: 300 }), ...more } }), flat = foldOf(view(0)), north = foldOf(view(60)); close(flat.x, 800, 1e-9, "at the right edge"); close(flat.y, 400, 1e-9, "at the equator"); assert(north.y > 400 && Math.hypot(north.x - 500, north.y - 400) - 300 < 1e-6 && north.x > 740, `still at the right edge: ${north.x}, ${north.y}`); assert(foldOf(view(0, { pose: {} })) === null && foldOf(view(0, { limb: () => null })) === null, "not from near");
  });
  test("the ring: what one points at grows and stays under the hand, its neighbours give way, the ends do not move", () => {
    const S = swell(400, 30, 1, 100, 700), size = (a) => S(a + 30) - S(a); assert(S(400) === 400 && S(100) === 100 && S(700) === 700, "fixed"); let was = 99; for (let h = 100; h <= 700; h += 1) { assert(S(h) > was, `folds over at ${h}`); was = S(h); }
    assert(size(385) > 1.5 * 30 && size(415) < 30 && size(355) < 30 && size(445) < 27, `grown and shrunk: ${size(385)}, ${size(415)}, ${size(445)}`); assert(size(560) === 30, "further away nothing moves"); const edge = swell(104, 30, 1, 100, 700); assert(edge(100) === 100 && edge(104) === 104, "at the end"); assert(swell(400, 30, 0, 100, 700)(321) === 321, "at rest");
  });
  test("from city to city one goes over the globe, without a jump", () => {
    const A = [52.37, 4.9], B = [-6.2, 106.8], C = [40.7, -74], far = (p, q) => angleBetween(p.slice(0, 2), q.slice(0, 2)); for (const [a, b] of [[A, B], [[31.2, 121.5], C]]) { let was = voyage(a, b, 0.004, 0.005, 1.5, 0), top = 0; close(far(was, a), 0, 1e-6, "from here"); close(was[2], 0.004, 1e-9, "from this height");
      for (let i = 1; i <= 400; i++) { const v = voyage(a, b, 0.004, 0.005, 1.5, i / 400); assert(far(v, was) < 0.12 * was[2] + 0.002, `it jumps at ${i / 400}: ${far(v, was)} from ${was[2]}`); assert(Math.abs(Math.log(v[2] / was[2])) < 0.08, `too fast at ${i / 400}`); top = Math.max(top, v[2]); was = v; } close(far(was, b), 0, 1e-6, "there"); close(was[2], 0.005, 1e-9, "at that height"); assert(top > 1.4, "the globe is in view"); }
    assert(Math.abs(voyage([31, 121.5], [19, 72.8], 0.01, 0.01, 1, 0.5)[1] - 97) < 8 && voyage([0, 170], [0, -170], 0.01, 0.01, 1, 0.5)[1] > 170, "the short way round");
  });
  test("every city leaves its words standing long enough", () => {
    // The clock of the picture goes only as fast as its words can be read: counted here second by second, as it runs.
    const stands = (rows, long) => { const out = rows.map(() => 0); for (let s = 0; s < long; s += 0.02) out[rows.findLastIndex((r) => s >= r[0])] += 0.02 / tempo(rows, long, s); return out; };
    for (const [name, rows, long] of [...CITIES.map((c) => [c.name, c.words.map((q) => [q[0], q[1], typeof q[2] === "function" ? q[2]({ lower: () => 0.5 }) : q[2], q[3], q[4]]), c.long]), ["the roof", ROOF, 35.5]]) stands(rows, long).forEach((has, i) => {
      const [, title, text, small] = rows[i]; if (!title) return; const need = reading(title, text, small), more = (i ? 0 : 2) + (i === rows.length - 1 ? 2.5 : 0); assert(has + more > need - 0.2, `${name}, ${title}: ${has.toFixed(1)} s for ${need.toFixed(1)}`); assert(has < need + 9, `${name}, ${title}: it drags, ${has.toFixed(1)} s`);
    });
  });
  test("the open Earth: what the hand has not passed is hidden, a key lets everything stand, and what is made meanwhile comes too", () => {
    const box = document.createElement("div"); box.id = "tools"; box.style.cssText = "position:fixed;left:0;top:0;width:800px;height:600px"; const at = (x, y) => { const b = document.createElement("button"); b.style.cssText = `position:absolute;left:${x - 10}px;top:${y - 10}px;width:20px;height:20px`; box.append(b); return b; };
    const g = new Proxy({}, { get: () => () => {} }), ink = { _on: () => g }, core = { still: false, cam: { map: {} } }, seen = (b) => getComputedStyle(b).visibility === "visible" || b.getAnimations().some((x) => x.playState === "running");       // in the moment it starts, a motion is still at its hidden beginning
    document.body.append(box);
    try {
      const above = at(400, 100), right = at(700, 300), below = at(400, 500), left = at(100, 300), f = new Unfold(core, () => [400, 300]); let ended = 0; f.shut(); assert(![above, right, below, left].some(seen), "all hidden");
      f.open(() => ended++); const run = (till) => { for (let i = 0; i < 400 && f.u < till; i++) { f.before(1 / 60, ink); f.after(ink); } }; run(0.42);
      assert(seen(above) && seen(right) && !seen(below) && !seen(left) && f.passed([700, 300]) && !f.passed([100, 300]), "from twelve to the right"); const late = at(60, 300), early = at(460, 60); f.before(1 / 60, ink); f.after(ink); assert(!seen(late) && seen(early), "new pieces");
      run(0.6); assert(seen(below) && !seen(left), "then what lies below"); dispatchEvent(new KeyboardEvent("keydown", { key: "Shift" })); assert(f.u === 1 && ended === 1 && seen(left) && seen(late) && left.getAnimations().length === 0, "a key");
      f.close(() => ended++); for (let i = 0; i < 400 && f.u > 0; i++) { f.before(1 / 60, ink); f.after(ink); } assert(ended === 2 && f.u === 0 && !document.body.classList.contains("folding"), "and back"); f.shut(); assert(!seen(below), "closed"); core.still = true; f.open(); assert(f.u === 1 && seen(below) && seen(above), "with less motion it stands there at once");
    } finally { box.remove(); document.body.classList.remove("closed", "folding"); }
  });
  test("experiments: an arrow is read as one of four guesses", () => { assert(["down", "right", "up", "left"].every((w, i) => meant([0, 90, 180, -90][i]) === w) && meant(-179) === "up" && meant(39) === "down", "words"); });
}
