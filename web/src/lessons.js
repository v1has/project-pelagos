// Experiments a visitor takes part in. Each has a few scenes one can walk through in any order and go
// back to: where on Earth this is, a guess, trying it, comparing, and the rest of the world. Nothing
// is locked: a guess may be skipped, changed or undone, the globe can be turned and zoomed at any
// time, and what was set stays when one comes back to a scene.
import { setChildren } from "./ui.js";
import { LESSONS } from "./lesson-list.js";
import { Stage } from "./stage.js";
import { Balance } from "./lesson-balance.js";
import { Rafts } from "./lesson-rafts.js";
import { Adrift } from "./lesson-adrift.js";
import { Event } from "./event.js";

const MAKE = { adrift: Adrift, balance: Balance, rafts: Rafts };
// Begin an experiment. root: an element the page lays out. Returns {id, leave()}. What was on the globe
// before is put back (from: what an experiment is to begin with, if one comes from somewhere), unless the caller of leave says that something else follows (leave(false)).
export function startLesson(core, id, root, page = null, onEnd = () => {}, from = null) {
  core.lesson?.leave(false);
  const about = LESSONS.find((l) => l.id === id); if (!about) return null;
  const restore = core.remember(), here = page?.here || null;
  if (core.lab?.active) core.lab.close(); if (core.cam.map) core.setMap(false);
  core.closeCut(); core.washDye(); core.endSound(); core.setPicked(null);
  const what = about.event ? Event : MAKE[id], handle = { id, about, to: (other) => { const next = LESSONS.find((l) => l.id === other); if (next?.scene && page?.into) { page.into(next.scene); return null; } handle.leave(); return startLesson(core, other, root, page, onEnd); }, leave: (back = true) => {
    if (core.lesson !== handle) return;
    core.lesson = null; run.over = true; run.end(); core.setGuest(null); root.hidden = true; setChildren(root); core.S.trail = 1;
    if (back !== false) { restore(); if (page) page.here = here; } core.emit("lesson", null); page?.say(); onEnd();
  } };
  const stage = new Stage(root, about.title, about.steps || what.STEPS, { go: (s) => run.go(s), leave: () => handle.leave() }), run = new what(core, stage, handle, from);
  core.lesson = handle; handle.run = run; handle.stage = stage; root.hidden = false; core.setGuest(run); core.emit("lesson", handle);
  Promise.resolve(run.begin()).catch((e) => { console.warn(e); stage.show({ ask: "This experiment could not be loaded.", say: e.message, tool: [], acts: [["back to the globe", () => handle.leave(), true]] }); });
  return handle;
}
