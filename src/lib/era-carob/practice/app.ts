/**
 * Practice × climate explorer. Reads only the published
 * era-carob-climate.parquet (via the shared engine) and derives pairs in the
 * browser with pairs.sql, the same SQL tested by
 * scripts/era-carob/test_practice_pairs.py.
 */

import * as Plot from "@observablehq/plot";
import { chartExports } from "../chart-export";
import {
  bindNotices,
  caution,
  citation,
  credit,
  downloadCredits,
  hasStudy,
  notes,
  selected,
  terms,
  weather,
} from "../credits";
import { loader } from "../loading";
import { RELEASE, REVISION } from "../release";
import { EXPLORER_VERSION } from "../version";
import pairsSql from "./pairs.sql?raw";

type Pair = {
  practice: string;
  pairing: string;
  t_level: string;
  shared_control_id: string;
  site_key: string;
  source: string;
  dataset_id: string;
  reference: string | null;
  uri: string | null;
  country: string | null;
  crop: string | null;
  yield_part: string | null;
  location: string | null;
  site: string | null;
  lat: number | null;
  lon: number | null;
  planting_date: string | null;
  harvest_date: string | null;
  season: string | null;
  mean_t: number;
  mean_c: number;
  n_t: number;
  n_c: number;
  lnrr: number;
  diff: number;
  co_varying: string[];
  source_rows_t: number[];
  source_rows_c: number[];
  study: string;
  [indicator: string]: unknown;
};

const PRACTICES: Record<string, [string, string]> = {
  N: ["Inorganic nitrogen", "N applied vs none"],
  OM: ["Organic matter", "applied vs none"],
  inoculation: ["Inoculation", "inoculated vs not"],
  irrigation: ["Irrigation", "irrigated vs not"],
  mulch: ["Mulch", "mulched vs none"],
};
const INDICATORS: [string, string, string, string][] = [
  ["season_precip_total", "Season rainfall", "mm", "Rainfall"],
  ["season_rainy_days", "Rainy days", "days", "Rainfall"],
  ["season_dry_days_NDD", "Dry days", "days", "Dry spells"],
  ["season_max_dry_spell", "Longest dry spell", "days", "Dry spells"],
  [
    "preplanting_precip_total_30d",
    "Rain in 30 days before planting",
    "mm",
    "Rainfall",
  ],
  ["season_tavg_mean", "Mean temperature", "°C", "Temperature"],
  ["season_tmax_mean", "Mean daily maximum", "°C", "Temperature"],
  ["season_tmin_mean", "Mean daily minimum", "°C", "Temperature"],
  ["season_tmax_max", "Hottest day", "°C", "Heat"],
  ["season_heat_days_NTx35", "Days at or above 35 °C", "days", "Heat"],
  ["season_heat_days_NTx40", "Days at or above 40 °C", "days", "Heat"],
];
const indicatorInfo = (key: string) =>
  INDICATORS.find((i) => i[0] === key) ?? INDICATORS[0];

const el = <T extends HTMLElement>(id: string) =>
  document.getElementById(id) as T;
const ui = {
  status: el("pc-status"),
  practice: el<HTMLSelectElement>("pc-practice"),
  crop: el<HTMLSelectElement>("pc-crop"),
  part: el<HTMLSelectElement>("pc-part"),
  indicator: el<HTMLSelectElement>("pc-indicator"),
  pairing: el<HTMLSelectElement>("pc-pairing"),
  clean: el<HTMLInputElement>("pc-clean"),
  evidence: el("pc-evidence"),
  warning: el("pc-warning"),
  share: el<HTMLButtonElement>("pc-share"),
  chart: el("pc-chart"),
  summary: el("pc-summary"),
  detail: el("pc-detail"),
  scan: el("pc-scan"),
  studies: el("pc-studies"),
  download: el<HTMLButtonElement>("pc-download"),
  sql: el("pc-sql"),
  main: el("pc-main"),
};

