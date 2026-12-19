// Guided journeys: a list of steps that move the same things a visitor can move. A journey is
// data (web/data/journeys/*.json), checked before use, so lessons and, later, case files of past
// events need no new code. A step may say something, go to a depth, turn the globe, set the
// clock, pour dye, cut the Earth and set the scale of the cut. It holds no styles, links or code.
import { ArtifactError } from "./artifact.js";
import { fetchLimited } from "./chunk.js";
import { STOPS, LAST, indexOf } from "./stops.js";
import { cutFrame } from "./cut.js";

const MAX = 64 * 1024, TIME = /^\d{4}-\d\d-\d\dT\d\d:00:00Z$/;
const fail = (m) => { throw new ArtifactError(`journey: ${m}`); };
const obj = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const num = (x, lo, hi) => typeof x === "number" && Number.isFinite(x) && x >= lo && x <= hi;
const place = (p, n = 2) => Array.isArray(p) && p.length === n && num(p[0], -90, 90) && num(p[1], -180, 180);
const text = (x, n) => typeof x === "string" && x.trim().length > 0 && x.length <= n;
const STEP = {
  title: (x) => text(x, 80), say: (x) => text(x, 600),
  stop: (x) => STOPS.some((s) => s.id === x), line: (x) => num(x, 0, LAST),
  look: (x) => place(x, 3) && num(x[2], 1.05, 12), t: (x) => typeof x === "string" && TIME.test(x),
  pour: (x) => obj(x) && Object.keys(x).sort().join() === "at,km" && place(x.at) && num(x.km, 25, 900),
  cut: (x) => Array.isArray(x) && x.length === 2 && x.every((p) => place(p)) && !!cutFrame(...x),
  scale: (x) => x === "true" || x === "tall",
};

export function validateJourney(d) {
  if (!obj(d) || Object.keys(d).sort().join() !== "format,format_version,id,kind,sources,steps,title") fail("unexpected keys");
  if (d.format !== "pelagos-journey" || d.format_version !== 1) fail("unsupported format");
  if (typeof d.id !== "string" || !/^[a-z0-9-]{1,40}$/.test(d.id) || !["guide", "case"].includes(d.kind) || !text(d.title, 80)) fail("invalid id, kind or title");
  if (!Array.isArray(d.sources) || d.sources.length < 1 || d.sources.length > 12 || !d.sources.every((s) => text(s, 300))) fail("invalid sources");
  if (!Array.isArray(d.steps) || d.steps.length < 2 || d.steps.length > 24) fail("expected 2..24 steps");
  d.steps.forEach((s, i) => {
    if (!obj(s) || !("title" in s) || !("say" in s)) fail(`step ${i + 1}: needs a title and something to say`);
    for (const [k, v] of Object.entries(s)) if (!Object.hasOwn(STEP, k) || !STEP[k](v)) fail(`step ${i + 1}: invalid ${k}`);
    if ("stop" in s && "line" in s) fail(`step ${i + 1}: stop or line, not both`);
    if ("scale" in s && !("cut" in s) && !(i > 0 && "cut" in d.steps[i - 1])) fail(`step ${i + 1}: scale without a cut`);
  });
  return d;
}

export async function loadJourney(id, base = "data/journeys") {
  if (!/^[a-z0-9-]{1,40}$/.test(id)) fail("invalid id");
  const raw = await fetchLimited(`${base}/${id}.json`, MAX);
  let d;
  try { d = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(raw)); } catch { fail("not valid JSON"); }
  return validateJourney(d);
}

// stage (main.js): {line(s), look(lat, lon, dist), time(iso), pour(lat, lon, km), cut(a, b), scale(name), clear(), say()}
export class Journey {
  constructor(doc, stage) { this.doc = doc; this.stage = stage; this.i = -1; }
  get step() { return this.doc.steps[this.i] || null; }
  get last() { return this.i === this.doc.steps.length - 1; }

  // A step stands on its own, so that going back works: what others left is put away first. Only
  // a step that just changes the scale keeps the cut of the one before, or opens it again.
  async go(i) {
    const was = this.i, g = this.stage;
    this.i = i;
    const s = this.step, here = () => this.step === s, keeps = "scale" in s && !("cut" in s);
    const base = keeps ? this.doc.steps[i - 1] : s;
    if (!keeps || was !== i - 1) g.clear();
    if (base.t) g.time(base.t);
    if (base.stop) g.line(indexOf(base.stop));
    if ("line" in base) g.line(base.line);
    g.say();
    if (base.look) g.look(...base.look);
    if (base.pour) await g.pour(...base.pour.at, base.pour.km);
    if (base.cut && here() && (!keeps || was !== i - 1)) await g.cut(...base.cut);
    if (here() && s.scale) g.scale(s.scale);
  }
}
