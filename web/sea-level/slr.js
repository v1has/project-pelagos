const METRES = { 1: "0.30", 3: "0.91", 6: "1.83" };

const LEGENDS = {
  slr: {
    title: "Inundation symbology (static MHHW)",
    items: [
      { cls: "depth", text: "Hydrologically connected to ocean/bay (light → dark blue = shallower → deeper)" },
      { cls: "low", text: "Disconnected low-lying areas (below water level, no mapped surface connection)" },
    ],
  },
  conf: {
    title: "Mapping confidence (elevation uncertainty)",
    items: [
      { cls: "hi-wet", text: "High confidence area wet (NOAA ≥80% confidence below scenario surface)" },
      { cls: "lo-conf", text: "Low confidence wet or dry (within DEM vertical error band)" },
      { cls: "dry", text: "High confidence area dry (transparent over basemap)" },
    ],
  },
};

const state = { level: 3, mode: "slr" };

const overlay = document.getElementById("overlay");
const badge = document.getElementById("map-badge");
const legendTitle = document.getElementById("legend-title");
const legendList = document.getElementById("legend-list");
const attribution = document.getElementById("attribution");
const trendText = document.getElementById("trend-text");
const htfBody = document.querySelector("#htf-table tbody");
const limitsList = document.getElementById("limits-list");

function render() {
  const file = `${state.mode}_${state.level}ft.png`;
  overlay.src = file;
  const label = state.mode === "slr" ? "Inundation" : "Mapping Confidence";
  overlay.alt = `NOAA precomputed ${label.toLowerCase()} overlay at ${state.level} feet above local Mean Higher High Water`;
  badge.textContent = `+${state.level} ft (${METRES[state.level]} m) above MHHW · ${label}`;

  document.querySelectorAll("[data-level]").forEach((btn) => {
    btn.setAttribute("aria-pressed", String(Number(btn.dataset.level) === state.level));
  });
  document.querySelectorAll("[data-mode]").forEach((btn) => {
    btn.setAttribute("aria-pressed", String(btn.dataset.mode === state.mode));
  });

  const leg = LEGENDS[state.mode];
  legendTitle.textContent = leg.title;
  legendList.replaceChildren(...leg.items.map((item) => {
    const li = document.createElement("li");
    const swatch = document.createElement("span");
    swatch.className = `swatch ${item.cls}`;
    const text = document.createElement("span");
    text.textContent = item.text;
    li.append(swatch, text);
    return li;
  }));
}

document.querySelectorAll("[data-level]").forEach((btn) => {
  btn.addEventListener("click", () => {
    state.level = Number(btn.dataset.level);
    render();
  });
});

document.querySelectorAll("[data-mode]").forEach((btn) => {
  btn.addEventListener("click", () => {
    state.mode = btn.dataset.mode;
    render();
  });
});

async function loadMeta() {
  const res = await fetch("sources.json");
  if (!res.ok) throw new Error(`sources.json HTTP ${res.status}`);
  const meta = await res.json();
  attribution.textContent = `${meta.source} (${meta.noaa_terms}) · ${meta.basemap_attribution} · ${meta.projection}`;

  const sp = meta.sewells_point;
  trendText.textContent =
    `Observed trend (${sp.start_date} – ${sp.end_date}): ` +
    `${sp.historical_trend_mm_yr} ± ${sp.historical_trend_err_mm_yr} mm/yr ` +
    `(${sp.historical_trend_in_decade} ± ${sp.historical_trend_err_in_decade} in/decade), ` +
    `including regional land subsidence.`;

  htfBody.replaceChildren(...sp.minor_htf_days_per_year_by_decade.map((row) => {
    const tr = document.createElement("tr");
    for (const val of [row.decade, row.low, row.intermediate, row.int_high, row.high]) {
      const cell = document.createElement(val === row.decade ? "th" : "td");
      cell.textContent = val == null ? "—" : String(val);
      tr.append(cell);
    }
    return tr;
  }));

  limitsList.replaceChildren(...meta.omitted_factors.map((factor) => {
    const li = document.createElement("li");
    li.textContent = `Not modeled: ${factor}.`;
    return li;
  }));
}

render();
loadMeta().catch((err) => {
  attribution.textContent = `Could not load metadata: ${err.message}`;
});