const wait = loader("pc-loading");
// PNG button under the chart (the comparisons CSV below holds its data).
const setExport = chartExports(
  () =>
    [
      `ERA–Carob practice × climate, explorer v${EXPLORER_VERSION}`,
      weather,
      RELEASE,
      "Source-specific terms apply. Keep the comparison CSV with source credits.",
      `data revision ${REVISION.slice(0, 7)}`,
      terms(shown),
      caution,
      ...selected(shown)
        .filter((c) => c.adaptation_notice)
        .map((c) =>
          [c.provider_citation || c.citation, c.adaptation_notice].join(" "),
        ),
      ...new Set(
        selected(shown)
          .map((c) => c.field_caution)
          .filter(Boolean),
      ),
      "Selected trial contrasts calculated from harmonized records. Check original terms. Source citations and notices embedded in PNG metadata.",
    ].join(" · "),
  undefined,
  () => ({ credits: selected(shown), notices: notes }),
);

// ---------- small helpers ----------
const css = (name: string) =>
  getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const palette = () => [1, 2, 3, 4, 5, 6].map((i) => css(`--chart-${i}`));
const pct = (lnrr: number) => {
  const v = Math.round((Math.exp(lnrr) - 1) * 100);
  return `${v > 0 ? "+" : ""}${v}%`;
};
const num = (v: unknown, digits = 1) =>
  typeof v === "number" && Number.isFinite(v)
    ? v.toLocaleString(undefined, { maximumFractionDigits: digits })
    : "—";
const median = (xs: number[]) => {
  if (!xs.length) return Number.NaN;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const quantile = (sorted: number[], q: number) => {
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
};
const esc = (s: unknown) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ] as string,
  );
const studyLabel = (p: Pair) => p.dataset_id.replace(/^doi_/, "");
const placeLabel = (p: Pair) =>
  [
    [p.site, p.location, p.country].filter(Boolean).join(", "),
    p.lat != null ? `${num(p.lat, 3)}°, ${num(p.lon, 3)}°` : "",
  ]
    .filter(Boolean)
    .join(" · ") || "location not reported";
const studyLink = (p: Pair) => {
  const id = credit(p).locator;
  if (/^doi:10[.]/i.test(id)) return "https://doi.org/" + id.slice(4);
  if (/^10[.]/.test(id)) return "https://doi.org/" + id;
  if (/^hdl:/i.test(id)) return "https://hdl.handle.net/" + id.slice(4);
  return "";
};

const seasonLabel = (p: Pair) =>
  p.planting_date
    ? `${p.planting_date}${p.harvest_date ? ` → ${p.harvest_date}` : ""}`
    : (p.season ?? "season not dated");
const armLabel = (p: Pair) =>
  p.practice === "N"
    ? `${num(Number(p.t_level), 0)} kg N/ha vs 0`
    : p.practice === "OM" && p.t_level !== "used"
      ? `${num(Number(p.t_level), 0)} (amount) vs none`
      : PRACTICES[p.practice][1];

// ---------- state in the URL ----------
type State = {
  practice: string;
  pairing: string;
  crop: string;
  part: string;
  ind: string;
  clean: boolean;
  study: string;
};
function readState(): State {
  const q = new URLSearchParams(location.search);
  return {
    practice: PRACTICES[q.get("practice") ?? ""]
      ? (q.get("practice") as string)
      : "N",
    pairing: q.get("pairing") === "strict" ? "strict" : "loose",
    crop: q.get("crop") ?? "",
    part: q.get("part") ?? "",
    ind: INDICATORS.some((i) => i[0] === q.get("ind"))
      ? (q.get("ind") as string)
      : "season_precip_total",
    clean: q.get("clean") === "1",
    study: q.get("study") ?? "",
  };
}
let state = readState();
function writeState() {
  const q = new URLSearchParams();
  q.set("practice", state.practice);
  q.set("pairing", state.pairing);
  if (state.crop) q.set("crop", state.crop);
  if (state.part) q.set("part", state.part);
  q.set("ind", state.ind);
  if (state.clean) q.set("clean", "1");
  if (state.study) q.set("study", state.study);
  q.set("data", REVISION.slice(0, 7));
  history.replaceState(null, "", `${location.pathname}?${q}`);
}

