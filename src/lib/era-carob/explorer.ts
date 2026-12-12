import { clearCache, jsonData, REVISION, readCache, writeCache } from "./cache";

type Study = {
  id: string;
  source: string;
  dataset_id: string;
  rows: number;
  countries: string[];
  crops: string[];
  seasons: number;
};
type Metric = { days: number; counts: number[]; values: (number | null)[] };
type Season = {
  id: string;
  baseline: string;
  latitude: number;
  longitude: number;
  planting: string;
  harvest: string;
  crops: string[];
  countries: string[];
  observations: number;
  actual: Metric;
};
type Annual = [
  number,
  number | null,
  number,
  number,
  number,
  number | null,
  number | null,
  number | null,
  string | null,
];
type Baseline = { id: string; annual: Annual[] };
type Row = Record<string, string | number | null>;
const el = <T extends HTMLElement>(id: string) =>
  document.getElementById(id) as T;
const studySelect = el<HTMLSelectElement>("study");
const seasonSelect = el<HTMLSelectElement>("season");
const metricSelect = el<HTMLSelectElement>("metric");
const status = el("explorer-status");
let studies: Study[] = [];
let seasons: Season[] = [];
let baseline: Baseline | undefined;
let generation = 0;
let busy = false;
let queryGeneration = 0;
let observationRows: Row[] = [];
let engineModule: typeof import("./engine") | undefined;
const labels = ["Rainfall", "Minimum temperature", "Maximum temperature"];
const units = ["mm", "°C", "°C"];
const format = (n: number | null | undefined, digits = 2) =>
  n === null || n === undefined
    ? "Unavailable"
    : n.toLocaleString(undefined, { maximumFractionDigits: digits });
