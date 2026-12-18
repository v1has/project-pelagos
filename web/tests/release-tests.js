// Release experiments: the browser integrator against pelagos/release.py fixtures.
import { distanceKm, ring, releaseTracks, positionAt, separationAt, fieldSource } from "../src/release.js";
import { StreamedField } from "../src/stream.js";
import { createContext } from "../src/gl.js";
import { parseDrifters } from "../src/drifters.js";
import { parseLink, verdict } from "../src/lab.js";
import { TrackLayer } from "../src/tracks.js";
import { Camera } from "../src/camera.js";
import { latLonToXyz } from "../src/geo.js";

const D2R = Math.PI / 180;

// The fixture's field as an analytic-on-grid provider, float precision, via the same bilinear.
async function source(fx, { int16 = false } = {}) {
  const g = fx.grid, n = g.nlat * g.nlon, SC = int16 ? 0.001 : 1;
  const steps = fx.times.map((_, k) => {
    const a = int16 ? new Int16Array(2 * n) : new Float64Array(2 * n);
    for (let r = 0; r < g.nlat; r++) for (let c = 0; c < g.nlon; c++) {
      const la = (g.lat0 + r * g.dlat) * D2R, lo = (g.lon0 + c * g.dlon) * D2R, i = 2 * (r * g.nlon + c);
      const land = r >= fx.land[0] && r < fx.land[1] && c >= fx.land[2] && c < fx.land[3];
      const u = 2 * Math.cos(la) + 1.5 * Math.sin(3 * lo + 0.4 * k), v = 1.2 * Math.cos(2 * lo - 0.5 * k) * Math.cos(la);
      a[i] = land ? -32768 : int16 ? Math.round(u / SC) : u; a[i + 1] = land ? -32768 : int16 ? Math.round(v / SC) : v;
    }
    return a;
  });
  const calls = [];
  const sf = new StreamedField(createContext(document.createElement("canvas")), {
    provider: { load: async (l, t) => { calls.push(t); return steps[t]; } },
    entry: { scale: SC, offset: 0, missing: -32768 }, grid: g, levels: [{ factor: 1, grid: g }], times: fx.times, cpuBudget: 2 * steps[0].byteLength });
  return { src: fieldSource(sf), calls, sf };
}