// ---------- data ----------
let conn: Awaited<ReturnType<typeof import("../engine").engine>>;
let all: Pair[] = [];
let shown: Pair[] = [];
let practiceStudies: Record<string, number> = {};
const SELECT = `SELECT practice, pairing, t_level, shared_control_id, site_key,
  source, dataset_id, reference, uri, country, crop, yield_part, location, site,
  lat, lon, planting_date, harvest_date, season,
  ${INDICATORS.map((i) => i[0]).join(", ")},
  mean_t, mean_c, n_t::INTEGER AS n_t, n_c::INTEGER AS n_c, lnrr, diff,
  co_varying, source_rows_t::INTEGER[] AS source_rows_t,
  source_rows_c::INTEGER[] AS source_rows_c
FROM pc_pairs
WHERE practice = ? AND pairing = ? AND has_weather AND mean_c > 0`;

async function loadPairs() {
  const stmt = await conn.prepare(SELECT);
  const table = await stmt.query(state.practice, state.pairing);
  await stmt.close();
  all = table.toArray().map((row) => {
    const r = row.toJSON() as Record<string, unknown>;
    const list = (v: unknown) => Array.from((v as Iterable<unknown>) ?? []);
    return {
      ...r,
      co_varying: list(r.co_varying) as string[],
      source_rows_t: list(r.source_rows_t) as number[],
      source_rows_c: list(r.source_rows_c) as number[],
      study: `${r.source}:${r.dataset_id}`,
    } as Pair;
  });
}

async function loadPracticeCounts() {
  const res = await conn.query(`SELECT practice,
    count(DISTINCT source || ':' || dataset_id)::INTEGER AS studies
    FROM pc_pairs WHERE has_weather AND pairing = '${state.pairing}'
    GROUP BY practice`);
  practiceStudies = Object.fromEntries(
    res.toArray().map((r) => [r.practice, r.studies]),
  );
  ui.practice.replaceChildren(
    ...Object.entries(PRACTICES).map(([key, [name, what]]) => {
      const n = practiceStudies[key] ?? 0;
      const o = new Option(
        `${name} (${what}) · ${n} ${n === 1 ? "study" : "studies"}${n < 3 ? " — too few" : ""}`,
        key,
      );
      return o;
    }),
  );
  ui.practice.value = state.practice;
}

function fillSelect(
  select: HTMLSelectElement,
  anyLabel: string,
  counts: Map<string, Set<string>>,
  value: string,
) {
  const entries = [...counts].sort((a, b) => b[1].size - a[1].size);
  select.replaceChildren(
    new Option(anyLabel, ""),
    ...entries.map(
      ([k, s]) =>
        new Option(`${k} · ${s.size} ${s.size === 1 ? "study" : "studies"}`, k),
    ),
  );
  select.value = counts.has(value) ? value : "";
  return select.value;
}

function refreshFilters() {
  const crops = new Map<string, Set<string>>();
  for (const p of all) {
    const k = p.crop ?? "unspecified";
    if (!crops.has(k)) crops.set(k, new Set());
    crops.get(k)?.add(p.study);
  }
  state.crop = fillSelect(ui.crop, "Any crop", crops, state.crop);
  const parts = new Map<string, Set<string>>();
  for (const p of all) {
    if (state.crop && (p.crop ?? "unspecified") !== state.crop) continue;
    const k = p.yield_part ?? "unspecified";
    if (!parts.has(k)) parts.set(k, new Set());
    parts.get(k)?.add(p.study);
  }
  state.part = fillSelect(ui.part, "Any yield part", parts, state.part);
}