function option(value: string, label: string) {
  const node = document.createElement("option");
  node.value = value;
  node.textContent = label;
  return node;
}
function cell(value: unknown, tag = "td") {
  const node = document.createElement(tag);
  node.textContent =
    value === null || value === undefined ? "—" : String(value);
  return node;
}
function table(target: HTMLElement, headers: string[], rows: unknown[][]) {
  const t = document.createElement("table"),
    head = document.createElement("thead"),
    hr = document.createElement("tr");
  for (const label of headers) hr.append(cell(label, "th"));
  head.append(hr);
  t.append(head);
  const body = document.createElement("tbody");
  for (const row of rows) {
    const tr = document.createElement("tr");
    for (const value of row) tr.append(cell(value));
    body.append(tr);
  }
  t.append(body);
  target.replaceChildren(t);
}
function selectedStudy() {
  return studies.find((s) => s.id === studySelect.value);
}
function selectedSeason() {
  return seasons.find((s) => s.id === seasonSelect.value);
}
function fillStudies() {
  const search = el<HTMLInputElement>("study-search")
    .value.toLowerCase()
    .trim();
  const source = el<HTMLSelectElement>("source").value;
  const filtered = studies.filter(
    (s) =>
      (!source || s.source === source)
      && [s.source, s.dataset_id, ...s.countries, ...s.crops]
        .join(" ")
        .toLowerCase()
        .includes(search),
  );
  const previous = studySelect.value;
  studySelect.replaceChildren(
    ...filtered.map((s) =>
      option(
        s.id,
        `${s.source.toUpperCase()} · ${s.dataset_id} · ${s.countries.join(", ")} · ${s.rows.toLocaleString()} rows`,
      ),
    ),
  );
  if (filtered.some((s) => s.id === previous)) studySelect.value = previous;
  el("study-count").textContent =
    `${filtered.length.toLocaleString()} studies match. Baselines available for 207 linked studies.`;
  studySelect.disabled = !filtered.length;
  void loadStudy();
}
async function loadStudy() {
  const current = ++generation;
  baseline = undefined;
  seasons = [];
  observationRows = [];
  el("observation-results").replaceChildren();
  el<HTMLButtonElement>("observations-csv").disabled = true;
  el("baseline-results").hidden = true;
  seasonSelect.replaceChildren();
  seasonSelect.disabled = true;
  el("query-sql").textContent = "";
  const study = selectedStudy();
  el<HTMLButtonElement>("query").disabled = busy || !study;
  if (!study) {
    status.textContent = "No matching studies. Broaden the search.";
    return;
  }
  for (const [id, values] of [
    ["obs-crop", study.crops],
    ["obs-country", study.countries],
  ] as const) {
    el<HTMLSelectElement>(id).replaceChildren(
      option("", "All"),
      ...values.map((v) => option(v, v)),
    );
  }
  updateSQL();
  if (!study.seasons) {
    status.textContent =
      "Observations available. This study has no linked seasonal windows for precomputed baselines.";
    return;
  }
  status.textContent = "Loading study seasons…";
  try {
    const data = await jsonData<Season[]>(`studies/${study.id}.json`);
    if (current !== generation) return;
    if (!Array.isArray(data)) throw new Error("Invalid study data.");
    seasons = data;
    seasonSelect.replaceChildren(
      ...data.map((s) =>
        option(
          s.id,
          `${s.planting} → ${s.harvest} · ${s.crops.join(", ")} · ${s.latitude.toFixed(3)}, ${s.longitude.toFixed(3)}`,
        ),
      ),
    );
    const example = data.find(
      (s) =>
        s.latitude === 7.783
        && s.longitude === 8.601
        && s.planting === "2003-05-11",
    );
    if (example) seasonSelect.value = example.id;
    seasonSelect.disabled = false;
    await loadBaseline();
  } catch (error) {
    if (current === generation) status.textContent = String(error);
  }
}
async function loadBaseline() {
  const current = ++generation;
  baseline = undefined;
  el("baseline-results").hidden = true;
  const season = selectedSeason();
  if (!season) return;
  status.textContent = "Loading precomputed baseline…";
  const start = performance.now();
  try {
    const data = await jsonData<Baseline>(`baselines/${season.baseline}.json`);
    if (current !== generation) return;
    if (data.id !== season.baseline || data.annual.length !== 30)
      throw new Error("Unexpected baseline data.");
    baseline = data;
    renderBaseline();
    status.textContent = `Baseline ready in ${Math.round(performance.now() - start)} ms. No history download or query-engine startup needed.`;
  } catch (error) {
    if (current === generation) status.textContent = String(error);
  }
}
function svg(tag: string, attrs: Record<string, string> = {}) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
}
function chart(
  values: (number | null)[],
  mean: number | null,
  actual: number | null,
  unit: string,
) {
  const root = el("climate-chart");
  root.replaceChildren();
  const plot = svg("svg", {
    viewBox: "0 0 900 280",
    role: "img",
    "aria-label": `Annual reference seasons, 1991–2020, in ${unit}. Exact values follow in the table.`,
  });
  const all = [...values, mean, actual].filter((v): v is number => v !== null);
  if (!all.length) {
    root.textContent = "No complete reference seasons for this variable.";
    return;
  }
  const low = Math.min(0, ...all),
    high = Math.max(...all, 1);
  const y = (v: number) => 230 - ((v - low) / (high - low)) * 200;
  const x = (i: number) => 60 + i * 27;
  for (const value of [low, high]) {
    const text = svg("text", { x: "5", y: String(y(value) + 4) });
    text.textContent = format(value, 1);
    plot.append(text);
  }
  for (const [year, index] of [
    [1991, 0],
    [2000, 9],
    [2010, 19],
    [2020, 29],
  ]) {
    const text = svg("text", {
      x: String(x(index)),
      y: "260",
      "text-anchor": "middle",
    });
    text.textContent = String(year);
    plot.append(text);
  }
  for (const [value, kind] of [
    [mean, "reference"],
    [actual, "trial"],
  ] as const) {
    if (value !== null)
      plot.append(
        svg("line", {
          x1: "60",
          x2: "843",
          y1: String(y(value)),
          y2: String(y(value)),
          class: kind,
        }),
      );
  }
  let path = "";
  values.forEach((v, i) => {
    if (v === null) {
      path += " ";
      return;
    }
    path += `${i === 0 || values[i - 1] === null ? "M" : "L"}${x(i)},${y(v)} `;
    const point = svg("circle", { cx: String(x(i)), cy: String(y(v)), r: "4" });
    const title = svg("title");
    title.textContent = `${1991 + i}: ${format(v)} ${unit}`;
    point.append(title);
    plot.append(point);
  });
  plot.prepend(svg("path", { d: path, fill: "none", class: "annual" }));
  root.append(plot);
}
function renderBaseline() {
  const season = selectedSeason();
  if (!season || !baseline) return;
  const metric = Number(metricSelect.value),
    unit = units[metric];
  const values = baseline.annual.map((r) => r[5 + metric] as number | null);
  const complete = values.filter((v): v is number => v !== null);
  const mean = complete.length
    ? complete.reduce((a, b) => a + b, 0) / complete.length
    : null;
  const actual = season.actual.values[metric];
  const anomaly =
    mean !== null && actual !== null && complete.length === 30
      ? actual - mean
      : null;
  el("baseline-results").hidden = false;
  el("baseline-mean").textContent = `${format(mean)} ${unit}`;
  el("trial-value").textContent = `${format(actual)} ${unit}`;
  el("anomaly").textContent =
    anomaly === null
      ? "Not reported"
      : `${anomaly > 0 ? "+" : ""}${format(anomaly)} ${unit}`;
  el("coverage").textContent =
    `${complete.length}/30 complete reference seasons · trial ${season.actual.counts[metric]}/${season.actual.days} days. ${complete.length < 30 ? "Incomplete reference: average uses complete seasons only; anomaly withheld." : "All reference seasons complete."}`;
  el("window-details").textContent =
    `${labels[metric]} · ${season.planting} to ${season.harvest}, inclusive · ${season.latitude}°, ${season.longitude}° · ${season.observations.toLocaleString()} linked observations share this window.`;
  chart(values, mean, actual, unit);
  table(
    el("annual-results"),
    [
      "Reference start year",
      "Expected days",
      "Valid days",
      `${labels[metric]} (${unit})`,
      "Status",
    ],
    baseline.annual.map((r) => [
      r[0],
      r[1],
      r[2 + metric],
      r[5 + metric] === null ? null : format(r[5 + metric] as number),
      r[8] ?? (r[5 + metric] === null ? "Missing daily values" : "Complete"),
    ]),
  );
}
function querySpec() {
  const study = selectedStudy();
  if (!study) return;
  const crop = el<HTMLSelectElement>("obs-crop").value,
    country = el<HTMLSelectElement>("obs-country").value;
  const limit = Number(el<HTMLSelectElement>("row-limit").value);
  if (![50, 200, 1000].includes(limit)) throw new Error("Invalid row limit");
  const params = [study.source, study.dataset_id];
  const where = ["source = ?", "dataset_id = ?"];
  if (crop) {
    where.push("crop = ?");
    params.push(crop);
  }
  if (country) {
    where.push("country = ?");
    params.push(country);
  }
  const sql = `SELECT source_row, country, crop, yield_part, "yield", planting_date, harvest_date, season_precip_total, season_tmin_mean, season_tmax_mean\nFROM read_parquet('observations.parquet')\nWHERE ${where.join(" AND ")}\nORDER BY source_row\nLIMIT ${limit}`;
  return {
    sql,
    params,
    key: `observations-query-v1:${JSON.stringify({ sql, params })}`,
  };
}
function updateSQL() {
  observationRows = [];
  el("observation-results").replaceChildren();
  el<HTMLButtonElement>("observations-csv").disabled = true;
  el("query-status").textContent = "Ready to query selected study and filters.";
  const spec = querySpec();
  el("query-sql").textContent = spec
    ? `${spec.sql};\n\nParameters: ${JSON.stringify(spec.params)}`
    : "";
}
async function runQuery() {
  if (busy) return;
  const spec = querySpec();
  if (!spec) return;
  const current = ++queryGeneration;
  busy = true;
  for (const id of [
    "source",
    "study-search",
    "study",
    "obs-crop",
    "obs-country",
    "row-limit",
  ])
    el<HTMLInputElement>(id).disabled = true;
  const started = performance.now();
  el<HTMLButtonElement>("query").disabled = true;
  el<HTMLButtonElement>("clear-cache").disabled = true;
  el<HTMLButtonElement>("cancel-query").disabled = false;
  const queryStatus = el("query-status");
  queryStatus.textContent = "Checking saved results…";
  try {
    let rows = await readCache<Row[]>(spec.key);
    let cached = true;
    if (!rows) {
      cached = false;
      engineModule ??= await import("./engine");
      const conn = await engineModule.engine((message) => {
        if (current === queryGeneration) queryStatus.textContent = message;
      });
      if (current !== queryGeneration) return;
      const statement = await conn.prepare(spec.sql);
      try {
        const result = await statement.query(...spec.params);
        rows = JSON.parse(
          JSON.stringify(result.toArray(), (_, v) =>
            typeof v === "bigint" ? Number(v) : v,
          ),
        );
      } finally {
        await statement.close();
      }
      await writeCache(
        spec.key,
        rows,
        new TextEncoder().encode(JSON.stringify(rows)).byteLength,
      );
    }
    if (current !== queryGeneration) return;
    observationRows = rows ?? [];
    const headers = [
      "source_row",
      "country",
      "crop",
      "yield_part",
      "yield",
      "planting_date",
      "harvest_date",
      "season_precip_total",
      "season_tmin_mean",
      "season_tmax_mean",
    ];
    table(
      el("observation-results"),
      headers,
      observationRows.map((r) => headers.map((h) => r[h])),
    );
    queryStatus.textContent = `${rows?.length ?? 0} rows shown (up to selected limit) · ${cached ? "saved result" : "DuckDB query"} · ${Math.round(performance.now() - started)} ms. Yield is kg/ha; linked rainfall mm; temperatures °C.`;
    el<HTMLButtonElement>("observations-csv").disabled =
      !observationRows.length;
  } catch (error) {
    if (current === queryGeneration)
      queryStatus.textContent = `Query failed: ${error instanceof Error ? error.message : String(error)} Retry when connected, or clear saved data.`;
  } finally {
    busy = false;
    for (const id of [
      "source",
      "study-search",
      "study",
      "obs-crop",
      "obs-country",
      "row-limit",
    ])
      el<HTMLInputElement>(id).disabled = false;
    el<HTMLButtonElement>("query").disabled = !selectedStudy();
    el<HTMLButtonElement>("clear-cache").disabled = false;
    el<HTMLButtonElement>("cancel-query").disabled = true;
  }
}
function download(headers: string[], rows: unknown[][], name: string) {
  const encode = (value: unknown) => {
    let text = value === null || value === undefined ? "" : String(value);
    if (typeof value === "string" && /^[=+@-]/.test(text)) text = `'${text}`;
    return `"${text.replaceAll('"', '""')}"`;
  };
  const blob = new Blob(
    [[headers, ...rows].map((row) => row.map(encode).join(",")).join("\r\n")],
    { type: "text/csv;charset=utf-8" },
  );
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
el("study-search").addEventListener("input", fillStudies);
el("source").addEventListener("change", fillStudies);
studySelect.addEventListener("change", () => void loadStudy());
seasonSelect.addEventListener("change", () => void loadBaseline());
metricSelect.addEventListener("change", renderBaseline);
for (const id of ["obs-crop", "obs-country", "row-limit"])
  el(id).addEventListener("change", updateSQL);
el("query").addEventListener("click", () => void runQuery());
el("cancel-query").addEventListener("click", () => {
  queryGeneration++;
  void engineModule?.cancel();
  el("query-status").textContent =
    "Cancelled. Any ongoing initial download may finish in the background; results will not be shown.";
});
el("baseline-csv").addEventListener("click", () => {
  if (baseline)
    download(
      [
        "year",
        "expected_days",
        "rain_days",
        "tmin_days",
        "tmax_days",
        "rain_mm",
        "tmin_c",
        "tmax_c",
        "excluded_reason",
      ],
      baseline.annual,
      `era-carob-${baseline.id}-1991-2020.csv`,
    );
});
el("observations-csv").addEventListener("click", () => {
  if (observationRows.length) {
    const keys = Object.keys(observationRows[0]);
    download(
      keys,
      observationRows.map((r) => keys.map((k) => r[k])),
      "era-carob-observations.csv",
    );
  }
});
el("clear-cache").addEventListener("click", async () => {
  await clearCache();
  await engineModule?.dispose();
  el("query-status").textContent =
    "Saved files and results cleared. Currently displayed results remain visible.";
});
async function start() {
  try {
    const index = await jsonData<{ revision: string; studies: Study[] }>(
      "index.json",
    );
    if (index.revision !== REVISION)
      throw new Error("Unexpected data revision.");
    studies = index.studies;
    studySelect.replaceChildren(
      option(
        studies.find((s) => s.source === "era" && s.dataset_id === "AC0055")?.id
          ?? "",
        "",
      ),
    );
    fillStudies();
  } catch (error) {
    status.textContent = `Could not load study index: ${String(error)} Reload when connected.`;
  }
}
void start();
