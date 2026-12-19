// What can be chosen on the globe, in five kinds. Each is one choice out of a few, so that an arc
// (arcs.js) and a dial under the thumb (dial.js) can both offer it in their own way.
import { SURFACES, SHAPES, VIEWS, viewLike } from "./scene.js";
import { PLACES, placeOf } from "./places.js";

const SHAPE_NAME = { ball: "smooth globe", hills: "hills of the sea", floor: "the seafloor", level: "the shape of level" };
const MOVES = { none: [false, false, "nothing"], wind: [true, false, "wind"], current: [false, true, "currents"], both: [true, true, "wind and currents"] };
const move = (s) => { const c = s.current && s.sea > -20; return Object.keys(MOVES).find((k) => MOVES[k][0] === s.wind && MOVES[k][1] === c); };

// page: {here() -> place or null, view(id), visit(place)}. Items: {id, label, ramp, shape, moves, place};
// the last four say how the item is drawn on the arc.
export function categories(core, page) {
  const s = () => core.S.scene;
  const drawn = (v) => (v.surface && v.surface !== "none" ? { ramp: core.ramp(v.surface), shape: v.shape || "ball" } : { moves: v.wind ? "wind" : "current" });
  return [
    { id: "views", label: "Views", items: VIEWS.map((v) => ({ id: v.id, label: v.name, ...drawn(v.scene) })), current: () => (page.here() ? null : (viewLike(s())?.id ?? null)), none: () => (page.here() ? "at a place" : "your own mix"), choose: (id) => page.view(id) },
    { id: "colour", label: "Colour", items: Object.keys(SURFACES).map((id) => ({ id, label: id === "none" ? "no colour" : SURFACES[id].label, ramp: core.ramp(id), shape: "ball" })), current: () => s().surface, choose: (id) => core.setScene({ surface: id }) },
    { id: "shape", label: "Shape", items: Object.keys(SHAPES).map((id) => ({ id, label: SHAPE_NAME[id], shape: id })), current: () => s().shape, choose: (id) => core.setScene({ shape: id }) },
    { id: "moves", label: "Moving", items: Object.keys(MOVES).map((id) => ({ id, label: MOVES[id][2], shape: "ball", moves: id === "none" ? null : id })), current: () => move(s()),
      choose: (id) => core.setScene({ wind: MOVES[id][0], current: MOVES[id][1], ...(MOVES[id][1] && s().sea < -20 ? { sea: 0 } : {}) }) },
    { id: "places", label: "Places", items: PLACES.filter((p) => !p.small).map((p) => ({ id: p.id, label: p.name, place: p })), current: () => page.here()?.id ?? null, none: () => "go somewhere", choose: (id) => page.visit(placeOf(id)) },
  ];
}
