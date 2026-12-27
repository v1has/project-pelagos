// What the Dye and Adrift share, measured in the real page; and pictures of the prototype.
//   python scripts/serve.py --port 8791 --artifacts runs/site/artifacts &
//   node research/dye/measure.cjs desktop|phone coast|engine|gesture|pictures [folder]        writes docs/research/dye-<which>-<part>.json
const { chromium, devices } = require("playwright"), fs = require("fs"), path = require("path"), { createHash } = require("crypto");
const which = process.argv[2] || "desktop", part = process.argv[3], shots = process.argv[4], root = path.resolve(__dirname, "../.."), URL_ = "http://127.0.0.1:8791/prototypes/let-go.html";
const PLACES = { "Aegean": [37.4, 25.2], "Mauritius": [-20.4, 57.8], "Oresund": [55.8, 12.6], "Maldives": [4.2, 73.3], "Fiji, date line": [-17.2, 179.8], "Louisiana": [29.3, -89.6] };
const SEAS = { "off South Africa": [-34, 26.5], "off Cornwall": [49.6, -7], "off Mauritius": [-20.9, 57.9], "Gulf of Mexico": [28, -89], "Kuroshio": [32.5, 136], "Arabian Sea": [18, 66], "North Sea": [57, 3], "mid Pacific": [5, -150] };
(async () => {
  const phone = which === "phone", b = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] }), ctx = await b.newContext(phone ? devices["Pixel 7"] : { viewport: { width: 1440, height: 860 }, deviceScaleFactor: 1 }), page = await ctx.newPage(), bad = [];
  page.on("pageerror", (e) => bad.push(e.message)); page.on("console", (m) => m.type() === "error" && bad.push(m.text()));
  await page.goto(URL_); await page.waitForFunction(() => window.__proto, null, { timeout: 60000 }); if (phone) { const c = await ctx.newCDPSession(page); await c.send("Emulation.setCPUThrottlingRate", { rate: 4 }); }
  const out = { which }, note = (x) => console.error(((Date.now() - T0) / 1000).toFixed(0), x), T0 = Date.now(); note("page is there");
  if (part === "coast") for (const [k, at] of Object.entries(PLACES)) {
    const r = await page.evaluate(([la, lo]) => { const { detail } = window.__proto; detail.w = null; detail.ms.length = 0; const w = detail.look(la, lo); return { ms: detail.ms[0], a: Array.from(w.a.reduce((s, v, i) => { s[i >> 3] |= v << (i & 7); return s; }, new Uint8Array(Math.ceil(w.a.length / 8)))), corner: [Math.round(w.lat0 * 100), Math.round(w.lon0 * 100), w.n], lines: w.lines.length / 4 }; }, at);
    (out.coast ||= {})[k] = { corner: r.corner, "ms to make and hand over": Math.round(r.ms), lines: r.lines, sha256: createHash("sha256").update(Buffer.from(r.a)).digest("hex") };
  }
  if (part === "engine") out["dye against the drift engine without wind"] = await page.evaluate(async (seas) => {
    const { core, Forcing, drift, THINGS, shore } = window.__proto, R = await import("../src/release.js"), E = await import("../src/drift-engine.js"), land = await shore, res = {}, t0 = core.src.ocean.times[0], H = 72, f = new Forcing(core.src.ocean, core.src.ref), g = new Forcing(core.src.ocean, core.src.ref); g.sets[0].level = core.src.ocean.native; await Promise.all([f.load(t0, t0 + H), g.load(t0, t0 + H)]);
    const med = (a) => { a = a.filter(Number.isFinite).sort((x, y) => x - y); return a.length ? +a[Math.floor(a.length / 2)].toFixed(2) : null; };
    for (const [k, at] of Object.entries(seas)) {
      const n = 200, [la, lo] = E.disc(...at, 40, n), pts = Array.from(la, (x, i) => [x, lo[i]]); let t = performance.now(); const tr = await R.releaseTracks(R.fieldSource(core.src.ocean), pts, t0, t0 + H, { dtS: 1800 }), msDye = performance.now() - t, one = (F, L) => { const films = F.films(...at, t0, t0 + H); const s = performance.now(), o = drift(la, lo, t0, H, films[0], null, THINGS.buoy, { land: L, windage: 0 }); o.ms = performance.now() - s; return o; };
      const full = one(g, null), half = one(f, null), coast = one(f, land.land), off = (o) => med(tr.map((x, i) => (x.length === H + 1 && o.fate[i] === 0 ? R.distanceKm(x[H].lat, x[H].lon, o.lat[H * n + i], o.lon[H * n + i]) : NaN)));
      res[k] = { "km gone": med(tr.map((x, i) => (x.length === H + 1 ? R.distanceKm(la[i], lo[i], x[H].lat, x[H].lon) : NaN))), "km apart, same 0.24 deg field": off(full), "km apart, 0.48 deg as Adrift": off(half), "specks the dye loses": tr.filter((x) => x.length <= H).length / n, "specks on land in the engine": coast.fate.filter((x) => x === 1).length / n, "ms, dye": Math.round(msDye), "ms, engine": Math.round(half.ms) };
    } return res; }, SEAS);
  if (part === "gesture" || part === "pictures") {
  // The gesture: hold the sea, then the three others.
  const inner = page.frames().find((f) => f.url().includes("index.html")); await inner.evaluate(() => { const P = window.__pelagos; P.S.turn = false; P.turning(); P.setScene({ surface: "none", current: true, wind: false }); P.cam.lat = -34; P.cam.lon = 26.5; P.cam.dist = 1.25; }); await page.waitForTimeout(1500);
  const p = await inner.evaluate(() => { const l = window.__pelagos.locate(-34.6, 27.2); return [l[0] ?? l.x, l[1] ?? l.y]; });
  if (phone) { const c = await ctx.newCDPSession(page); await c.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: p[0], y: p[1] }] }); await page.waitForTimeout(900); await c.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); } else { await page.mouse.move(...p); await page.mouse.down(); await page.waitForTimeout(900); await page.mouse.up(); }
  note("held"); await inner.waitForFunction(() => window.__pelagos.dye?.run?.done >= window.__pelagos.dye?.run?.hours, null, { timeout: 60000 }).catch(() => bad.push("the hold did not pour dye")); out.poured = await inner.evaluate(() => { const r = window.__pelagos.dye?.run; return r && { km: Math.round(r.km), hours: r.hours, done: r.done, error: r.error }; });
  for (const k of ["oil", "person", "raft"]) { const t = Date.now(); await inner.click(`#dye button[data-k=${k}]`, { timeout: 20000 }).catch((e) => bad.push(`${k}: ${e.message.split("\n")[0]}`)); await page.waitForFunction((x) => window.__proto.going.has(x), k, { timeout: 60000 }).catch(() => bad.push(`${k} never came`)); note(k); (out["from press to picture, ms"] ||= {})[k] = Date.now() - t; }
  out["computing, ms"] = await page.evaluate(() => Object.fromEntries([...window.__proto.going].map(([k, x]) => [k, Math.round(x.ms)])));
  await inner.evaluate(() => { const P = window.__pelagos; P.setPlaying(false); P.S.t = P.dye.run.t0 + Math.min(70, P.dye.run.hours); }); await page.waitForTimeout(1500); out.says = await inner.evaluate(() => document.getElementById("dye").innerText.replace(/\s+/g, " "));
  if (shots) { await page.screenshot({ path: `${shots}/letgo-${which}.png` });
    if (part === "pictures") { await inner.evaluate(() => window.__pelagos.washDye()); for (const [k, at] of [["Aegean", PLACES.Aegean], ["Mauritius", PLACES.Mauritius], ["Maldives", PLACES.Maldives]]) { await inner.evaluate(([la, lo]) => { const P = window.__pelagos; P.setPicked(null); P.cam.lat = la; P.cam.lon = lo; P.cam.dist = 1.08; }, at); for (const on of [true, false]) { await page.evaluate(([on, at]) => { const d = window.__proto.detail, real = d.constructor.prototype.look; if (on) { delete d.look; d.w = null; d.look(...at); } else { d.off(); d.look = () => null; } }, [on, at]); await page.waitForTimeout(1200); await page.screenshot({ path: `${shots}/coast-${k}-${on ? "near" : "now"}.png` }); } } } }
  }
  out.errors = bad; if (part !== "pictures") fs.writeFileSync(`${root}/docs/research/dye-${which}-${part}.json`, JSON.stringify(out, null, 1)); console.log(JSON.stringify(out, null, 1)); await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