// ---------- derived summaries ----------
type Bin = {
  lo: number;
  hi: number;
  effect: number;
  studies: number;
  pairs: number;
};
function terciles(pairs: Pair[], key: string): Bin[] {
  const xs = pairs
    .map((p) => p[key] as number)
    .filter(Number.isFinite)
    .sort((a, b) => a - b);
  if (xs.length < 6) return [];
  // Tied values (e.g. many seasons with 0 heat days) can make cuts coincide;
  // merge them so no bin is empty. Bins are [c0, c1], (c1, c2], (c2, c3].
  const cuts = [
    ...new Set([
      xs[0],
      quantile(xs, 1 / 3),
      quantile(xs, 2 / 3),
      xs[xs.length - 1],
    ]),
  ];
  const bins: Bin[] = [];
  for (let i = 0; i < cuts.length - 1; i++) {
    const inBin = pairs.filter((p) => {
      const x = p[key] as number;
      return (
        Number.isFinite(x)
        && (i === 0 ? x >= cuts[i] : x > cuts[i])
        && x <= cuts[i + 1]
      );
    });
    if (!inBin.length) continue;
    const byStudy = new Map<string, number[]>();
    for (const p of inBin) {
      if (!byStudy.has(p.study)) byStudy.set(p.study, []);
      byStudy.get(p.study)?.push(p.lnrr);
    }
    bins.push({
      lo: cuts[i],
      hi: cuts[i + 1],
      effect: median([...byStudy.values()].map(median)),
      studies: byStudy.size,
      pairs: inBin.length,
    });
  }
  return bins;
}

function studyStats(pairs: Pair[]) {
  const m = new Map<
    string,
    {
      id: string;
      first: Pair;
      pairs: Pair[];
      seasons: Set<string>;
      sites: Set<string>;
      crops: Set<string>;
    }
  >();
  for (const p of pairs) {
    let s = m.get(p.study);
    if (!s) {
      s = {
        id: p.study,
        first: p,
        pairs: [],
        seasons: new Set(),
        sites: new Set(),
        crops: new Set(),
      };
      m.set(p.study, s);
    }
    s.pairs.push(p);
    s.seasons.add(p.shared_control_id);
    s.sites.add(p.site_key);
    if (p.crop) s.crops.add(p.crop);
  }
  return [...m.values()].sort((a, b) => b.pairs.length - a.pairs.length);
}

