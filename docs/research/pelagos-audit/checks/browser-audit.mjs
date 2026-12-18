import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

const { values: options } = parseArgs({ options: {
  app: { type: "string", default: "http://127.0.0.1:18765/" },
  cdp: { type: "string", default: "http://127.0.0.1:19222/" },
  out: { type: "string" },
  prototype: { type: "string" },
  historical: { type: "boolean" },
} });
const endpoint = new URL(options.cdp).origin;
const app = new URL(options.app);
const output = options.out ? resolve(options.out) : await mkdtemp(join(tmpdir(), "pelagos-audit-"));
await mkdir(output, { recursive: true });
console.log("Captures:", output);

const target = await fetch(endpoint + "/json/new?about:blank", { method: "PUT" }).then(r => r.json());
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  ws.addEventListener("open", resolve, { once: true });
  ws.addEventListener("error", reject, { once: true });
});
let id = 0;
const pending = new Map();
const runtimeErrors = [];
ws.addEventListener("message", ({ data }) => {
  const message = JSON.parse(data);
  if (message.method === "Runtime.exceptionThrown") runtimeErrors.push(message.params.exceptionDetails.text);
  const task = pending.get(message.id);
  if (!task) return;
  pending.delete(message.id);
  if (message.error) task.reject(new Error(message.error.message));
  else task.resolve(message.result);
});
function call(method, params = {}) {
  return new Promise((resolve, reject) => {
    pending.set(++id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
}
async function value(expression) {
  const reply = await call("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  if (reply.exceptionDetails) throw new Error(reply.exceptionDetails.exception?.description || reply.exceptionDetails.text);
  return reply.result.value;
}
async function until(expression, ms = 45000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try {
      const result = await value(expression);
      if (result) return result;
    } catch (error) {
      if (!error.message.includes("context") && !error.message.includes("navigation")) throw error;
    }
    await new Promise(resolve => setTimeout(resolve, 180));
  }
  throw new Error("Timed out waiting for " + expression);
}
async function go(url) {
  await call("Page.navigate", { url });
  await until("location.href === " + JSON.stringify(url) + " && document.readyState === 'complete'");
}
async function view(width, height, mobile = false) {
  await call("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile });
}
async function capture(name) {
  const { data } = await call("Page.captureScreenshot", { format: "png", fromSurface: true });
  await writeFile(join(output, name), Buffer.from(data, "base64"));
}

try {
  await call("Runtime.enable");
  await call("Page.enable");
  if (options.prototype) {
    const url = pathToFileURL(resolve(options.prototype)).href;
    await view(1280, 820);
    await go(url);
    const initial = await until("document.querySelector('#distance')?.textContent?.includes('km') && document.querySelector('#distance').textContent");
    const changed = await value(`(() => {
      const range = document.querySelector("#elapsed");
      range.value = 0;
      range.dispatchEvent(new Event("input"));
      const zero = document.querySelector("#distance").textContent;
      range.value = 54;
      range.dispatchEvent(new Event("input"));
      const previous = document.querySelector("#distance").textContent;
      const radio = document.querySelectorAll("input[name=seed]")[1];
      radio.click();
      const selected = document.querySelector("#distance").textContent;
      document.querySelector("input[name=seed]").click();
      range.value = 72;
      range.dispatchEvent(new Event("input"));
      return { zero, previous, selected };
    })()`);
    assert.match(changed.zero, /^0\.0 km/);
    assert.notEqual(changed.previous, changed.selected, "Changing the release should change the distance");
    assert.deepEqual(runtimeErrors, [], "Prototype raised a JavaScript exception");
    await capture("two-drifts.png");
    await view(390, 844, true);
    await capture("two-drifts-mobile.png");
    console.log(JSON.stringify({ initial, changed, runtimeErrors }, null, 2));
  } else {
    await view(1152, 720);
    await go(new URL("tests/", app).href);
    const suite = await until("window.__testResult");
    console.log("Browser suite", suite);
    assert.equal(suite.fail, 0, "The repository browser suite failed");
    const start = options.historical
      ? "?wind=graphcast-small-era5-2022-01-01&ocean=hycom-gofs31-surface-2022-01-01-41steps"
      : "?wind=none&ocean=none";
    await go(new URL(start, app).href);
    await until("window.__pelagos && true");
    const audit = await readFile(new URL("adversarial-browser.js", import.meta.url), "utf8");
    const cases = await value(audit);
    for (const { file, data } of cases.images) {
      await writeFile(join(output, file), Buffer.from(data.split(",")[1], "base64"));
    }
    delete cases.images;
    console.log("Audit cases", JSON.stringify(cases, null, 2));
    for (const row of cases.orientation) {
      assert.ok(Math.abs(row.corrected - row.expected) <= 1, `Winding readback failed at ${row.lat}, ${row.lon}`);
    }
    assert.equal(cases.oldCenter.readback, cases.oldCenter.expected, "The original winding must reproduce the antipode");
    assert.equal(cases.newCenter.readback, cases.newCenter.expected, "The corrected winding must show the near point");
    assert.equal(cases.glError, 0, "Unexpected WebGL error in the audit probes");
  }
  if (options.historical && !options.prototype) {
    await value(`(() => {
      const { S } = window.__pelagos;
      S.t = Date.parse("2022-01-01T09:00:00Z") / 3600000;
      S.playing = false;
    })()`);
    await until("document.querySelector('#t-label').textContent.includes('09:00 UTC')");
    console.log("Actual HYCOM interpolated provenance", await value(`(() => {
      const { S, src } = window.__pelagos;
      const { i0, i1, w } = src.ocean.bind(S.t);
      return { caption: document.querySelector("#t-label").textContent.trim(), weight: w,
        steps: [i0,i1].map(i => ({ valid: src.ocean.m.valid_times[i], tau: src.ocean.entry.tau_hours[i] })) };
    })()`));
    await value(`(() => {
      const { S, src, cam } = window.__pelagos;
      cam.lat = -34; cam.lon = 32; cam.dist = 4.2; cam.autoRotate = false;
      S.t = src.ocean.times[16]; S.playing = false;
      const wind = document.querySelector("#l-wind");
      wind.checked = false; wind.dispatchEvent(new Event("change"));
      const overlay = document.querySelector("#overlay");
      overlay.value = "cspeed"; overlay.dispatchEvent(new Event("change"));
      document.body.classList.add("export");
    })()`);
    await new Promise(resolve => setTimeout(resolve, 2800));
    await capture("agulhas-local-corrected.png");
    console.log("Pinned real-data render", await value(`(() => {
      const { S, gl, src } = window.__pelagos;
      return { validTime: new Date(S.t * 3600000).toISOString(),
        oceanInt16Bytes: src.ocean.f.data.byteLength, glError: gl.getError(), runtimeErrors: ${JSON.stringify(runtimeErrors)} };
    })()`));
    await view(390, 844, true);
    await go(new URL("?wind=none&ocean=hycom-gofs31-surface-2022-01-01-41steps", app).href);
    await until("window.__pelagos && true");
    await value("window.__pelagos.S.playing = false");
    await new Promise(resolve => setTimeout(resolve, 350));
    console.log("Mobile layout", await value(`(() => {
      const p = document.querySelector("#t-label");
      const gl = window.__pelagos.gl;
      return { viewport: [innerWidth, innerHeight], legendDisplay: getComputedStyle(document.querySelector("#legend")).display,
        initialFit: window.__pelagos.cam.dist, timelineContains: p.textContent.trim(), glError: gl.getError() };
    })()`));
    await capture("viewer-mobile.png");
  }
} finally {
  ws.close();
  await fetch(endpoint + "/json/close/" + target.id).catch(() => {});
}
