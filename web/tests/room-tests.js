// The sea-level room: what the flood files say of a place, how deep one stands, and where the hand comes to rest.
import { placeOf, flooded, body, catchLevel, readPlaces, FOOT, TOP, STEP, TALL } from "../sea-level/room.js";

export function registerRoomTests(test, { assert, close }) {
  test("room: a place is read from its three numbers", () => {
    const px = new Uint8ClampedArray([0, 0, 0, 255, 5, 3, 5, 255, 255, 12, 16, 255, 255, 255, 0, 255]), p = placeOf(px, 1), q = placeOf(px, 2); assert(placeOf(px, 0).from === 0, "the sea");
    close(p.from, 2.5, 1e-12, "height of the sea when the water comes"); assert(p.low === 1.5 && p.unsure.join() === "true,false,true,false" && !p.walled, "low ground, and NOAA's doubt at 1 and 6 ft"); assert(q.from === Infinity && q.low === 6 && q.walled, "behind a wall"); assert(placeOf(px, 3).low === null, "dry");
  });
  test("room: in all five towns the sea only grows, and covers what places.json says", async () => {
    const d = readPlaces(await (await fetch("../sea-level/places.json")).json()); assert(d.places.length === 5, `${d.places.length} towns`);
    for (const q of d.places) {
      const img = new Image(); img.src = `../sea-level/places/${q.flood.file}`; await img.decode(); const g = new OffscreenCanvas(1024, 1024).getContext("2d", { willReadFrequently: true }); g.drawImage(img, 0, 0); const px = g.getImageData(0, 0, 1024, 1024).data, s = flooded(px);
      assert(s.length === TOP / STEP + 1 && s[0] === 0 && s.every((v, i) => !i || v >= s[i - 1]), `${q.id} shrank`); s.forEach((v, i) => close(v, q.covered[i], 1e-4, `${q.id} at ${i * STEP} ft`));
      if (q.id === "new-orleans") { let dry = 0, all = 0; for (let i = 0; i < 1024 * 1024; i += 7) { const p = placeOf(px, i); if (p.walled && p.from) { all++; if (p.from === Infinity) dry++; } } assert(all > 5e4 && dry / all > 0.99, `behind the walls ${dry} of ${all} stay dry`); }
    }
  });
  test("room: the body is an honest measure, and the hand comes to rest on NOAA's maps", () => {
    const said = []; for (let d = 0; d <= 2; d += 0.01) { const w = body(d); if (said.at(-1) !== w) said.push(w); } assert(said.length === 10 && new Set(said).size === 10, said.join()); assert(body(TALL - 0.01) !== "Over your head." && body(TALL) === "Over your head.", "the head is at the height of the figure");
    assert(catchLevel(3.2) === 3 && catchLevel(3.3) === 3.5 && catchLevel(-1) === 0 && catchLevel(12) === TOP, "between, below, above"); close(TOP * FOOT, 3.048, 1e-9, "ten feet");
  });
  test("room: a broken list of towns is refused", async () => {
    const good = await (await fetch("../sea-level/places.json")).json();
    for (const spoil of [(d) => (d.steps_ft = 1), (d) => (d.places[0].id = "../x"), (d) => (d.places[1].flood.file = "a/b.png"), (d) => d.places[2].covered.pop(), (d) => (d.places = [])]) { const d = structuredClone(good); spoil(d); let no = false; try { readPlaces(d); } catch { no = true; } assert(no, `${spoil}`); }
  });
}