export function registerReleaseTests(test, { fx, assert, close }) {
  const f = fx.release;
  const points = f.lat.map((la, i) => [la, f.lon[i]]);

  test("release: distances and rings match pelagos.release", () => {
    for (const c of f.distance) close(distanceKm(...c.p), c.km, 1e-6, `distance ${c.p}`);
    ring(f.ring.lat, f.ring.lon, f.ring.km).forEach(([la, lo], i) => {
      close(la, f.ring.points[i][0], 1e-9, "ring lat"); close(lo, f.ring.points[i][1], 1e-9, "ring lon");
    });
  });

  for (const name of ["evolving", "frozen"])
    test(`release: ${name} RK4 tracks match pelagos.release to a millimetre, ending at land alike`, async () => {
      const { src } = await source(f);
      const tr = await releaseTracks(src, points, f.t0, f.t1, { frozen: name === "frozen" });
      let worst = 0;
      f[name].forEach((want, j) => {
        const valid = want.filter(Boolean).length;
        assert(tr[j].length === valid, `track ${j}: ${tr[j].length} points, expected ${valid}`);
        tr[j].forEach((p, k) => { worst = Math.max(worst, distanceKm(p.lat, p.lon, ...want[k])); });
      });
      assert(worst < 1e-6, `worst difference ${worst} km`);
      assert(tr[13].length === 0 && tr[12].length < 21, "the point on land has no track; its neighbour stops at the coast");
    });

  test("release: int16 storage changes a 20 h track by metres, not kilometres", async () => {
    const { src } = await source(f, { int16: true });
    const tr = await releaseTracks(src, points.slice(0, 12), f.t0, f.t1);
    const worst = Math.max(...tr.map((t, j) => { const p = t[t.length - 1], w = f.evolving[j][t.length - 1]; return distanceKm(p.lat, p.lon, ...w); }));
    assert(worst < 0.05, `${worst} km`);
  });

  test("release: frozen tracks read only the release time's steps; evolving tracks stream two at a time", async () => {
    const a = await source(f); await releaseTracks(a.src, points.slice(0, 1), f.t0, f.t1, { frozen: true });
    assert(String([...new Set(a.calls)]) === "0,1", `frozen read steps ${a.calls}`);
    const b = await source(f); await releaseTracks(b.src, points.slice(0, 1), f.t0, f.t1);
    assert(String([...new Set(b.calls)]) === "0,1,2,3,4", `evolving read ${b.calls}`);
    assert(b.sf.cpu.size <= 3, `${b.sf.cpu.size} slices held`);
  });

  test("release: a cancelled release stops; positions between hours stay on the track", async () => {
    const { src } = await source(f), ctrl = new AbortController();
    const tr = await releaseTracks(src, points.slice(0, 2), f.t0, f.t1, { signal: ctrl.signal, onHour: (_, k) => { if (k === 3) ctrl.abort(); } });
    assert(tr[0].length === 4, `${tr[0].length} points after cancelling at hour 3`);
    const mid = positionAt(tr[0], f.t0 + 1.5);
    const a = tr[0][1], b = tr[0][2];
    close(distanceKm(a.lat, a.lon, ...mid), distanceKm(a.lat, a.lon, b.lat, b.lon) / 2, 1e-6, "midpoint");
    assert(positionAt(tr[0], f.t0 + 10) === null && separationAt(tr[0], tr[1], f.t0 + 10) === null, "no invented position after a track ends");
  });

  // ---- untrusted inputs
  const file = () => ({ format: "pelagos-drifters", format_version: 1, start: "2022-01-01T06:00:00Z", step_hours: 6, steps: 3, depth_m: 15,
    model: "m", observed: "o", summary: { leads: { 72: { cases: 5, median_km: { evolving: 1, frozen: 2, stay: 3 }, frozen_minus_evolving_km: { median: 1, ci95: [0, 2] }, stay_minus_evolving_km: { median: 1, ci95: [0, 2] } } } },
    drifters: [{ id: "123", observed: [[0, 0], [1, 1], [2, 2]], evolving: [[0, 0], [1, 1], null], frozen: [[0, 0], null, [2, 2]] }] });

  test("release: drifter files are validated; a model track ends at its first gap", () => {
    const d = parseDrifters(file());
    assert(d.drifters[0].evolving.length === 2 && d.drifters[0].frozen.length === 1 && d.t1 - d.t0 === 12, "tracks");
    const bad = [(x) => (x.format = "x"), (x) => (x.start = "soon"), (x) => (x.steps = 1e9), (x) => (x.drifters[0].id = "<img>"),
      (x) => (x.drifters[0].observed[1] = null), (x) => (x.drifters[0].observed[1] = [95, 0]), (x) => (x.drifters[0].frozen = []),
      (x) => (x.drifters[0].evolving[0] = ["1", 2]), (x) => (x.summary = {}), (x) => (x.summary.leads[72].median_km.frozen = "<b>"),
      (x) => (x.summary.leads[72].frozen_minus_evolving_km.ci95 = [1]), (x) => (delete x.summary.leads[72].stay_minus_evolving_km), (x) => (x.drifters = []), (x) => (x.model = null)];
    bad.forEach((f, i) => { const x = file(); f(x); let ok = true; try { parseDrifters(x); } catch { ok = false; } assert(!ok, `bad case ${i} accepted`); });
  });

  test("release: the buoy summary names a winner only when the interval excludes zero", () => {
    const v = (median, lo, hi) => verdict({ median, ci95: [lo, hi] });
    assert(v(2, 0.5, 4).startsWith("Changing currents beat frozen"), "evolving better");
    assert(v(-2, -4, -0.5).startsWith("Changing currents do worse"), "frozen better");
    assert(v(1, -0.2, 3).includes("not clearly") && v(0, 0, 0).includes("not clearly"), "undecided");
  });

  test("release: links repeat a release and ignore anything malformed", () => {
    const l = parseLink("?lab=ocean&at=36.14,-69.38&t=2022-01-03T12");
    assert(l.mode === "ocean" && l.at[0] === 36.14 && l.at[1] === -69.38 && l.tH === Date.parse("2022-01-03T12:00:00Z") / 3.6e6, JSON.stringify(l));
    for (const s of ["", "?lab=constructor", "?lab=<b>", "?at=1,2"]) assert(parseLink(s) === null, s);
    const m = parseLink("?lab=wind&at=95,10&t=2022-99-99T99");
    assert(m.at === null && m.tH === null, "out-of-range values dropped");
  });

  test("release: tracks draw on the near side only, dashed and future parts as specified", () => {
    const cv = document.createElement("canvas"); cv.width = cv.height = 200; cv.style.width = cv.style.height = "200px";
    document.body.append(cv);
    const gl = createContext(cv), cam = new Camera(cv), layer = new TrackLayer(gl);
    cam.lat = 0; cam.lon = 0; cam.dist = 4;
    const at = (lon, dashed) => ({ points: Array.from({ length: 25 }, (_, k) => ({ tH: k, xyz: latLonToXyz(0, lon - 24 + 2 * k) })), color: [1, 1, 1, 1], width: 3, dashed });
    const lit = (tracks, tH) => {
      layer.setTracks(tracks); gl.viewport(0, 0, 200, 200); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
      layer.draw(cam.matrices(1), tH, 0, 200, 200);
      const px = new Uint8Array(4 * 200 * 200); gl.readPixels(0, 0, 200, 200, gl.RGBA, gl.UNSIGNED_BYTE, px);
      let bright = 0, faint = 0; for (let i = 0; i < px.length; i += 4) { if (px[i] > 200) bright++; else if (px[i] > 30 && px[i] < 110) faint++; }
      return { bright, faint };
    };
    const full = lit([at(0, false)], 24), far = lit([at(180, false)], 24), dash = lit([at(0, true)], 24), future = lit([at(0, false)], 0);
    cv.remove();
    assert(gl.getError() === 0, "GL error");
    assert(full.bright > 80, `near side ${full.bright}`); assert(far.bright + far.faint === 0, "a track behind the globe is visible");
    assert(dash.bright > 0.35 * full.bright && dash.bright < 0.65 * full.bright, `dashes cover ${dash.bright} of ${full.bright}`);
    assert(future.bright < 0.15 * full.bright && future.faint > 0.5 * full.bright, "hours after the current time are faint");
  });
}
