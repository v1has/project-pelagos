// The experiments a page can offer (lessons.js does the work, fetched when one is begun).
// front: offered beneath the Earth; the others are met at their place, in the story, on the journey (travel.js), or by their address (?lesson=).
// scene: the story tells the same thing (world.js), and whoever is sent on from another experiment goes there; this one is kept for its address.
// at: the place on the globe an experiment belongs to. event: a past event, a folder in data/events/ (docs/events.md); steps: its scenes.
export const LESSONS = [
  { id: "adrift", front: true, title: "Adrift", ask: "Where would the oil go?", hint: "Let oil go on any sea, and see which coasts it reaches in three days.", at: [-34, 26.5] },
  { id: "dwh-2010", event: "dwh-2010", scene: "oil", steps: [["summer", "the summer"], ["days", "three days"], ["if", "what if"]], title: "The oil of 2010", ask: "What happened in 2010?", hint: "Deepwater Horizon: what satellites and people saw, what was forecast, and what models make of it.", at: [28.9, -88.3] },
  { id: "balance", title: "Why the sea keeps its hills", ask: "Does water run downhill?", hint: "Draw the current of the Gulf Stream, then stop the Earth.", at: [37.84, -68.88] },
  { id: "rafts", title: "Torn apart", ask: "Which raft will be torn apart?", hint: "Put three rafts on the sea, bet on one, and let three days go by.", at: [36.5, -60] },
];