// ---------- rendering ----------
let colorOf = new Map<string, string>();
function render() {
  writeState();
  const key = state.ind;
  const [, label, unit] = indicatorInfo(key);
  const base = all.filter(
    (p) =>
      (!state.crop || (p.crop ?? "unspecified") === state.crop)
      && (!state.part || (p.yield_part ?? "unspecified") === state.part)
      && (!state.clean || p.co_varying.length === 0),
  );
  shown = base.filter((p) => Number.isFinite(p[key] as number));
  const studies = studyStats(shown);
  el("pc-terms").textContent =
    terms(shown)
    + " · Source-specific terms apply. Check each study before reuse. "
    + weather
    + " · "
    + caution;
  el<HTMLButtonElement>("pc-credits").disabled = !shown.length;
  ui.download.disabled = !shown.length;
  const notices = [
    RELEASE
      + " · Source-specific terms apply · Credits for displayed studies. SQL builds the wider pool before the interactive filters.",
    weather,
    ...studies.map((s) => citation(s.first)),
  ]
    .map((v) => "-- " + v.replace(/[\r\n]/g, " "))
    .join("\n");
  ui.sql.textContent =
    notices
    + "\n"
    + `${pairsSql.trim()}\n\n-- Rows behind this view\n${SELECT.replace("?", `'${state.practice}'`).replace("?", `'${state.pairing}'`)};`;
  const colors = palette();
  colorOf = new Map(studies.slice(0, 6).map((s, i) => [s.id, colors[i]]));
  const other = css("--chart-other");
  const sites = new Set(shown.map((p) => p.site_key)).size;
  const seasons = new Set(shown.map((p) => p.shared_control_id)).size;
  const top = studies[0];
  const share = top ? top.pairs.length / shown.length : 0;
  const plural = (n: number, w: string) =>
    `${n.toLocaleString()} ${n === 1 ? w : w === "study" ? "studies" : `${w}s`}`;
  ui.evidence.textContent = shown.length
    ? `${plural(studies.length, "study")} · ${plural(sites, "site")} · ${plural(seasons, "site-season")} · ${plural(shown.length, "comparison")}`
    : "No comparisons with seasonal weather for this question.";
  ui.warning.hidden = !(
    share > 0.5
    || (studies.length > 0 && studies.length < 3)
  );
  ui.warning.textContent =
    studies.length < 3
      ? `Only ${plural(studies.length, "study")}: too few to judge a pattern across studies.`
      : `One study gives ${Math.round(share * 100)}% of comparisons (${studyLabel(top.first)}, ${[...top.crops].join(", ")}). The pattern mostly reflects that study.`;

  // Main chart
  const bins = studies.length >= 3 ? terciles(shown, key) : [];
  const ys = shown.map((p) => p.lnrr).sort((a, b) => a - b);
  const yLo = ys.length ? Math.min(-0.2, quantile(ys, 0.01)) : -1;
  const yHi = ys.length ? Math.max(0.2, quantile(ys, 0.99)) : 1;
  const outside = shown.filter((p) => p.lnrr < yLo || p.lnrr > yHi).length;
  const width = Math.max(320, ui.chart.clientWidth);
  const faded = (p: Pair) => state.study && p.study !== state.study;
  const ordered = [...shown].sort(
    (a, b) => Number(colorOf.has(a.study)) - Number(colorOf.has(b.study)),
  );
  const chart = Plot.plot({
    width,
    height: Math.min(460, Math.max(300, width * 0.55)),
    marginLeft: 56,
    marginBottom: 44,
    style: { fontSize: "13px", fontFamily: "inherit", overflow: "visible" },
    x: { label: `${label} (${unit}) →`, nice: true, grid: true },
    y: {
      label: "↑ Yield change with practice",
      domain: [yLo, yHi],
      ticks: [-90, -75, -50, -25, 0, 25, 50, 100, 200, 400, 900]
        .map((p) => Math.log(1 + p / 100))
        .filter((t) => t >= yLo && t <= yHi),
      tickFormat: pct,
      grid: true,
    },
    clip: true,
    marks: [
      Plot.ruleY([0], { stroke: css("--grey-5") }),
      ...bins.slice(1).map((b) =>
        Plot.ruleX([b.lo], {
          stroke: css("--border-strong"),
          strokeDasharray: "4 4",
        }),
      ),
      Plot.dot(ordered, {
        x: key,
        y: "lnrr",
        r: 3.5,
        stroke: (p: Pair) => colorOf.get(p.study) ?? other,
        fill: (p: Pair) =>
          p.co_varying.length ? "none" : (colorOf.get(p.study) ?? other),
        fillOpacity: 0.75,
        strokeOpacity: (p: Pair) => (faded(p) ? 0.15 : 0.9),
        channels: {
          Study: (p: Pair) => studyLabel(p),
          Crop: (p: Pair) => `${p.crop ?? "?"} (${p.yield_part ?? "?"})`,
          Place: placeLabel,
          Season: seasonLabel,
          Comparison: armLabel,
          Effect: (p: Pair) => pct(p.lnrr),
          "Also differs": (p: Pair) => p.co_varying.join(", ") || "nothing",
        },
        tip: {
          format: {
            x: (v: number) => `${num(v)} ${unit}`,
            y: false,
            fill: false,
            stroke: false,
            fillOpacity: false,
            strokeOpacity: false,
          },
        },
      }),
      Plot.ruleY(bins, {
        x1: "lo",
        x2: "hi",
        y: "effect",
        stroke: css("--chart-summary"),
        strokeWidth: 3,
      }),
      Plot.text(bins, {
        x: (b: Bin) => (b.lo + b.hi) / 2,
        y: "effect",
        dy: -10,
        text: (b: Bin) =>
          `${pct(b.effect)} · ${b.studies} ${b.studies === 1 ? "study" : "studies"}`,
        fill: css("--chart-summary"),
        stroke: css("--surface"),
        strokeWidth: 4,
        paintOrder: "stroke",
        fontWeight: 600,
      }),
    ],
  });
  chart.setAttribute(
    "aria-label",
    `Yield change against ${label}, ${shown.length} comparisons`,
  );
  chart.addEventListener("click", () => {
    const v = (chart as unknown as { value: Pair | null }).value;
    if (v) showDetail(v);
  });
  ui.chart.replaceChildren(chart);
  const [what, vs] = PRACTICES[state.practice] ?? [state.practice, ""];
  setExport(
    "pc-chart",
    shown.length
      ? {
          title: `${what} (${vs}): yield change against ${label.toLowerCase()}${state.crop ? `, ${state.crop}` : ""}`,
          file: `era-carob-${RELEASE}-${state.practice}-${state.pairing}-${key}`,
          legend: el("pc-legend-items"),
          rows: [],
        }
      : null,
  );
  ui.summary.innerHTML = bins.length
    ? `Lines: median of study medians in each third of the ${esc(label.toLowerCase())} range shown, by number of comparisons${bins.length < 3 ? "; tied values merge thirds" : ""} (${bins
        .map(
          (b) =>
            `${num(b.lo)}–${num(b.hi)} ${unit}: ${pct(b.effect)} from ${b.studies} ${b.studies === 1 ? "study" : "studies"}, ${b.pairs} comparisons`,
        )
        .join(
          "; ",
        )}).${outside ? ` ${outside} extreme comparisons fall outside the y-range.` : ""}`
    : shown.length
      ? "Too few studies for tercile summaries (need at least 3)."
      : "";
  renderLegend(studies, other);
  renderScan(base, other);
  renderStudies(studies);
}

