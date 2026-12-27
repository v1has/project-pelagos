// The stage is the part of the page where an experiment speaks. It always says three things: what the
// picture is (a thought experiment, a model's sea, something measured), what can be done now, and what
// has just happened.
import { el, setChildren } from "./ui.js";

const button = (text, fn, props = null) => { const b = el("button", props, text); b.addEventListener("click", fn); return b; };
// What one is looking at. The words are the same in every experiment.
export const KINDS = {
  thought: ["thought experiment", "One float and a few rules, on the model's sea surface. No forecast and no observation."],
  model: ["model", "HYCOM, an ocean model corrected with observations, January 2022."],
  measured: ["measured", "Positions of real drifting buoys (NOAA), January 2022."],
  seen: ["seen", "Satellite images and surveys, with their hour and date."],
  computed: ["computed", "Worked out afterwards by a model. Not what happened."],
  forecast: ["forecast", "Made at the time, before it was known what would come."],
  whatif: ["what if", "This did not happen. Our model, with something changed by you."],
};

export class Stage {
  // steps: [[id, name], ...]. go(id): the visitor wants that scene. leave(): away with it.
  constructor(root, title, steps, { go, leave }) {
    this.root = root; this.steps = steps;
    this.kind = el("p", { class: "l-kind" }); this.ask = el("h2"); this.say = el("div", { class: "l-say" }); this.tool = el("div", { class: "l-tool" }); this.facts = el("dl", { class: "l-facts" }); this.acts = el("div", { class: "l-acts" });
    this.now = el("p", { class: "l-now", role: "status" });
    this.dots = steps.map(([id, name]) => button(name, () => go(id)));
    this.back = button("back", () => go(this.near(-1)), { class: "l-back" }); this.on = button("skip this", () => go(this.near(1)), { class: "l-skip" });
    setChildren(root, el("div", { class: "l-head" }, el("span", null, title), button("leave", leave, { class: "l-leave" })), el("nav", { class: "l-steps", "aria-label": "scenes of this experiment" }, this.dots), this.ask, this.kind, this.say, this.tool, this.now, this.facts, el("div", { class: "l-foot" }, this.back, this.acts, this.on));
  }
  near(d) { const i = this.steps.findIndex(([id]) => id === this.step); return this.steps[Math.min(this.steps.length - 1, Math.max(0, i + d))][0]; }
  // kind: a name of KINDS, or [name, what it is made of here]. say: paragraphs. tool: nodes. acts: [[label, fn, main?], ...]. Only what is given changes.
  show({ step, kind, ask, say, tool, facts, acts, now }) {
    if (step !== undefined && step !== this.step) {
      this.step = step; const i = this.steps.findIndex(([id]) => id === step);
      this.dots.forEach((b, k) => { if (k === i) b.setAttribute("aria-current", "step"); else b.removeAttribute("aria-current"); });
      this.back.hidden = i === 0; this.on.hidden = i === this.steps.length - 1; this.root.scrollTop = 0; if (now === undefined) now = "";
    }
    if (kind !== undefined) { const [k, about = KINDS[k][1]] = [kind].flat(); setChildren(this.kind, el("b", { "data-kind": k, title: typeof about === "string" ? about : null }, KINDS[k][0]), el("span", null, ` ${about}`)); }
    if (ask !== undefined && this.ask.textContent !== ask) this.ask.textContent = ask;
    if (say !== undefined) { const t = [say].flat().filter(Boolean), key = t.join("|"); if (key !== this.said) { this.said = key; setChildren(this.say, t.map((x) => el("p", null, x))); } }
    if (tool !== undefined) setChildren(this.tool, tool);
    if (facts !== undefined) this.fact(facts);
    if (now !== undefined && this.now.textContent !== now) this.now.textContent = now;
    if (acts !== undefined) { const last = this.steps.at(-1)[0] === this.step; this.on.hidden = last || acts.some((a) => a && a[2]); setChildren(this.acts, acts.filter(Boolean).map(([t, f, main]) => button(t, f, main ? { class: "main" } : null))); }      // a way on is there already
  }
  fact(list) {                  // often: keep nodes, change text. [[colour or null, name, value], ...]
    const box = this.facts;
    while (box.children.length > list.length) box.lastChild.remove();
    list.forEach(([c, name, value], i) => {
      const row = box.children[i] || box.appendChild(el("div", null, el("dt"), el("dd"))), [dt, dd] = row.children, key = `${c}|${name}`;
      if (row.dataset.key !== key) { row.dataset.key = key; setChildren(dt, c && el("i", { class: "l-dot", style: { "--c": c } }), name); }
      if (dd.textContent !== value) dd.textContent = value;
    });
  }
}
// A slider with its name and its value in words. set(x) is called with the position, say(x) names it.
// real: the value the thing has in truth. It gets a longer line, and the colour runs from there to the
// needle: what is coloured is what the visitor has changed.
export function slider(name, { min, max, step, value, say, set, real }) {
  const out = el("output", null, say(value)), i = el("input", { type: "range", min, max, step, "aria-label": name }); i.value = String(value); i.setAttribute("aria-valuetext", say(value));
  const at = (x) => `${((100 * (x - min)) / (max - min)).toFixed(1)}%`, fill = () => { if (real === undefined) return; i.style.setProperty("--a", at(Math.min(real, +i.value))); i.style.setProperty("--b", at(Math.max(real, +i.value))); };
  if (real !== undefined) { i.className = "real"; i.style.setProperty("--true", at(real)); fill(); }
  i.addEventListener("input", () => { set(+i.value); fill(); out.textContent = say(+i.value); i.setAttribute("aria-valuetext", out.textContent); });
  const box = el("label", { class: "l-slide" }, el("span", null, name, " ", out), i); box.put = (x) => { i.value = String(x); fill(); out.textContent = say(+i.value); }; return box;
}
