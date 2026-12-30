// Combinations of layers, gaps in the data told apart, the parcel on a slope, and the engine's drawing parts.
import { createContext, program } from "../src/gl.js";
import { SURFACES, SHAPES, VIEWS, DRAINED, makeScene, sameScene, viewLike, layersOf, needsOcean, clockOf, sceneLook, easeLook, remarks, creditScene, formatValue, titleOf, keyOf } from "../src/scene.js";
import { COVERAGE_SOURCES, stateAt, gapName } from "../src/coverage.js";
import { liveSources } from "../src/earth.js";
import { carriedOn, samplePair } from "../src/layers.js";
import { define } from "../src/shaders.js";
import { G, DRAG, coriolis, slopeAt, balanceFlow, dropParcel, turnBetween } from "../src/balance.js";
import { Tilt } from "../src/tilt.js";
import { Camera } from "../src/camera.js";
import { indexOf } from "../src/stops.js";
import { LESSONS } from "../src/lesson-list.js";

const TALL = { hills: 100000, floor: 12, level: 12000 };

export function registerSceneTests(test, { assert, close }) {
  test("scene: any colour goes with any shape; what cannot exist falls away", () => {
    let n = 0;
    for (const surface of Object.keys(SURFACES)) for (const shape of Object.keys(SHAPES)) for (const current of [true, false]) {
      const s = makeScene({ surface, shape, current, sea: DRAINED }), l = sceneLook(s, TALL);
      assert(s.surface === surface && s.shape === shape, "kept");
      assert(s.sea === (shape === "floor" ? DRAINED : 0), "only a sea with a floor can be let out");
      assert(l.ocean === (current && shape !== "floor" ? 1 : 0), "no currents on a drained floor");
      assert([...l.disp, ...l.relief, l.sea].every(Number.isFinite) && Object.values(l.weights).filter(Boolean).length <= 1, "one colour");
      assert(l.disp.filter(Boolean).length === (shape === "ball" ? 0 : 1), "one shape"); n++;
    }
    const s = makeScene({ surface: "constructor", shape: "nonsense", sea: NaN, extra: 1 });
    assert(s.surface === "none" && s.shape === "ball" && s.sea === 0 && !("extra" in s), "unknown parts are refused");
    return `${n} combinations`;
  });

  test("scene: named views are real, distinct, and lead to an existing depth of the line", () => {
    const made = VIEWS.map((v) => makeScene(v.scene));
    made.forEach((s, i) => { assert(viewLike(s) === VIEWS[i], `${VIEWS[i].id} is found again`); assert(indexOf(VIEWS[i].stop) >= 0, "its stop exists"); });
    for (const l of LESSONS) assert(l.ask.endsWith("?") && l.at.length === 2, "an experiment begins with a question");
  });

  test("scene: the clock, the layers and the remarks follow what is combined", () => {
    const on = (p) => makeScene(p);
    assert(clockOf(on({ surface: "height", wind: true })) === "still" && clockOf(on({ surface: "stretch" })) === "window", "clock");
    assert(clockOf(on({ surface: "floor" })) === "none" && clockOf(on({ surface: "floor", current: true })) === "play", "a floor has no date, a current does");
    assert(String(layersOf(on({ surface: "height", shape: "hills" }))) === "height" && layersOf(on({ surface: "push", shape: "level" })).length === 2, "layers");
    assert(!needsOcean(on({ wind: true, surface: "floor" })) && needsOcean(on({ shape: "hills" })), "ocean");
    const said = (p) => remarks(on(p)).join(" ");
    assert(said({ surface: "height", wind: true }).includes("one moment") && said({ surface: "height", wind: true }).includes("separate systems"), "times and systems");
    assert(said({ surface: "floor", current: true }).includes("not shown") && said({ surface: "floor", shape: "floor", sea: DRAINED, current: true }).includes("no water"), "floor");
    assert(!remarks(on({ wind: true })).length, "nothing to say about one field");
    const names = (p, have) => creditScene(on(p), have).map((x) => x[0]).join(", "), have = { windSrc: "pred", pred: "GraphCast", ref: "ERA5", ocean: "HYCOM" };
    assert(names({ surface: "werror" }, have) === "GraphCast wind, ERA5 wind" && names({ wind: true, current: true }, have) === "GraphCast wind, HYCOM currents", "sources");
    assert(names({ surface: "floor", shape: "floor", sea: DRAINED, current: true }, have) === "SRTM15+ seafloor", "what is not drawn is not credited");
  });

  test("scene: every scene turns into every other and arrives exactly", () => {
    const looks = VIEWS.map((v) => sceneLook(makeScene(v.scene), TALL));
    for (const a of looks) for (const b of looks) {
      let l = a, was = a.sea;
      for (let i = 0; i < 1500 && JSON.stringify([l.weights, l.disp, l.sea, l.live, l.wind, l.ocean]) !== JSON.stringify([b.weights, b.disp, b.sea, b.live, b.wind, b.ocean]); i++) {
        l = easeLook(l, b, 1 / 60);
        assert(Number.isFinite(l.sea) && (b.sea <= a.sea ? l.sea <= was + 1e-9 : l.sea >= was - 1e-9), "the sea falls or rises, never both"); was = l.sea;
      }
      close(JSON.stringify(l.disp) === JSON.stringify(b.disp) && l.sea === b.sea ? 0 : 1, 0, 0, "arrived");
    }
    return `${looks.length ** 2} ways`;
  });

  test("scene: every combination has a title, and a key for whatever has a colour", () => {
    for (const surface of Object.keys(SURFACES)) for (const shape of Object.keys(SHAPES)) for (const wind of [true, false]) for (const current of [true, false]) {
      const s = makeScene({ surface, shape, wind, current }), k = keyOf(s);
      assert(/^[A-Z]/.test(titleOf(s)) && !/undefined/.test(titleOf(s)), titleOf(s));
      assert(surface !== "none" || wind || current ? k.hi > k.lo && k.pos(1) === 1 && k.trails === (surface === "none") : k === null, "key");
    }
  });
  test("scene: values are written with the sign and digits they deserve", () => {
    assert(formatValue("height", -0.891) === "−0.89" && formatValue("height", 1.2) === "+1.20", "height");
    assert(formatValue("floor", -4459.4) === "−4 459".replace(" ", "\u00a0") && formatValue("cspeed", 0.304) === "0.30" && formatValue("cspeed", NaN) === "—", "others");
  });

  test("gaps: loading, land, calm, outside the model and the model's coast are told apart", () => {
    const at = (o) => stateAt({ lat: 42, lon: 50.5, land: false, gap: 0, value: NaN, ...o });
    assert(at({ value: null }).state === "loading" && at({ value: 0.3 }).state === "data", "present");
    assert(at({ value: 0.002 }).state === "calm" && at({ value: 0 }).state === "calm", "calm water has a value");
    assert(at({ land: true, gap: 1 }).state === "land" && at({ gap: null }).state === "edge", "land first; unknown gaps are not claimed");
    const c = at({ gap: 1 }); assert(c.state === "gap" && c.text.includes("Caspian") && c.text.includes("does not contain"), c.text);
    assert(gapName(-79, -50).includes("ice shelves") && gapName(36, -30) === null, "names only where certain");
  });

  test("coast: the picture carries the last water on for a few cells, and what is read there stays without a value", () => {
    const X = -32768, g = { nlat: 5, nlon: 10, lat0: 0, lon0: 0, dlat: 36, dlon: 36 }, d = new Int16Array(100).fill(X); for (let r = 0; r < 5; r++) { d[2 * (10 * r)] = 100; d[2 * (10 * r) + 1] = 0; }
    const keep = d.slice(), a = carriedOn(d, g, 2), at = (c) => a[2 * (20 + c)]; assert(d.every((v, i) => v === keep[i]), "the numbers were changed");
    assert([1, 2, 8, 9].every((c) => at(c) === 100) && [3, 5, 7].every((c) => at(c) === X), `${[...Array(10).keys()].map(at)}`); assert(samplePair(d, g, [1, 1], 72, 72) === null && samplePair(d, g, [1, 1], 72, 0)[0] === 100, "read");
  });
  test("engine shaders compile: gaps, and moving fields on the shaped Earth", () => {
    const gl = createContext(document.createElement("canvas"));
    program(gl, ...COVERAGE_SOURCES); program(gl, ...COVERAGE_SOURCES.map((s) => define(s, "SHAPED")));
    for (const k of ["LIVE", "VORTICITY"]) program(gl, ...liveSources(k));
  });

  // A plane tilted by `rise` metres per degree of latitude.
  const plane = (rise) => (lat) => rise * lat;
  test("parcel: without spin it runs straight downhill; with it, it ends along the slope", () => {
    const lat = 40, rise = -1.1, h = plane(rise), s = slopeAt(h, lat, 0), f = coriolis(lat), b = balanceFlow(s, lat);
    close(s[0], 0, 1e-15, "no slope east"); close(b[0], (-G * s[1]) / f, 1e-12, "balance"); assert(b[0] > 0 && Math.abs(b[1]) < 1e-12, "high on the right in the north");
    assert(balanceFlow(slopeAt(h, -lat, 0), -lat)[0] < 0, "high on the left in the south");
    const still = dropParcel(h, lat, 0, { spin: 0, hours: 12 }).at(-1), t = 12 * 3600, want = (-G * s[1] / DRAG) * (1 - Math.exp(-DRAG * t));
    close(still.v, want, 1e-9, "speed downhill as computed by hand"); assert(still.lat > lat && Math.abs(still.lon) < 1e-9, "north, where it is lower");
    const end = dropParcel(h, lat, 0, { hours: 400 }).at(-1), f1 = coriolis(end.lat), off = turnBetween([-end.sx, -end.sy], [end.u, end.v]);
    close(off, Math.atan(f1 / DRAG) * 180 / Math.PI, 0.5, "to the right of downhill, short of 90 degrees by the drag alone");
    close(Math.hypot(end.u, end.v), (G * Math.hypot(end.sx, end.sy)) / Math.hypot(f1, DRAG), 0.02, "settled speed");
    const other = dropParcel(h, lat, 0, { spin: -1, hours: 400 }).at(-1); assert(other.u < -0.5 && end.u > 0.5, "backwards: the other way");
    return `${off.toFixed(1)}° from downhill`;
  });

  test("parcel: without drag it loops with the inertial period", () => {
    const path = dropParcel(plane(-1.1), 40, 0, { hours: 60, drag: 1e-12 }), T = (2 * Math.PI) / coriolis(40) / 3600;
    let best = null; for (const p of path) if (p.h > 5 && p.h < 30 && (!best || Math.hypot(p.u, p.v) < Math.hypot(best.u, best.v))) best = p;
    close(best.h, T, 0.4, "comes to rest again after one turn"); return `${T.toFixed(1)} h`;
  });

  test("slanting view: looks across its place and gives the camera back", () => {
    const c = document.createElement("canvas"); Object.assign(c.style, { width: "400px", height: "300px", position: "fixed" }); document.body.append(c);
    const cam = new Camera(c), t = new Tilt(cam, 38, -69, { lift: () => 0.02 });
    for (let i = 0; i < 200; i++) t.update(1 / 60);
    const m = cam.matrices(4 / 3), p = cam.locate(38, -69, m, 1.02), r = c.getBoundingClientRect();
    close(p[0], r.left + 200, 0.5, "in the middle"); close(p[1], r.top + 150, 0.5, "in the middle");
    const back = cam.pick(...p, m.inv, m.eye, () => 0.02); close(back[0], 38, 0.01, "and picked again");
    t.leave(); for (let i = 0; i < 200; i++) t.update(1 / 60);
    assert(t.done && cam.pose === null, "gone"); c.remove();
  });

  test("scene: a scene is compared by what it shows", () => { assert(sameScene(makeScene({ wind: 1 }), makeScene({ wind: true })) && !sameScene(makeScene({}), makeScene({ wind: true })), "same"); });
}