function renderLegend(studies: ReturnType<typeof studyStats>, other: string) {
  const legend = el("pc-legend-items");
  legend.innerHTML =
    studies
      .slice(0, 6)
      .map(
        (s) =>
          `<button type="button" data-study="${esc(s.id)}" class="${state.study === s.id ? "on" : ""}"><span style="background:${colorOf.get(s.id)}"></span>${esc(studyLabel(s.first))} · ${esc([...s.crops].join(", "))}</button>`,
      )
      .join("")
    + (studies.length > 6
      ? `<span class="other"><span style="background:${other}"></span>${studies.length - 6} other studies</span>`
      : "")
    + `<span class="other"><span class="hollow"></span>Hollow: arms also differ in other inputs</span>`;
}

function renderScan(base: Pair[], other: string) {
  const cards = INDICATORS.map(([key, label, unit, group]) => {
    const pairs = base.filter((p) => Number.isFinite(p[key] as number));
    const nStudies = new Set(pairs.map((p) => p.study)).size;
    const bins = nStudies >= 3 ? terciles(pairs, key) : [];
    const card = document.createElement("button");
    card.type = "button";
    card.className = `scan-card${key === state.ind ? " current" : ""}${nStudies < 3 ? " thin" : ""}`;
    card.dataset.ind = key;
    const head = document.createElement("div");
    head.className = "scan-head";
    head.innerHTML = `<strong>${esc(label)}</strong><span>${esc(group)} · ${nStudies} ${nStudies === 1 ? "study" : "studies"}${nStudies < 3 ? " · too few" : ""}</span>`;
    card.append(head);
    if (pairs.length) {
      card.append(
        Plot.plot({
          width: 240,
          height: 140,
          marginLeft: 40,
          marginBottom: 28,
          style: { fontSize: "10px", fontFamily: "inherit" },
          x: { label: unit, ticks: 3, nice: true },
          y: {
            label: null,
            ticks: [-50, 0, 100, 300].map((p) => Math.log(1 + p / 100)),
            tickFormat: pct,
            domain: [-1, 1.5],
            clamp: true,
          },
          marks: [
            Plot.ruleY([0], { stroke: css("--grey-4") }),
            Plot.dot(pairs, {
              x: key,
              y: "lnrr",
              r: 1.6,
              fill: (p: Pair) => colorOf.get(p.study) ?? other,
              fillOpacity: 0.5,
            }),
            Plot.ruleY(bins, {
              x1: "lo",
              x2: "hi",
              y: "effect",
              stroke: css("--chart-summary"),
              strokeWidth: 2.5,
            }),
          ],
        }),
      );
    }
    return card;
  });
  ui.scan.replaceChildren(...cards);
}

