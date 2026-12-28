// The sea-level room: what the flood file says of a place, how deep one stands, and where the hand comes to rest.
import { placeOf, flooded, body, catchLevel, isNoaa, FOOT, TOP, STEPS, TALL, NOAA } from "../sea-level/room.js";

export function registerRoomTests(test, { assert, close }) {
  test("room: a place is read from its three numbers", () => {
    const px = new Uint8ClampedArray([0, 0, 0, 255, 100, 1, 5, 255, 255, 6, 0, 255]); assert(placeOf(px, 0).from === 0, "the sea");
    const p = placeOf(px, 1); close(p.from, 2.5, 1e-12, "height of the sea when the water comes"); assert(p.low === 1 && p.unsure.join() === "true,false,true", "low ground, and NOAA's doubt at 1 and 6 ft"); assert(placeOf(px, 2).from === Infinity && placeOf(px, 2).low === 6, "dry");
  });
  test("room: the flood only grows, and at NOAA's three heights covers what rise.json says", async () => {
    const facts = await (await fetch("../sea-level/rise.json")).json(), img = new Image(); img.src = "../sea-level/rise.png"; await img.decode(); const g = new OffscreenCanvas(1024, 1024).getContext("2d", { willReadFrequently: true }); g.drawImage(img, 0, 0); const s = flooded(g.getImageData(0, 0, 1024, 1024).data);
    assert(s[0] === 0 && s.every((v, i) => !i || v >= s[i - 1]), "it shrank"); for (const ft of NOAA) close(s[ft * STEPS], facts.share_of_land_flooded[ft], 1e-4, `${ft} ft`); assert(facts.steps_per_foot === STEPS, "another scale");
  });
  test("room: the body is an honest measure, and the hand comes to rest on NOAA's maps", () => {
    const said = []; for (let d = 0; d <= 2; d += 0.01) { const w = body(d); if (said.at(-1) !== w) said.push(w); } assert(said.length === 10 && new Set(said).size === 10, said.join()); assert(body(TALL - 0.01) !== "Over your head." && body(TALL) === "Over your head.", "the head is at the height of the figure");
    for (const ft of NOAA) { assert(catchLevel(ft + 0.05) === ft && isNoaa(ft), `${ft}`); } assert(catchLevel(2) === 2 && !isNoaa(2) && catchLevel(-1) === 0 && catchLevel(9) === TOP, "between, below, above"); close(TOP * FOOT, 1.8288, 1e-9, "six feet");
  });
}
