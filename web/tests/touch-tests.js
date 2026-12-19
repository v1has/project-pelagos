// Touch: one finger holds the place it touched, two fingers also set the distance, and neither
// is mistaken for a tap. Phone drawing: trails of a given width, particles kept in view.
import { Camera } from "../src/camera.js";
import { ParticleLayer } from "../src/particles.js";
import { PHONE } from "../src/sheets.js";
import { createContext, floatTexture, program, rgbaTexture } from "../src/gl.js";
import { QUAD_VS, ADVECT_FS, define, int16Fields } from "../src/shaders.js";
import { RAMPS, rampTexels } from "../src/colormap.js";
import { latLonToXyz } from "../src/geo.js";

export function registerTouchTests(test, assert) {
  const W = 390, H = 844;
  function withCamera(fn) {
    const c = document.createElement("canvas");
    c.style.cssText = `position:fixed;left:0;top:0;width:${W}px;height:${H}px;opacity:0;pointer-events:none`;
    document.body.appendChild(c);
    try {
      const cam = new Camera(c);
      cam.autoRotate = false;
      const ev = (type, id, x, y) => c.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: "touch", clientX: x, clientY: y, bubbles: true }));
      const mats = () => cam.matrices(W / H);
      const at = (x, y) => { const m = mats(); return cam.pick(x, y, m.inv, m.eye); };
      const off = (ll, x, y) => { const p = cam.locate(ll[0], ll[1], mats()); return p ? Math.hypot(p[0] - x, p[1] - y) : Infinity; };
      return fn({ cam, ev, at, off, centre: () => [(1 + cam.shift[0]) * W / 2, (1 - cam.shift[1]) * H / 2] });
    } finally { c.remove(); }
  }
  const glide = (ev, id, a, b, n = 12) => { for (let k = 1; k <= n; k++) ev("pointermove", id, a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n); };

  test("touch: the place under a finger stays under it, at any latitude, distance and offset", () => withCamera(({ cam, ev, at, off, centre }) => {
    let worst = 0, n = 0;
    for (const dist of [10, 4, 1.8, 1.4]) for (const lat of [0, 28, -50, 60]) for (const shift of [[0, 0], [0.1, 0.35]]) {
      Object.assign(cam, { lat, lon: 170, dist, shift, vLon: 0, vLat: 0 });
      const [cx, cy] = centre(), r = Math.min(150, H / 2 / Math.tan(Math.PI / 12) / Math.sqrt(dist * dist - 1));
      const a = [cx - 0.4 * r, cy + 0.2 * r], b = [cx + 0.35 * r, cy + 0.1 * r], place = at(...a);
      ev("pointerdown", 1, ...a); glide(ev, 1, a, b);
      const e = off(place, ...b);
      ev("pointercancel", 1, ...b);
      assert(Math.abs(cam.lat) < 85, "this path should not reach the latitude limit");
      worst = Math.max(worst, e); n++;
    }
    assert(worst < 0.5, `${worst} px from the finger`);
    return `${n} drags, at most ${worst.toFixed(3)} px off`;
  }));

  test("touch: a pinch scales the height above the surface and keeps the place between the fingers", () => withCamera(({ cam, ev, at, off, centre }) => {
    let worst = 0;
    for (const flat of [false, true]) {
      Object.assign(cam, { lat: 20, lon: -40, dist: 6, shift: [0, 0.2] });
      cam.setFlat(flat);
      const [cx, cy] = centre(), m = [cx + 30, cy - 25], place = at(...m);
      const before = flat ? cam.map.zoom : cam.dist - 1;
      ev("pointerdown", 1, m[0] - 40, m[1]); ev("pointerdown", 2, m[0] + 40, m[1]);
      for (let k = 1; k <= 20; k++) { const d = 40 + 2 * k; ev("pointermove", 1, m[0] - d, m[1]); ev("pointermove", 2, m[0] + d, m[1]); }
      const ratio = flat ? cam.map.zoom / before : before / (cam.dist - 1);
      assert(Math.abs(ratio - 2) < 1e-6, `fingers twice as far apart zoomed x${ratio}`);
      worst = Math.max(worst, off(place, ...m));
      // One finger lifts, the other goes on: nothing jumps, and it now holds what is under it.
      const x = m[0] + 80, held = at(x, m[1]);
      ev("pointerup", 1, m[0] - 80, m[1]);
      worst = Math.max(worst, off(held, x, m[1]));
      glide(ev, 2, [x, m[1]], [x - 30, m[1] + 20]);
      worst = Math.max(worst, off(held, x - 30, m[1] + 20));
      ev("pointerup", 2, x - 30, m[1] + 20);
    }
    cam.setFlat(false);
    assert(worst < 0.5, `${worst} px off`);
    return `globe and ocean map, at most ${worst.toFixed(3)} px off`;
  }));

  test("touch: only a short, still, single finger is a tap", () => withCamera(({ cam, ev }) => {
    const taps = [];
    cam.onTap = (x, y) => taps.push([x, y]);
    ev("pointerdown", 1, 200, 400); ev("pointermove", 1, 203, 402); ev("pointerup", 1, 203, 402);
    assert(taps.length === 1, "a tap with a little wobble should count");
    ev("pointerdown", 1, 200, 400); glide(ev, 1, [200, 400], [240, 400]); glide(ev, 1, [240, 400], [200, 400]); ev("pointerup", 1, 200, 400);
    assert(taps.length === 1, "there and back again is a drag");
    ev("pointerdown", 1, 150, 400); ev("pointerdown", 2, 250, 400); ev("pointerup", 2, 250, 400); ev("pointerup", 1, 150, 400);
    assert(taps.length === 1, "two fingers are not a tap");
    ev("pointerdown", 1, 200, 400); ev("pointercancel", 1, 200, 400);
    assert(taps.length === 1, "a cancelled touch is not a tap");
  }));

  const uniformWind = (gl, u) => {
    const a = new Float32Array(181 * 360 * 4);
    for (let i = 0; i < a.length; i += 4) { a[i] = u; a[i + 2] = 1; }
    const t = floatTexture(gl, 360, 181, a);
    return { f0: t, f1: t, w: 0, grid: new Float32Array([-90, 1, 0, 1]), dims: [181, 360] };
  };
  const options = (gl) => ({ side: 24, trail: 8, radius: 1.004, dt: 3600, lifetime: 60, drop: 0.004, speedMax: 18, ramp: rgbaTexture(gl, rampTexels(RAMPS.wind)), floor: 0.3, seed: 1.7 });

  test("phones: particles gather in the visible part of the globe, and spread out again", () => withCamera(async ({ cam }) => {
    const gl = createContext(document.createElement("canvas")), field = uniformWind(gl, 2), layer = new ParticleLayer(gl, options(gl));
    Object.assign(cam, { lat: 40, lon: -50, dist: 10, shift: [0, 0] });
    assert(cam.visibleCap() === null, "the whole globe is in view");
    cam.dist = 1.5;
    const cap = cam.visibleCap(), inside = () => {
      const s = layer.readState(); let n = 0;
      for (let i = 0; i < s.length; i += 4) { const p = latLonToXyz(s[i], s[i + 1]); n += p[0] * cap[0] + p[1] * cap[1] + p[2] * cap[2] >= cap[3] - 1e-3; }
      return n / layer.n;
    };
    const share = (1 - cap[3]) / 2;
    assert(share > 0.01 && share < 0.3, `cap is ${share} of the sphere`);
    for (let k = 0; k < 80; k++) layer.step(field);
    const before = inside();
    assert(Math.abs(before - share) < 0.06, `without a cap ${before} should be near ${share}`);
    layer.near = cap;
    layer.step(field);
    for (let k = 0; k < 500 && !layer._near(); k++) await new Promise((r) => setTimeout(r, 20));
    for (let k = 0; k < 80; k++) layer.step(field);
    const after = inside();
    assert(after > 0.93, `only ${after} in view`);
    layer.near = null;
    for (let k = 0; k < 120; k++) layer.step(field);
    assert(Math.abs(inside() - share) < 0.06, "should be everywhere again");
    const packed = new ParticleLayer(gl, { ...options(gl), int16: true, near: cap }), later = packed._near;
    assert(later === undefined, "nothing is compiled before it is needed");
    assert(program(gl, QUAD_VS, define(int16Fields(ADVECT_FS), "NEAR")).u.uCap, "the integer-texture shader has no cap");
    assert(gl.getError() === 0, "GL error");
    return `${(100 * before).toFixed(0)}% in view before, ${(100 * after).toFixed(0)}% after`;
  }));

  test("phones: trails have the width asked for", () => withCamera(({ cam }) => {
    const canvas = document.createElement("canvas"); canvas.width = canvas.height = 512;
    const gl = createContext(canvas), field = uniformWind(gl, 15), layer = new ParticleLayer(gl, options(gl));
    Object.assign(cam, { lat: 0, lon: 0, dist: 2, shift: [0, 0] });
    for (let k = 0; k < 20; k++) layer.step(field);
    const light = (width) => {          // light summed over the picture: proportional to width
      layer.width = width;
      gl.viewport(0, 0, 512, 512); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      layer.draw(cam.matrices(1), 0.3);
      const px = new Uint8Array(512 * 512 * 4); gl.readPixels(0, 0, 512, 512, gl.RGBA, gl.UNSIGNED_BYTE, px);
      let s = 0; for (let i = 0; i < px.length; i += 4) s += px[i] + px[i + 1] + px[i + 2];
      return s;
    };
    const one = light(1), three = light(3), lines = light(0);
    assert(one > 1000 && lines > 1000, "nothing drawn");
    assert(three / one > 2.3 && three / one < 3.7, `3 px is ${three / one} times 1 px`);
    assert(one / lines > 0.6 && one / lines < 1.7, `1 px quads give ${one / lines} of the light of lines`);
    assert(gl.getError() === 0, "GL error");
    return `3 px : 1 px = ${(three / one).toFixed(2)}, 1 px : lines = ${(one / lines).toFixed(2)}`;
  }));

  test("phones: style.css and sheets.js switch on the same condition", async () => {
    const css = await (await fetch("../src/style.css")).text();
    assert(css.includes(`@media ${PHONE} {`), "the two conditions differ");
  });
}