function renderStudies(studies: ReturnType<typeof studyStats>) {
  const total = shown.length;
  const rows = studies
    .map((s) => {
      const p = s.first;
      const link = studyLink(p);
      const name = esc(studyLabel(p));
      return `<tr class="${state.study === s.id ? "on" : ""}" data-study="${esc(s.id)}">
        <td><span class="swatch" style="background:${colorOf.get(s.id) ?? css("--chart-other")}"></span>${link ? `<a href="${esc(link)}" rel="noopener" target="_blank">${name}</a>` : name}</td>
        <td><details><summary>${esc(p.source.toUpperCase())} · ${esc(credit(p).source_terms)} · citation</summary>${esc(citation(p))}</details></td>
        <td>${esc([...s.crops].join(", "))}</td>
        <td>${esc(p.country ?? "")}</td>
        <td class="n">${s.sites.size}</td>
        <td class="n">${s.seasons.size}</td>
        <td class="n">${s.pairs.length}</td>
        <td class="n">${Math.round((100 * s.pairs.length) / total)}%</td>
        <td class="n">${pct(median(s.pairs.map((x) => x.lnrr)))}</td>
        <td><button type="button" class="link" data-study="${esc(s.id)}">${state.study === s.id ? "Clear" : "Highlight"}</button></td>
      </tr>`;
    })
    .join("");
  ui.studies.innerHTML = studies.length
    ? `<table><thead><tr><th>Study</th><th>Source</th><th>Crop</th><th>Country</th><th class="n">Sites</th><th class="n">Site-seasons</th><th class="n">Comparisons</th><th class="n">Share</th><th class="n">Median effect</th><th></th></tr></thead><tbody>${rows}</tbody></table>`
    : "";
}

