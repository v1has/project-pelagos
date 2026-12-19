// Three ways to change what the globe is, on the real layers and renderer. Compared in
// docs/design/interaction.md. Not published (pelagos/publish.py leaves this folder out).
import { createContext } from "../src/gl.js";
import { Globe, loadBasemap } from "../src/globe.js";
import { Camera } from "../src/camera.js";
import { Earth } from "../src/earth.js";
import { Layers } from "../src/layers.js";
import { DecodePool } from "../src/decode-pool.js";
import { STOPS, lookAt, waterLevel, heightText } from "../src/stops.js";
import { el } from "../src/ui.js";

const which = new URLSearchParams(location.search).get("p") || "line", ui = document.getElementById("ui");
const tall = { hills: 100000, seafloor: 12, level: 12000 }, bm = await loadBasemap("../assets/basemap.bin"), pool = new DecodePool();
function stage(id) {
  const cv = document.getElementById(id), gl = createContext(cv), globe = new Globe(gl, bm, { int16: true });
  const layers = new Layers(gl, pool, { base: "../data/layers" }), earth = new Earth(gl, globe, layers);
  return { cv, gl, globe, layers, earth };
}
const A = stage("a"), B = which === "porthole" ? stage("b") : null, cam = new Camera(A.cv);
for (const S of [A, B]) if (S) Promise.all(["ground", "height", "push", "stretch"].map((n) => S.layers.load(n))).then(() => (S.ok = true));
let s = which === "porthole" ? 2 : +(new URLSearchParams(location.search).get("s") ?? 2), goal = s, inner = 5;
cam.autoSpeed = 1;
function draw(S, pos) {
  const { gl, cv, globe, earth, layers } = S, d = Math.min(2, devicePixelRatio);
  cv.width = cv.clientWidth * d; cv.height = cv.clientHeight * d;
  gl.viewport(0, 0, cv.width, cv.height); gl.clearColor(0.016, 0.024, 0.039, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  const v = cam.matrices(cv.width / cv.height), k = lookAt(pos, tall);
  if (k.body && earth.ready) { v.earth = { ground: earth.layer("ground"), height: earth.layer("height"), disp: k.disp, relief: k.relief, sea: k.sea, step: 0.002, cut: null }; earth.draw(v, k.weights, { px: d }); }
  else globe.draw(v);
  globe.drawLines(v, { coast: 0.4, graticule: 0.03 });
}
if (which === "porthole") {
  B.cv.hidden = false;
  const ring = el("div", { class: "ring" }), tag = el("div", { class: "tag" }); ui.append(ring, tag);
  const move = (x, y) => { const r = Math.min(innerWidth, innerHeight) * 0.2; B.cv.style.setProperty("clip-path", `circle(${r}px at ${x}px ${y}px)`);
    for (const [k, v] of [["left", x - r], ["top", y - r], ["width", 2 * r], ["height", 2 * r]]) ring.style.setProperty(k, `${v}px`);
    tag.style.setProperty("left", `${x}px`); tag.style.setProperty("top", `${y + r}px`); tag.textContent = STOPS[inner].title; };
  addEventListener("pointermove", (e) => move(e.clientX, e.clientY)); move(innerWidth / 2, innerHeight / 2);
  addEventListener("keydown", (e) => { const n = +e.key; if (n >= 1 && n <= 7) inner = n - 1; });
} else if (which === "line") {
  const box = el("div", { class: "line" }), lead = el("div", { class: "lead" }), say = el("div", { class: "say" }); ui.append(box, say); box.append(lead);
  const tags = STOPS.map((t, i) => { const b = el("b", null, t.label); b.style.setProperty("top", `${(i / 6) * 100}%`); box.append(b); return b; });
  let on = false;
  lead.addEventListener("pointerdown", (e) => { on = true; lead.setPointerCapture(e.pointerId); });
  lead.addEventListener("pointermove", (e) => { if (!on) return; const r = box.getBoundingClientRect(); s = goal = Math.min(6, Math.max(0, ((e.clientY - r.top) / r.height) * 6)); });
  lead.addEventListener("pointerup", () => { on = false; goal = Math.round(s); });
  var show = () => { lead.style.setProperty("top", `${(s / 6) * 100}%`); tags.forEach((b, i) => b.classList.toggle("on", Math.round(s) === i));
    say.textContent = s > 4.05 && s < 4.95 ? `water level ${heightText(waterLevel(s))}` : STOPS[Math.round(s)].title; };
} else {
  const box = el("div", { class: "rooms" }); ui.append(box);
  STOPS.forEach((t, i) => { const b = el("button", null, t.title); b.addEventListener("click", () => (goal = i)); box.append(b); });
}
let last = performance.now();
(function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now; cam.update(dt, now);
  s += (goal - s) * (1 - Math.exp(-dt * 3)); if (Math.abs(goal - s) < 1e-3) s = goal;
  draw(A, s); if (B) draw(B, inner); show?.();
  requestAnimationFrame(frame);
})(last);
window.__proto = { cam, A, B, set: (v) => { s = goal = v; }, set inner(v) { inner = v; }, get ready() { return !!A.ok && A.earth.ready && (!B || (B.ok && B.earth.ready)); } };
