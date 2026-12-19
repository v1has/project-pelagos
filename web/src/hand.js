// The hand of the page: how it writes, and how it answers the hand of the visitor. Three rules, all from
// the practice of nautical charts (docs/design/language.md):
//   what is water is written sloping, what is solid upright, what is air thin;
//   what can be pressed or moved is a piece of graduated scale;
//   magenta is the ink of whoever works on the chart: it marks only what the visitor chose, moved or put.
// The lettering is a variable font of our own (scripts/build_lettering.py). Its slope and its line can
// follow a measured speed, and neither changes how much room a word takes.
export const FACE = "Pelagos, system-ui, sans-serif", YOURS = "#f2559b", SAID = "#f3f6f7", DIM = "#93a0a8";
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const letters = (size, { slope = 0, weight = 400 } = {}) => `oblique ${slope}deg ${weight} ${size}px ${FACE}`;      // for a canvas
export const lettering = document.fonts.load(letters(14)).catch(() => {});

const WATER = new Set(["cspeed", "rossby", "stretch", "height", "push", "pushback"]), AIR = new Set(["wspeed", "werror"]);
// What a scene shows: water, air or earth.
export function matter(s) {
  if (s.sea < -20) return "earth";
  if (WATER.has(s.surface) || s.current || s.shape === "hills") return "water";
  return AIR.has(s.surface) || s.wind ? "air" : "earth";
}
// How a name is written: the faster the water there, the further it leans and the heavier it is; air only
// grows heavier. speed in m/s, NaN if there is none.
export function style(kind, speed = NaN) {
  if (kind === "earth") return { slope: 0, weight: 420 };
  const x = clamp((Number.isFinite(speed) ? speed : 0.3) / (kind === "air" ? 20 : 1.4), 0, 1);
  return { slope: kind === "air" ? 0 : Math.round(5 + 16 * x), weight: Math.round((kind === "air" ? 200 : 320) / 20 + 13 * x) * 20 };
}
export const TITLE = { water: { slope: 13, weight: 270 }, air: { slope: 0, weight: 170 }, earth: { slope: 0, weight: 400 } };
// New words are cut in, line by line: they begin as a hair and, if they speak of water, tip over into their slope.
export function write(node, { slope, weight }, still) {
  node.style.setProperty("--slope", `${slope}deg`); node.style.setProperty("--weight", `${weight}`);
  if (!still) node.animate([{ fontWeight: 100, fontStyle: "oblique 0deg", opacity: 0.25 }, { fontWeight: weight, fontStyle: `oblique ${slope}deg`, opacity: 1 }], { duration: 620, easing: "cubic-bezier(0.2, 0.7, 0.2, 1)" });
}
// The bar under a word fills from the very point where the hand came to it.
export function answer(root) {
  const at = (e) => { const b = e.target.closest?.("button"); if (!b || (e.type === "pointerover" && b.contains(e.relatedTarget))) return; const r = b.getBoundingClientRect(); if (r.width) b.style.setProperty("--px", `${clamp((100 * (e.clientX - r.left)) / r.width, 0, 100).toFixed(0)}%`); };
  root.addEventListener("pointerover", at, { passive: true }); root.addEventListener("pointerdown", at, { passive: true });
}