function showDetail(p: Pair) {
  const [, label, unit] = indicatorInfo(state.ind);
  ui.detail.hidden = false;
  ui.detail.innerHTML = `<div class="detail-head"><h3>${esc(studyLabel(p))}</h3><button type="button" class="btn btn-ghost" id="pc-detail-close">Close</button></div>
  <dl>
    <dt>Place</dt><dd>${esc(placeLabel(p))}</dd>
    <dt>Season</dt><dd>${esc(seasonLabel(p))}</dd>
    <dt>Crop</dt><dd>${esc(p.crop)} (${esc(p.yield_part)})</dd>
    <dt>Comparison</dt><dd>${esc(armLabel(p))}</dd>
    <dt>Mean yield</dt><dd>${num(p.mean_t, 0)} with practice (${p.n_t} rows) vs ${num(p.mean_c, 0)} without (${p.n_c} rows): ${pct(p.lnrr)}</dd>
    <dt>Also differs</dt><dd>${p.co_varying.length ? esc(p.co_varying.join(", ")) : "nothing: strict pair"}</dd>
    <dt>${esc(label)}</dt><dd>${num(p[state.ind])} ${unit} (shared by every row in this site-season)</dd>
    <dt>Source rows</dt><dd><code>source = '${esc(p.source)}'</code>, with practice: <code>${p.source_rows_t.join(", ")}</code>; without: <code>${p.source_rows_c.join(", ")}</code></dd>
    <dt>Reference</dt><dd>${esc(citation(p))} ${studyLink(p) ? `<a href="${esc(studyLink(p))}" rel="noopener" target="_blank">${esc(studyLink(p))}</a>` : ""}</dd>
  </dl>`;
  el("pc-detail-close").addEventListener("click", () => {
    ui.detail.hidden = true;
  });
  ui.detail.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function downloadCsv() {
  const cols = [
    "practice",
    "pairing",
    "t_level",
    "source",
    "dataset_id",
    "reference",
    "country",
    "site",
    "location",
    "lat",
    "lon",
    "crop",
    "yield_part",
    "planting_date",
    "harvest_date",
    "season",
    "mean_t",
    "mean_c",
    "n_t",
    "n_c",
    "lnrr",
    "diff",
    "co_varying",
    "shared_control_id",
    ...INDICATORS.map((i) => i[0]),
    "source_rows_t",
    "source_rows_c",
  ];
  const cell = (v: unknown) => {
    const s = Array.isArray(v) ? v.join(" ") : v == null ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const metadata = shown.map((p) => credit(p));
  const head = [...cols, ...Object.keys(metadata[0] ?? {})].join(",");
  const body = shown.map((p, i) =>
    [
      ...cols.map((c) => cell(p[c as keyof Pair])),
      ...Object.keys(metadata[0]).map((key) => cell(metadata[i][key])),
    ].join(","),
  );
  const blob = new Blob([[head, ...body].join("\n")], {
    type: "text/csv",
  });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `era-carob-${RELEASE}-${state.practice}-${state.pairing}-comparisons.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// ---------- wiring ----------
function setBusy(on: boolean) {
  ui.main.setAttribute("aria-busy", String(on));
  for (const c of [
    ui.practice,
    ui.crop,
    ui.part,
    ui.indicator,
    ui.pairing,
    ui.clean,
    ui.download,
    ui.share,
  ])
    c.disabled = on || (c === ui.download && !shown.length);
  el<HTMLButtonElement>("pc-credits").disabled = on || !shown.length;
}

async function reload() {
  setBusy(true);
  wait.busy("Finding comparisons…");
  await loadPairs();
  refreshFilters();
  render();
  wait.idle();
  setBusy(false);
}

async function start() {
  bindNotices();
  ui.indicator.replaceChildren(
    ...INDICATORS.map(([k, l, u]) => new Option(`${l} (${u})`, k)),
  );
  ui.indicator.value = state.ind;
  ui.pairing.value = state.pairing;
  ui.clean.checked = state.clean;
  setBusy(true);
  const requested = new URLSearchParams(location.search).get("data");
  if (
    (requested !== null && requested !== REVISION.slice(0, 7))
    || (state.study && !hasStudy(state.study))
  ) {
    ui.status.textContent =
      "Study or revision unavailable in this subset. Open the practice tab to start again.";
    ui.main.removeAttribute("aria-busy");
    return;
  }
  try {
    const { engine } = await import("../engine");
    conn = await engine(wait.busy);
    wait.busy("Pairing treatments with their comparisons…");
    for (const s of pairsSql
      .replaceAll("{{SOURCE}}", "observations.parquet")
      .split(/;\s*\n/)
      .map((s) => s.replace(/^\s*--.*$/gm, "").trim())
      .filter(Boolean)) {
      await conn.query(s);
    }
    await loadPracticeCounts();
    await reload();
  } catch (error) {
    wait.idle();
    ui.status.textContent = `Could not load the data: ${(error as Error).message}`;
  }

  ui.practice.addEventListener("change", () => {
    state = {
      ...state,
      practice: ui.practice.value,
      crop: "",
      part: "",
      study: "",
    };
    reload();
  });
  ui.pairing.addEventListener("change", async () => {
    state.pairing = ui.pairing.value;
    await loadPracticeCounts();
    reload();
  });
  ui.crop.addEventListener("change", () => {
    state = { ...state, crop: ui.crop.value, part: "", study: "" };
    refreshFilters();
    render();
  });
  ui.part.addEventListener("change", () => {
    state.part = ui.part.value;
    render();
  });
  ui.indicator.addEventListener("change", () => {
    state.ind = ui.indicator.value;
    render();
  });
  ui.clean.addEventListener("change", () => {
    state.clean = ui.clean.checked;
    render();
  });
  ui.scan.addEventListener("click", (e) => {
    const card = (e.target as HTMLElement).closest<HTMLElement>("[data-ind]");
    if (!card) return;
    state.ind = card.dataset.ind as string;
    ui.indicator.value = state.ind;
    render();
    el("pc-question").scrollIntoView({ behavior: "smooth" });
  });
  const toggleStudy = (e: Event) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>(
      "button[data-study]",
    );
    if (!t) return;
    state.study =
      state.study === t.dataset.study ? "" : (t.dataset.study as string);
    render();
  };
  ui.studies.addEventListener("click", toggleStudy);
  el("pc-legend").addEventListener("click", toggleStudy);
  el("pc-credits").addEventListener("click", () => downloadCredits(shown));
  ui.download.addEventListener("click", downloadCsv);
  ui.share.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(location.href);
      ui.share.textContent = "Link copied";
    } catch {
      ui.share.textContent = "Copy the address bar";
    }
    setTimeout(() => {
      ui.share.textContent = "Copy link to this view";
    }, 2000);
  });
  let timer: number | undefined;
  new ResizeObserver(() => {
    clearTimeout(timer);
    timer = window.setTimeout(() => all.length && render(), 150);
  }).observe(ui.chart);
}

start();
