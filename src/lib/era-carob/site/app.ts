/**
 * Study site guide: one site's data, its 30-year climate baseline, the
 * weather each trial season experienced, outcomes, and code to repeat it.
 * Reads only the published Parquet files (pinned revision) via DuckDB-WASM.
 */
import * as Plot from "@observablehq/plot";
import { REVISION } from "../cache";
import { chartExports, saveBlob, toCsv } from "../chart-export";
import {
  allCredits,
  bindNotices,
  citation,
  credit,
  downloadCredits,
  notes,
  weather,
} from "../credits";
import { archive } from "../files";
import { loader, type Status } from "../loading";
import { verifiedFile } from "../range";
import { BASE, FILES, RELEASE } from "../release";
import references from "../sources.txt?raw";
import { EXPLORER_VERSION } from "../version";
import { gddHint, heatHint } from "./crop-base";
import { siteHistory } from "./history";
import { isRefKey, ref as period, setRef } from "./ref-period";
import {
  code,
  LOW_CONTROL_KG_HA,
  MANAGEMENT,
  MIN_PAIRED_SEASONS,
  MIN_TREND_SEASONS,
  MIN_TREND_YEARS,
  ORDER,
  SETUP,
  type Site,
  type StepId,
  steps,
  yieldViewSql,
} from "./sql";
import {
  daySql,
  isCount,
  picker,
  trace,
  type VarDef,
  varSql,
  vsNormalSql,
} from "./variables";

type Row = Record<string, unknown>;
type SiteInfo = Site & {
  country: string | null;
  location: string | null;
  crops: string[];
  years: number;
  years_wx: number;
  first: number | null;
  last: number | null;
  treatments: number;
  n_rows: number;
  n_accepted: number;
  n_zero: number;
  n_missing: number;
  elev_min: number | null;
  elev_max: number | null;
};

const el = <T extends HTMLElement>(id: string) =>
  document.getElementById(id) as T;
const css = (name: string) =>
  getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const esc = (s: unknown) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ] as string,
  );
const num = (v: unknown, d = 1) =>
  typeof v === "number" && Number.isFinite(v)
    ? v.toLocaleString(undefined, { maximumFractionDigits: d })
    : "—";
const mb = (b: number) =>
  `${(b / 1e6).toLocaleString(undefined, { maximumFractionDigits: 1 })} MB`;
const MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
const iso = (d: unknown) =>
  d instanceof Date
    ? d.toISOString().slice(0, 10)
    : typeof d === "number"
      ? new Date(d).toISOString().slice(0, 10)
      : String(d ?? "");
const siteKey = (s: Site) =>
  `${s.source}|${s.dataset_id}|${s.latitude}|${s.longitude}`;
const siteName = (s: SiteInfo) =>
  [s.location, s.country].filter(Boolean).join(", ")
  || `${num(s.latitude, 4)}°, ${num(s.longitude, 4)}°`;

let conn: Awaited<ReturnType<typeof import("../engine").engine>>;
let sites: SiteInfo[] = [];
let site: SiteInfo | undefined;
let generation = 0; // site selections
let cumulativeRun = 0; // season picks in the cumulative chart
const DEFAULT = "era|SA0036|13.0784|77.5792";
const fileStem = (s: Site) =>
  `era-carob-${RELEASE}-${s.dataset_id}-${num(s.latitude, 3)}_${num(s.longitude, 3)}`;
// PNG/CSV buttons under each chart; renderers record what each chart draws.
const setExport = chartExports(
  () =>
    [
      `ERA–Carob study site guide, explorer v${EXPLORER_VERSION}`,
      weather,
      RELEASE,
      site ? citation(site) : "",
      "Source-specific terms apply. Full credits and provider notices embedded in PNG metadata.",
      `data revision ${REVISION.slice(0, 7)}`,
      period().text,
    ].join(" · "),
  () => (site ? { ...credit(site), reference_period: period().key } : {}),
  () => ({
    credits: site ? [credit(site)] : [],
    reference_period: period().key,
    notices: notes,
  }),
);
const exportFor = (s: SiteInfo | undefined, what: string, file: string) => ({
  title: s ? `${what}: ${siteName(s)} (${s.dataset_id})` : what,
  file: `${s ? fileStem(s) : "era-carob"}-${file}`,
});

async function rows(sql: string): Promise<Row[]> {
  const t = await conn.query(sql);
  return t.toArray().map((r) => {
    const o = r.toJSON() as Row;
    for (const k of Object.keys(o))
      if (typeof o[k] === "bigint") o[k] = Number(o[k]);
    return o;
  });
}
// Persistent result/error line on the page; the floating indicator shows waits.
const status = (m: string) => {
  el("sg-status").textContent = m;
};
const wait = loader("sg-loading");

// ---------- code blocks ----------
function codeBlock(id: string, py: string, r: string) {
  const host = el(id);
  const lang = localStorageGet("sg-lang") ?? "python";
  host.innerHTML = `<details class="code">
    <summary>Reproduce this step in Python or R</summary>
    <div class="code-head">
      <div class="seg" role="group" aria-label="Language">
        <button type="button" data-lang="python" aria-pressed="${lang === "python"}">Python</button>
        <button type="button" data-lang="r" aria-pressed="${lang === "r"}">R</button>
      </div>
      <button type="button" class="btn btn-ghost copy" data-copy-target="1">Copy code</button>
    </div>
    <pre data-lang="python" ${lang === "python" ? "" : "hidden"}><code>${esc(py)}</code></pre>
    <pre data-lang="r" ${lang === "r" ? "" : "hidden"}><code>${esc(r)}</code></pre>
  </details>`;
}
function localStorageGet(k: string) {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
}
document.addEventListener("click", async (e) => {
  const t = e.target as HTMLElement;
  const langBtn = t.closest<HTMLButtonElement>(".code .seg button");
  if (langBtn) {
    const lang = langBtn.dataset.lang as string;
    try {
      localStorage.setItem("sg-lang", lang);
    } catch {}
    for (const d of document.querySelectorAll<HTMLElement>(".code")) {
      for (const b of d.querySelectorAll<HTMLButtonElement>(".seg button"))
        b.setAttribute("aria-pressed", String(b.dataset.lang === lang));
      for (const p of d.querySelectorAll<HTMLElement>("pre[data-lang]"))
        p.hidden = p.dataset.lang !== lang;
    }
  }
  const copy = t.closest<HTMLButtonElement>(".code .copy");
  if (copy) {
    const pre = copy
      .closest(".code")
      ?.querySelector<HTMLElement>("pre:not([hidden])");
    try {
      await navigator.clipboard.writeText(pre?.textContent ?? "");
      copy.textContent = "Copied";
    } catch {
      copy.textContent = "Select and copy";
    }
    setTimeout(() => {
      copy.textContent = "Copy code";
    }, 1800);
  }
});

function renderCode() {
  if (!site) return;
  const both = (
    ids: StepId[],
    setup = false,
    extra: { sql: string; table: string }[] = [],
  ) =>
    [
      code(site as Site, ids, "python", setup, extra),
      code(site as Site, ids, "r", setup, extra),
    ] as const;
  const heading =
    "# "
    + citation(site).replace(/[\r\n]/g, " ")
    + " · "
    + weather
    + " · Source-specific terms apply\n";
  codeBlock(
    "sg-code-data",
    heading + SETUP.python.join("\n"),
    heading + SETUP.r.join("\n"),
  );
  codeBlock("sg-code-site", ...both(["siteRows", "cropSeasons"]));
  codeBlock("sg-code-baseline", ...both(["daily", "monthly", "annual"]));
  codeBlock(
    "sg-code-seasons",
    ...both(
      ["seasons", "windows", "compare", "summary"],
      false,
      varSteps("season"),
    ),
  );
  codeBlock(
    "sg-code-outcomes",
    ...both(["outcomes", "treatments"], false, yieldSteps()),
  );
  const [py, r] = both([...ORDER], true, [
    ...varSteps("season"),
    ...yieldSteps(),
  ]);
  el("sg-script-py").textContent = py;
  el("sg-script-r").textContent = r;
}

// ---------- step 2: sites ----------
async function loadSites() {
  sites = (
    await rows(`SELECT source, dataset_id, latitude, longitude, site_id,
      any_value(country) AS country,
      string_agg(DISTINCT location, '; ') AS location,
      list(DISTINCT crop ORDER BY crop) FILTER (crop IS NOT NULL) AS crops,
      count(DISTINCT try_cast(left(planting_date, 4) AS INT))::INT AS years,
      count(DISTINCT try_cast(left(planting_date, 4) AS INT))
        FILTER (season_precip_total IS NOT NULL OR season_tmax_mean IS NOT NULL)::INT AS years_wx,
      min(try_cast(left(planting_date, 4) AS INT)) AS first,
      max(try_cast(left(planting_date, 4) AS INT)) AS last,
      min(elevation) AS elev_min, max(elevation) AS elev_max,
      count(DISTINCT treatment)::INT AS treatments,
      count(*)::INT AS n_rows,
      count(*) FILTER (weather_status = 'computed')::INT AS n_accepted,
      count(*) FILTER (weather_status = 'computed' AND "yield" = 0)::INT AS n_zero,
      count(*) FILTER (weather_status = 'computed' AND "yield" IS NULL)::INT AS n_missing
    FROM read_parquet('observations.parquet')
    WHERE site_id IS NOT NULL
    GROUP BY source, dataset_id, latitude, longitude, site_id`)
  ).map(
    (r) =>
      ({
        ...r,
        crops: Array.from((r.crops as Iterable<string>) ?? []),
      }) as SiteInfo,
  );
}

function renderSiteList() {
  const text = (el<HTMLInputElement>("sg-search").value ?? "")
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
  const min = Number(el<HTMLSelectElement>("sg-min").value);
  const hay = (s: SiteInfo) =>
    [s.dataset_id, s.country, s.location, ...s.crops, s.source]
      .join(" ")
      .normalize("NFD")
      .replace(/\p{Diacritic}/gu, "")
      .toLowerCase();
  const list = sites
    .filter(
      (s) =>
        s.years_wx >= min
        && (!text || text.split(/\s+/).every((w) => hay(s).includes(w))),
    )
    .sort(
      (a, b) =>
        b.years_wx - a.years_wx || b.years - a.years || b.n_rows - a.n_rows,
    );
  el("sg-site-count").textContent =
    `${list.length.toLocaleString()} of ${sites.length.toLocaleString()} sites match. Sorted by years with seasonal weather.`;
  el("sg-sites").innerHTML =
    `<table><thead><tr><th>Site</th><th>Study</th><th>Crops</th><th class="n">Years</th><th class="n">With weather</th><th class="n">Span</th><th class="n">Treatments</th><th class="n">Rows</th></tr></thead><tbody>${list
      .slice(0, 60)
      .map(
        (s) => `<tr class="${site && siteKey(s) === siteKey(site) ? "on" : ""}">
        <td><button type="button" class="link" data-site="${esc(siteKey(s))}">${esc(siteName(s))}</button></td>
        <td>${esc(s.source.toUpperCase())} · ${esc(s.dataset_id.replace(/^doi_/, ""))}</td>
        <td>${esc(s.crops.slice(0, 3).join(", "))}${s.crops.length > 3 ? "…" : ""}</td>
        <td class="n">${s.years}</td><td class="n">${s.years_wx}</td>
        <td class="n">${s.first ?? "—"}–${s.last ?? "—"}</td>
        <td class="n">${s.treatments}</td><td class="n">${s.n_rows.toLocaleString()}</td></tr>`,
      )
      .join(
        "",
      )}</tbody></table>${list.length > 60 ? `<p class="muted">Showing the first 60. Search to narrow the list.</p>` : ""}`;
}

/** "13 Jul–30 Sep (median 4 Aug)" for dates that may wrap the year end:
 *  the range starts after the longest gap in the calendar. */
function dayRange(dates: Date[]) {
  const doy = (d: Date) =>
    (Date.UTC(2001, d.getUTCMonth(), d.getUTCDate()) - Date.UTC(2001, 0, 1))
    / 864e5;
  const v = [...new Set(dates.map(doy))].sort((a, b) => a - b);
  if (!v.length) return "";
  let start = 0;
  let gap = v[0] + 365 - (v.at(-1) as number);
  for (let i = 1; i < v.length; i++)
    if (v[i] - v[i - 1] > gap) {
      gap = v[i] - v[i - 1];
      start = i;
    }
  const ordered = [...v.slice(start), ...v.slice(0, start).map((x) => x + 365)];
  const all = dates.map(doy).map((x) => (x < ordered[0] ? x + 365 : x));
  all.sort((a, b) => a - b);
  const med = all[Math.floor((all.length - 1) / 2)];
  const fmt = (x: number) => {
    const d = new Date(Date.UTC(2001, 0, 1) + (x % 365) * 864e5);
    return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
  };
  return ordered.length === 1
    ? fmt(ordered[0])
    : `${fmt(ordered[0])}–${fmt(ordered.at(-1) as number)} (median ${fmt(med)})`;
}

function seasonSummary(cs: Row[]) {
  const crops = [
    ...new Set(cs.map((r) => (r.crop as string) ?? "crop not named")),
  ];
  return crops
    .map((c) => {
      const r = cs.filter(
        (x) => ((x.crop as string) ?? "crop not named") === c,
      );
      const plant = r.map((x) => new Date(x.planting as number));
      const harv = r
        .filter((x) => x.harvest != null)
        .map((x) => new Date(x.harvest as number));
      const days = r
        .map((x) => x.days_in_ground as number)
        .filter((x) => Number.isFinite(x) && x >= 0)
        .sort((a, b) => a - b);
      const parts = [
        `planted ${dayRange(plant)}`,
        harv.length
          ? `harvested ${dayRange(harv)}`
          : "harvest dates not recorded",
        days.length
          ? days[0] === days.at(-1)
            ? `${days[0]} days in the ground`
            : `${days[0]}–${days.at(-1)} days in the ground (median ${days[Math.floor((days.length - 1) / 2)]})`
          : "",
        `${r.length} season${r.length === 1 ? "" : "s"}`,
      ].filter(Boolean);
      return `<div><strong>${esc(c)}</strong>: ${parts.join("; ")}</div>`;
    })
    .join("");
}

function renderCard(s: SiteInfo, cs?: Row[]) {
  const elev =
    s.elev_min == null
      ? "not reported"
      : s.elev_min === s.elev_max
        ? `${num(s.elev_min, 0)} m (as reported by the study)`
        : `${num(s.elev_min, 0)}–${num(s.elev_max, 0)} m (as reported by the study)`;
  el("sg-card").innerHTML = `<h3>${esc(siteName(s))}</h3>
  <dl>
    <dt>Study</dt><dd>${esc(s.source.toUpperCase())} · <code>${esc(s.dataset_id)}</code></dd>
    <dt>Source terms</dt><dd>${esc(credit(s).source_terms)} ${credit(s).label_reference ? '<a href="' + esc(credit(s).label_reference) + '">Read licence</a>' : " · Check original version"}</dd>
${credit(s).field_caution ? '<dt>Study limitation</dt><dd role="note"><strong>' + esc(credit(s).field_caution) + "</strong></dd>" : ""}
<dt>Study credit</dt><dd id="sg-credit">${esc(citation(s))}</dd>${credit(s).provider_terms || credit(s).provider_disclaimer ? "<dt>Provider conditions</dt><dd><details><summary>Terms and disclaimer</summary>" + esc(credit(s).provider_terms) + " " + esc(credit(s).provider_disclaimer) + "</details></dd>" : ""}
<dt>Weather</dt><dd>${esc(weather)}</dd>
    <dt>Additional fields</dt><dd>See provider notices for ERA5-Land hourly inputs, GMTED2010, climate classifications and Copernicus attribution.</dd>
    <dt>Grid point</dt><dd>${num(s.latitude, 4)}°, ${num(s.longitude, 4)}°</dd>
    <dt>Altitude</dt><dd>${elev}</dd>
    <dt>Crops</dt><dd>${esc(s.crops.join(", ") || "not reported")}</dd>
    <dt>Seasons</dt><dd>${cs ? seasonSummary(cs) || "no accepted trial windows" : "loading…"}</dd>
    <dt>Years observed</dt><dd>${s.years} (${s.first ?? "—"}–${s.last ?? "—"}); ${s.years_wx} with seasonal weather</dd>
    <dt>Treatments</dt><dd>${s.treatments}</dd>
    <dt>Rows</dt><dd>${s.n_rows.toLocaleString()} observations across all dates</dd>
    <dt>Accepted weather windows</dt><dd>${s.n_accepted} rows, including ${s.n_zero} recorded zero yields and ${s.n_missing} missing yields</dd>
  </dl>`;
}

// ---------- step 3: baseline ----------
let lastBaseline: [Row[], Row[], Row[]] | null = null;

function renderBaseline(monthly: Row[], annual: Row[], seasons: Row[]) {
  lastBaseline = [monthly, annual, seasons];
  // Rain and temperature side by side when there is room (two columns).
  const full = Math.max(300, el("sg-monthly").clientWidth);
  const width = full >= 640 ? Math.floor((full - 24) / 2) : full;
  // Months covered by at least half the trial seasons
  const share = new Array(12).fill(0);
  for (const s of seasons) {
    const a = new Date(s.planting as number);
    const b = new Date(s.harvest as number);
    const seen = new Set<number>();
    for (let d = new Date(a); d <= b; d.setUTCDate(d.getUTCDate() + 7))
      seen.add(d.getUTCMonth());
    seen.add(b.getUTCMonth());
    for (const m of seen) share[m] += 1 / seasons.length;
  }
  const season = share
    .map((v, i) => ({ mon: i + 1, on: v >= 0.5 }))
    .filter((d) => d.on);
  const shade = Plot.barX(season, {
    x1: (d: { mon: number }) => d.mon - 0.5,
    x2: (d: { mon: number }) => d.mon + 0.5,
    fill: css("--cdh-blue-50"),
  });
  const xMonths = {
    domain: [0.5, 12.5],
    ticks: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
    tickFormat: (m: number) => MONTHS[m - 1],
    label: null,
  };
  const rain = Plot.plot({
    width,
    height: 220,
    marginLeft: 48,
    style: { fontSize: "12px", fontFamily: "inherit" },
    x: xMonths,
    y: { label: "↑ Rain (mm/month)", grid: true },
    marks: [
      shade,
      Plot.rectY(monthly, {
        x1: (d: Row) => (d.mon as number) - 0.38,
        x2: (d: Row) => (d.mon as number) + 0.38,
        y: "rain_mm",
        fill: css("--chart-3"),
        tip: true,
        title: (d: Row) =>
          `${MONTHS[(d.mon as number) - 1]}: ${num(d.rain_mm, 0)} mm (${d.rain_years} complete years)`,
      }),
      Plot.ruleY([0]),
    ],
  });
  const temp = Plot.plot({
    width,
    height: 220,
    marginLeft: 48,
    style: { fontSize: "12px", fontFamily: "inherit" },
    x: xMonths,
    y: { label: "↑ Temperature (°C)", grid: true },
    marks: [
      shade,
      Plot.areaY(monthly, {
        x: "mon",
        y1: "tmin_c",
        y2: "tmax_c",
        fill: css("--chart-2"),
        fillOpacity: 0.15,
      }),
      Plot.line(monthly, {
        x: "mon",
        y: "tmax_c",
        stroke: css("--chart-6"),
        strokeWidth: 2,
      }),
      Plot.line(monthly, {
        x: "mon",
        y: "tmin_c",
        stroke: css("--chart-3"),
        strokeWidth: 2,
      }),
      Plot.text(monthly.slice(-1), {
        x: "mon",
        y: "tmax_c",
        text: () => "Tmax",
        dx: 6,
        textAnchor: "start",
        fill: css("--chart-6"),
      }),
      Plot.text(monthly.slice(-1), {
        x: "mon",
        y: "tmin_c",
        text: () => "Tmin",
        dx: 6,
        textAnchor: "start",
        fill: css("--chart-3"),
      }),
      Plot.tip(
        monthly,
        Plot.pointerX({
          x: "mon",
          y: "tmax_c",
          title: (d: Row) =>
            `${MONTHS[(d.mon as number) - 1]}: Tmax ${num(d.tmax_c)} °C, Tmin ${num(d.tmin_c)} °C`,
        }),
      ),
    ],
  });
  el("sg-monthly").replaceChildren(rain, temp);
  const inSeason = new Set(season.map((d) => d.mon));
  setExport("sg-monthly", {
    ...exportFor(
      site,
      `Monthly climate, ${period().text}`,
      `monthly-climate-${period().key}`,
    ),
    rows: monthly.map((m) => ({
      month: MONTHS[(m.mon as number) - 1],
      rain_mm: m.rain_mm,
      rain_complete_years: m.rain_years,
      tmax_c: m.tmax_c,
      tmin_c: m.tmin_c,
      trial_season_month: inSeason.has(m.mon as number),
    })),
  });

  const trialYears = new Set(
    seasons.map((s) => new Date(s.planting as number).getUTCFullYear()),
  );
  const base = annual.filter(
    (a) => (a.yr as number) >= period().from && (a.yr as number) <= period().to,
  );
  const mean = (k: string) => {
    const v = base.map((a) => a[k] as number).filter(Number.isFinite);
    return v.length === period().years
      ? v.reduce((x, y) => x + y, 0) / v.length
      : Number.NaN;
  };
  const rainMean = mean("rain_mm");
  const yrs = annual.filter((a) => (a.yr as number) >= 1981);
  const lastYr = Math.max(...yrs.map((a) => a.yr as number));
  // Totals, or each year's difference from the reference-period mean.
  const diff = el<HTMLSelectElement>("sg-annual-type").value === "diff";
  const yOf = (d: Row) =>
    typeof d.rain_mm === "number"
      ? d.rain_mm - (diff ? rainMean : 0)
      : Number.NaN;
  const signed = (v: number) => `${v > 0 ? "+" : ""}${num(v, 0)}`;
  el("sg-annual").replaceChildren(
    Plot.plot({
      width: full,
      height: 200,
      marginLeft: 48,
      marginRight: 84,
      style: { fontSize: "12px", fontFamily: "inherit" },
      x: { label: null, tickFormat: "d", interval: 1, ticks: 10 },
      y: diff
        ? {
            label: `↑ Annual rain minus ${period().text} mean (mm)`,
            grid: true,
            tickFormat: (v: number) => signed(v),
          }
        : { label: "↑ Annual rain (mm)", grid: true },
      marks: [
        Plot.rectX([{ a: period().from - 0.5, b: period().to + 0.5 }], {
          x1: "a",
          x2: "b",
          fill: css("--cdh-blue-50"),
        }),
        Plot.barY(yrs, {
          x: "yr",
          y: yOf,
          fill: (d: Row) =>
            trialYears.has(d.yr as number)
              ? css("--chart-1")
              : css("--chart-other"),
          tip: true,
          title: (d: Row) =>
            `${d.yr}: ${num(d.rain_mm, 0)} mm, ${signed(yOf(d) - (diff ? 0 : rainMean))} mm vs the ${period().text} mean${trialYears.has(d.yr as number) ? " (trial season planted)" : ""}`,
        }),
        Plot.ruleY([diff ? 0 : rainMean], {
          stroke: css("--grey-7"),
          strokeDasharray: "5 4",
        }),
        // Label in the right margin, at the end of the dashed line.
        Plot.text([rainMean], {
          x: lastYr,
          y: (d: number) => (diff ? 0 : d),
          dx: 14,
          textAnchor: "start",
          lineWidth: 6,
          text: (d: number) => `${period().text} mean ${num(d, 0)} mm`,
          fill: css("--grey-7"),
          clip: false,
        }),
      ],
    }),
  );
  setExport("sg-annual", {
    ...exportFor(site, "Annual rainfall", "annual-rainfall"),
    rows: yrs.map((a) => ({
      year: a.yr,
      rain_mm: a.rain_mm,
      trial_season_planted: trialYears.has(a.yr as number),
      [`mean_${period().from}_${period().to}_mm`]: rainMean,
      difference_from_mean_mm:
        typeof a.rain_mm === "number" && Number.isFinite(rainMean)
          ? a.rain_mm - rainMean
          : null,
    })),
  });
  if (
    !Number.isFinite(rainMean)
    || monthly.some((m) => !Number.isFinite(m.tmax_c))
  ) {
    el("sg-baseline-text").textContent =
      "Some weather is missing. Annual rainfall differences require all 30 reference years. Blank values indicate unavailable measurements.";
    return;
  }
  const annualRain = rainMean;
  const wettest = [...monthly].sort(
    (a, b) => (b.rain_mm as number) - (a.rain_mm as number),
  )[0];
  const hottest = [...monthly].sort(
    (a, b) => (b.tmax_c as number) - (a.tmax_c as number),
  )[0];
  el("sg-baseline-text").textContent =
    `In ${period().text} this grid cell averaged ${num(annualRain, 0)} mm of rain a year, wettest in ${MONTHS[(wettest.mon as number) - 1]} (${num(wettest.rain_mm, 0)} mm). Daytime highs peaked in ${MONTHS[(hottest.mon as number) - 1]} at ${num(hottest.tmax_c)} °C. Shaded months are when most trial seasons were in the ground.`;
}

// ---------- step 4: season weather ----------
// The three variable pickers share one list (./variables). Each chart builds
// its own table from it, and the "Reproduce" code prints the same SQL.
let summary: Row[] = [];
const shown = (task: Promise<void>) =>
  task.catch((error) =>
    status(`Could not draw this chart: ${(error as Error).message}`),
  );
// Step 5's crop and yield part (declared here: the pickers' hint reads it).
let yieldSel: { crop: string | null; part: string | null } = {
  crop: null,
  part: null,
};
// GDD base and hot-day suggestions for the crop in view (step 5's crop, else
// the site's).
const hint = (d: { id: string }) => {
  const crops = yieldSel.crop ? [yieldSel.crop] : (site?.crops ?? []);
  if (d.id === "gdd") return gddHint(crops);
  if (d.id === "hot_days") return heatHint(crops);
  return null;
};
const pick4 = picker(
  el("sg-pick-season"),
  "v4",
  "Show",
  () => {
    renderCode();
    shown(renderSeasons());
  },
  "rain",
  hint,
);
const pickC = picker(
  el("sg-pick-through"),
  "vc",
  "Show",
  () => shown(renderCumulative()),
  "rain",
  hint,
);
const pickC2 = picker(
  el("sg-pick-through2"),
  "vc2",
  "Second",
  () => shown(renderCumulative()),
  "tmax",
  hint,
);
const pick5 = picker(
  el("sg-pick-yield"),
  "v5",
  "Weather below",
  () => {
    renderCode();
    shown(renderOutcomes());
  },
  "rain",
  hint,
);
const digitsFor = (unit: string) => (unit === "°C" ? 1 : 0);
const quantile = (a: number[], p: number) => {
  const i = (a.length - 1) * p;
  const lo = Math.floor(i);
  return a[lo] + (a[Math.ceil(i)] - a[lo]) * (i - lo);
};
/** Extra SQL (variable tables) the step 4 and step 5 code blocks print. */
function varSteps(which: "season" | "yield") {
  const { def, t } = (which === "season" ? pick4 : pick5).get();
  const table = which === "season" ? "season_var" : "yield_var";
  return [
    { sql: varSql(def, t, table), table },
    {
      sql: vsNormalSql(def, table, `${table}_vs_normal`),
      table: `${table}_vs_normal`,
    },
  ];
}

// Some trials share a planting date across multiple harvest windows.
const windowKey = (r: Row) => `${iso(r.planting)}/${iso(r.harvest)}`;
function seasonLabel(row: Row) {
  const shared = summary.some(
    (other) => other.planting === row.planting && other.harvest !== row.harvest,
  );
  return shared ? windowKey(row) : iso(row.planting);
}

let seasonRun = 0;
async function renderSeasons() {
  if (!summary.length) return;
  const my = ++seasonRun;
  const { def, t } = pick4.get();
  for (const s of varSteps("season")) await conn.query(s.sql);
  const vals = await rows("SELECT * FROM season_var");
  if (my !== seasonRun) return;
  const label = def.label(t);
  const unit = def.unit;
  const digits = digitsFor(unit);
  const label4 = seasonLabel;
  const ref = vals.filter((r) => r.kind === "reference" && r.complete);
  const trial = vals.filter((r) => r.kind === "trial" && r.complete);
  const order = summary.map(seasonLabel);
  const width = Math.max(320, el("sg-seasons-chart").clientWidth);
  const all = [...ref, ...trial].map((r) => r.value as number);
  const top = Math.max(0, ...all);
  const note = el("sg-seasons-note");
  note.textContent = "";
  if (!all.length || (isCount(def) && top === 0)) {
    el("sg-seasons-chart").replaceChildren();
    setExport("sg-seasons-chart", null);
    note.textContent = !all.length
      ? "No complete windows for this measure."
      : `No trial or reference season here had any: ${label}.${def.threshold ? " Try a lower threshold." : ""}`;
    return;
  }
  // Counts that are mostly zero cannot be read as boxes: size dots by how
  // many reference seasons had each count instead.
  const zeros =
    isCount(def) && ref.filter((r) => r.value === 0).length >= 0.3 * ref.length;
  const refMark = zeros
    ? Plot.dot(
        ref,
        Plot.group(
          { r: "count" },
          { x: label4, y: "value", fill: css("--grey-5"), fillOpacity: 0.6 },
        ),
      )
    : Plot.boxY(ref, {
        x: label4,
        y: "value",
        fill: css("--cdh-blue-150"),
        stroke: css("--grey-5"),
        r: 1.5,
      });
  // One hover tip per season: the trial value and its reference spread.
  const f = (x: number) => `${num(x, digits)} ${unit}`;
  const tips = order.map((season) => {
    const v = ref
      .filter((r) => label4(r) === season)
      .map((r) => r.value as number)
      .filter(Number.isFinite)
      .sort((a, b) => a - b);
    const tr = trial.find((r) => label4(r) === season);
    const zeroN = v.filter((x) => x === 0).length;
    // Percentile rank among the reference seasons; ties count half, so a
    // zero among many zeros sits mid-way rather than at the bottom.
    const x = tr ? (tr.value as number) : Number.NaN;
    const rank =
      tr && v.length
        ? (100
            * (v.filter((y) => y < x).length
              + v.filter((y) => y === x).length / 2))
          / v.length
        : null;
    return {
      season,
      y: tr ? (tr.value as number) : quantile(v, 0.5),
      rank,
      text: [
        tr
          ? `Planted ${iso(tr.planting)}, harvested ${iso(tr.harvest)}\nThis season: ${f(tr.value as number)}${rank != null ? ` (percentile ${num(rank, 0)})` : ""}`
          : `Planted ${season}: this season has missing days`,
        v.length
          ? `${period().text}, ${v.length} seasons: median ${f(quantile(v, 0.5))}; middle half ${num(quantile(v, 0.25), digits)}–${num(quantile(v, 0.75), digits)}; range ${num(v[0], digits)}–${num(v.at(-1) as number, digits)}${isCount(def) ? `; ${zeroN} with none` : ""}`
          : "No complete reference seasons",
      ].join("\n"),
    };
  });
  const type = el<HTMLSelectElement>("sg-seasons-type").value;
  const xAxis = {
    domain: order,
    label: "Planting date / harvest when shared",
    labelOffset: 72,
    tickRotate: -35,
  };
  const yAxis = {
    label: `↑ ${label} (${unit})`,
    grid: true,
    ...(isCount(def)
      ? { tickFormat: "d", ...(top < 5 ? { domain: [0, 5] } : {}) }
      : {}),
  };
  const frame = {
    width,
    height: 300,
    marginLeft: 52,
    marginBottom: 78,
    style: { fontSize: "12px", fontFamily: "inherit" },
  };
  const diamond = (o: Record<string, unknown>) =>
    Plot.dot(trial, {
      ...o,
      y: "value",
      r: 6,
      symbol: "diamond",
      fill: css("--chart-2"),
      stroke: css("--surface"),
    });
  let chart: SVGSVGElement | HTMLElement;
  if (type === "dots") {
    // Every reference season as its own dot. Seasons sit at whole numbers on
    // x; dots with near-equal values are spread sideways so each stays
    // visible (about one dot width apart, within the season's column).
    note.textContent =
      "Grey dots: each complete reference season; orange diamond: the trial season.";
    const at = new Map(order.map((season, i) => [season, i]));
    const ys = ref.map((r) => r.value as number).filter(Number.isFinite);
    const bin = (Math.max(0, ...ys) - Math.min(0, ...ys)) / 45 || 1;
    const perSeason = (width - 72) / Math.max(1, order.length);
    const gap = 6 / perSeason;
    const spread: { x: number; v: number }[] = [];
    for (const season of order) {
      const seen = new Map<number, number>();
      for (const r of ref.filter((x) => label4(x) === season)) {
        const v = r.value as number;
        const k = seen.get(Math.round(v / bin)) ?? 0;
        seen.set(Math.round(v / bin), k + 1);
        const off = (k % 2 ? -1 : 1) * Math.ceil(k / 2) * gap;
        spread.push({
          x: (at.get(season) as number) + Math.max(-0.42, Math.min(0.42, off)),
          v,
        });
      }
    }
    chart = Plot.plot({
      ...frame,
      x: {
        ...xAxis,
        domain: [-0.5, order.length - 0.5],
        ticks: order.map((_, i) => i),
        tickFormat: (i: number) => order[i] ?? "",
        labelAnchor: "center",
        labelArrow: false,
      },
      y: yAxis,
      marks: [
        Plot.dot(spread, {
          x: "x",
          y: "v",
          r: 2.5,
          fill: css("--grey-5"),
          fillOpacity: 0.7,
        }),
        diamond({ x: (r: Row) => at.get(label4(r)) }),
        Plot.tip(
          tips,
          Plot.pointerX({
            x: (d: { season: string }) => at.get(d.season),
            y: "y",
            title: "text",
          }),
        ),
      ],
    });
  } else if (type === "rank") {
    const ranked = tips.filter((d) => d.rank != null);
    note.textContent = `Bar height: where the trial season falls among the same calendar window in each ${period().text} year (0 = lowest, 100 = highest; ties count half). Dashed lines: lowest and highest 20%.${ranked.length < tips.length ? " Seasons with missing days have no bar." : ""}`;
    chart = Plot.plot({
      ...frame,
      marginRight: 92,
      x: xAxis,
      y: {
        label: `↑ Percentile among ${period().text} seasons`,
        domain: [0, 100],
        ticks: [0, 20, 50, 80, 100],
        grid: true,
      },
      marks: [
        Plot.barY(ranked, {
          x: "season",
          y: "rank",
          fill: css("--chart-2"),
          fillOpacity: 0.85,
        }),
        Plot.ruleY([20, 80], {
          stroke: css("--grey-6"),
          strokeDasharray: "4 4",
        }),
        Plot.ruleY([0]),
        Plot.text(
          [
            { y: 90, t: "Highest 20%" },
            { y: 10, t: "Lowest 20%" },
          ],
          {
            x: () => order.at(-1),
            y: "y",
            text: "t",
            dx: 22,
            textAnchor: "start",
            fill: css("--grey-6"),
            clip: false,
          },
        ),
        Plot.tip(
          ranked,
          Plot.pointerX({ x: "season", y: "rank", title: "text" }),
        ),
      ],
    });
  } else {
    if (zeros)
      note.textContent =
        "Grey dots: reference seasons, sized by how many had that count (hover a season for the numbers).";
    chart = Plot.plot({
      ...frame,
      x: xAxis,
      y: yAxis,
      r: { range: [2, 11], domain: [1, 30] },
      marks: [
        refMark,
        diamond({ x: label4 }),
        Plot.tip(tips, Plot.pointerX({ x: "season", y: "y", title: "text" })),
      ],
    });
  }
  el("sg-seasons-chart").replaceChildren(chart);
  setExport("sg-seasons-chart", {
    ...exportFor(
      site,
      `${label}: trial seasons and the same windows in ${period().text}`,
      `season-${def.id}${def.threshold ? `-${t}` : ""}`,
    ),
    rows: vals.map((r) => ({
      variable: label,
      unit,
      trial_planting: iso(r.planting),
      trial_harvest: iso(r.harvest),
      kind: r.kind,
      year: r.yr,
      complete: r.complete,
      value: r.complete ? r.value : null,
      percentile_among_reference:
        r.kind === "trial"
          ? tips.find((d) => d.season === seasonLabel(r))?.rank
          : null,
    })),
  });
}

function renderSeasonTable() {
  const pctile = (p: unknown) =>
    typeof p === "number"
      ? `${Math.round(p)}${["th", "st", "nd", "rd"][Math.round(p) % 10 > 3 || [11, 12, 13].includes(Math.round(p) % 100) ? 0 : Math.round(p) % 10]}`
      : "—";
  const word = (p: unknown) =>
    typeof p !== "number"
      ? ""
      : p < 20
        ? "dry"
        : p > 80
          ? "wet"
          : "near normal";
  el("sg-season-table").innerHTML =
    `<table><thead><tr><th>Planted</th><th>Harvested</th><th class="n">Rain total (mm)</th><th class="n">Rain, ${period().text} mean</th><th class="n">Rank</th><th></th><th class="n">Season avg. Tmax (°C)</th><th class="n">Tmax, ${period().text} mean</th><th class="n">Days Tmax ≥ 35 °C</th><th class="n">Reference seasons</th></tr></thead><tbody>${summary
      .map(
        (s) => `<tr><td>${iso(s.planting)}</td><td>${iso(s.harvest)}</td>
      <td class="n">${num(s.rain_mm, 0)}</td><td class="n">${num(s.ref_rain_mm, 0)}</td>
      <td class="n">${pctile(s.rain_percentile)}</td><td>${word(s.rain_percentile)}</td>
      <td class="n">${num(s.tmax_c)}</td><td class="n">${num(s.ref_tmax_c)}</td>
      <td class="n">${num(s.days_35c, 0)}</td><td class="n">${s.ref_seasons_rain}/${s.ref_seasons_temp}</td></tr>`,
      )
      .join("")}</tbody></table>`;
  const sel = el<HTMLSelectElement>("sg-season");
  if (sel.options.length !== summary.length) {
    sel.replaceChildren(
      ...summary.map(
        (s) =>
          new Option(`${iso(s.planting)} → ${iso(s.harvest)}`, seasonLabel(s)),
      ),
    );
    const dry = [...summary]
      .filter((s) => typeof s.rain_percentile === "number")
      .sort(
        (a, b) => (a.rain_percentile as number) - (b.rain_percentile as number),
      )[0];
    if (dry) sel.value = seasonLabel(dry);
  }
  renderSeasonChecks();
}

// Extra trial seasons overlaid on the one-season chart (URL `vcs`).
const MAX_EXTRA = 4;
const EXTRA_COLORS = ["--chart-3", "--chart-4", "--chart-5", "--chart-6"];
let extraSeasons = (new URLSearchParams(location.search).get("vcs") ?? "")
  .split(",")
  .filter(Boolean);

function renderSeasonChecks() {
  const primary = el<HTMLSelectElement>("sg-season").value;
  const all = summary.map(seasonLabel);
  extraSeasons = extraSeasons
    .filter((p) => all.includes(p) && p !== primary)
    .slice(0, MAX_EXTRA);
  const full = extraSeasons.length >= MAX_EXTRA;
  el("sg-season-checks").replaceChildren(
    ...summary.map((s) => {
      const p = seasonLabel(s);
      const box = document.createElement("input");
      box.type = "checkbox";
      box.value = p;
      box.checked = extraSeasons.includes(p);
      box.disabled = p === primary || (!box.checked && full);
      box.addEventListener("change", () => {
        extraSeasons = box.checked
          ? [...extraSeasons, p]
          : extraSeasons.filter((x) => x !== p);
        const q = new URLSearchParams(location.search);
        if (extraSeasons.length) q.set("vcs", extraSeasons.join(","));
        else q.delete("vcs");
        history.replaceState(null, "", `${location.pathname}?${q}`);
        renderSeasonChecks();
        shown(renderCumulative());
      });
      const lab = document.createElement("label");
      lab.append(box, `${iso(s.planting)} → ${iso(s.harvest)}`);
      return lab;
    }),
  );
  if (extraSeasons.length)
    el<HTMLDetailsElement>("sg-more-seasons").open = true;
}

// "Weather through one season": totals and counts accumulate from planting,
// temperatures are a 7-day trailing mean, maxima and spells are "so far".
type Band = { day: number; lo: number; mid: number; hi: number };
type Curves = { trial: number[]; band: Band[]; refs: number };

/** One trial season's through-the-season line; [] when it has missing days.
 *  Needs `table` from varSql for the same variable. */
async function trialCurve(def: VarDef, t: number, s: Row, table: string) {
  const pick = iso(s.planting);
  const harvest = iso(s.harvest);
  const ok = await rows(
    `SELECT 1 FROM ${table} WHERE complete AND kind = 'trial' AND planting = DATE '${pick}' AND harvest = DATE '${harvest}'`,
  );
  if (!ok.length) return [];
  const daily = await rows(daySql(def, t, pick, harvest));
  return trace(
    def,
    daily.filter((d) => d.kind === "trial").map((d) => d.x as number),
  );
}

async function seasonCurves(
  def: VarDef,
  t: number,
  s: Row,
  table: string,
  byDay = false,
): Promise<Curves> {
  const pick = iso(s.planting);
  const harvest = iso(s.harvest);
  await conn.query(varSql(def, t, table));
  const ok = await rows(
    `SELECT kind, yr FROM ${table} WHERE complete AND planting = DATE '${pick}' AND harvest = DATE '${harvest}'`,
  );
  const daily = await rows(daySql(def, t, pick, harvest));
  const complete = new Set(ok.map((r) => `${r.kind}:${r.yr}`));
  const raw = new Map<string, number[]>();
  for (const d of daily) {
    const k = `${d.kind}:${d.yr}`;
    if (!complete.has(k)) continue;
    const c = raw.get(k) ?? [];
    c.push(d.x as number);
    raw.set(k, c);
  }
  // Day by day: the raw daily values, and the reference mean for each day
  // (a median of daily rain is mostly 0).
  const curves = new Map(
    [...raw].map(([k, v]) => [k, byDay ? v : trace(def, v)]),
  );
  const trial =
    curves.get(`trial:${new Date(s.planting as number).getUTCFullYear()}`)
    ?? [];
  const refs = [...curves]
    .filter(([k]) => k.startsWith("reference"))
    .map(([, c]) => c);
  const days = Math.max(trial.length, ...refs.map((c) => c.length));
  const band = Array.from({ length: days }, (_, i) => {
    const v = refs
      .map((c) => c[i])
      .filter(Number.isFinite)
      .sort((a, b) => a - b);
    return {
      day: i,
      lo: quantile(v, 0.1),
      mid: byDay ? v.reduce((x, y) => x + y, 0) / v.length : quantile(v, 0.5),
      hi: quantile(v, 0.9),
    };
  });
  return { trial, band, refs: refs.length };
}

/** y range a curve chart shows: from 0 for totals and counts; 0–1 for a
 *  count's yes/no days. */
function curveDomain(def: VarDef, c: Curves, byDay = false): [number, number] {
  if (byDay && isCount(def)) return [0, 1];
  const vals = [...c.band.flatMap((b) => [b.lo, b.hi]), ...c.trial].filter(
    Number.isFinite,
  );
  const fromZero = def.agg !== "avg" && def.agg !== "max";
  let lo = fromZero ? 0 : Math.min(...vals);
  let hi = Math.max(fromZero ? 0 : -Infinity, ...vals);
  if (isCount(def) && hi < 5) hi = 5;
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return [0, 1];
  if (hi === lo) {
    lo -= 1;
    hi += 1;
  }
  return [lo, hi];
}

/** Round tick values over [lo, hi], about `n` of them. */
function niceTicks(lo: number, hi: number, n = 5) {
  const raw = (hi - lo) / n;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step =
    [1, 2, 2.5, 5, 10].map((m) => m * mag).find((x) => x >= raw) ?? 10 * mag;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step)
    out.push(Number(v.toFixed(10)));
  return out;
}

async function renderCumulative() {
  const my = ++cumulativeRun;
  const pick = el<HTMLSelectElement>("sg-season").value;
  const s = summary.find((x) => seasonLabel(x) === pick);
  if (!s) return;
  // Day by day shows one season: no other seasons, and a second variable
  // goes below rather than on a second axis.
  const byDay = el<HTMLSelectElement>("sg-through-type").value === "daily";
  const layoutSel = el<HTMLSelectElement>("sg-through-layout");
  for (const o of layoutSel.options)
    if (o.value === "overlay") o.disabled = byDay;
  if (byDay && layoutSel.value === "overlay") layoutSel.value = "stacked";
  const layout = layoutSel.value;
  el("sg-pick-through2").hidden = layout === "none";
  el("sg-more-seasons").hidden = byDay;
  const { def, t } = pickC.get();
  const second = layout === "none" ? null : pickC2.get();
  const a = await seasonCurves(def, t, s, "through_var", byDay);
  const b = second
    ? await seasonCurves(second.def, second.t, s, "through_var2", byDay)
    : null;
  // Other trial seasons: the first variable always, the second only when
  // stacked (overlaid, the chart would hold too many lines).
  const extras: { season: string; color: string; a: number[]; b: number[] }[] =
    [];
  for (const [i, p] of (byDay ? [] : extraSeasons).entries()) {
    const x = summary.find((r) => seasonLabel(r) === p);
    if (!x || p === pick) continue;
    extras.push({
      season: `${iso(x.planting)} → ${iso(x.harvest)}`,
      color: css(EXTRA_COLORS[i % EXTRA_COLORS.length]),
      a: await trialCurve(def, t, x, "through_var"),
      b:
        second && layout === "stacked"
          ? await trialCurve(second.def, second.t, x, "through_var2")
          : [],
    });
  }
  if (my !== cumulativeRun) return;
  const name = `${iso(s.planting)} → ${iso(s.harvest)}`;
  const width = Math.max(320, el("sg-cumulative").clientWidth);
  // Counts day by day are yes/no days; their dashed line is the share of
  // reference seasons in which that day counted.
  const yesNo = (d: VarDef) => byDay && isCount(d);
  const bars = (d: VarDef) => byDay && d.agg !== "avg" && d.agg !== "max";
  const name0 = (d: VarDef, tt: number) => {
    if (!byDay) return d.trace(tt);
    if (yesNo(d)) {
      const base = d.label(tt).replace(/^Longest run of /, "");
      return `${base.charAt(0).toUpperCase()}${base.slice(1)} (1 = yes)`;
    }
    if (d.agg === "max") return "Daily Tmax";
    const bare = d.trace(tt).replace(/(, 7-day mean| since planting)$/, "");
    return d.agg === "sum" ? `${bare} each day` : bare;
  };
  const label = (d: VarDef, tt: number) =>
    yesNo(d) ? name0(d, tt) : `${name0(d, tt)} (${d.unit})`;
  const fmt = (d: VarDef, v: number) =>
    yesNo(d)
      ? v === 1
        ? "yes"
        : v === 0
          ? "no"
          : "—"
      : `${num(v, digitsFor(d.unit))} ${d.unit}`;
  const typical = (d: VarDef, c: Curves, i: number) =>
    !byDay
      ? `typical ${fmt(d, c.band[i]?.mid)}${d === def ? ` (10–90%: ${num(c.band[i]?.lo, digitsFor(d.unit))}–${num(c.band[i]?.hi, digitsFor(d.unit))})` : ""}`
      : yesNo(d)
        ? `${num(100 * c.band[i]?.mid, 0)}% of ${period().text} seasons`
        : `${period().text} mean ${fmt(d, c.band[i]?.mid)}`;
  const [lo1, hi1] = curveDomain(def, a, byDay);
  const days = Math.max(
    a.band.length,
    b?.band.length ?? 0,
    ...extras.map((e) => Math.max(e.a.length, e.b.length)),
  );
  const xDomain: [number, number] = [0, Math.max(1, days - 1)];
  const tipTitle = (i: number) =>
    [
      `Day ${i}: ${name}`,
      `${name0(def, t)}: ${fmt(def, a.trial[i])}; ${typical(def, a, i)}`,
      b && second
        ? `${name0(second.def, second.t)}: ${fmt(second.def, b.trial[i])}; ${typical(second.def, b, i)}`
        : "",
      ...extras.map(
        (e) =>
          `${e.season}: ${fmt(def, e.a[i])}${e.b.length && second ? `; ${fmt(second.def, e.b[i])}` : ""}`,
      ),
    ]
      .filter(Boolean)
      .join("\n");
  const curveMarks = (
    c: Curves,
    color: string,
    d: VarDef,
    map: (v: number) => number = (v) => v,
    withBand = true,
  ) => [
    ...(withBand && !yesNo(d)
      ? [
          Plot.areaY(c.band, {
            x: "day",
            y1: (d: Band) => map(d.lo),
            y2: (d: Band) => map(d.hi),
            fill: css("--cdh-blue-150"),
            fillOpacity: 0.7,
          }),
        ]
      : []),
    Plot.line(c.band, {
      x: "day",
      y: (d: Band) => map(d.mid),
      stroke: withBand ? css("--grey-5") : color,
      strokeDasharray: "5 4",
    }),
    bars(d)
      ? Plot.rectY(
          c.trial.map((v, i) => ({ day: i, v: map(v) })),
          {
            x1: (p: { day: number }) => p.day - 0.4,
            x2: (p: { day: number }) => p.day + 0.4,
            y: "v",
            fill: color,
          },
        )
      : Plot.line(
          c.trial.map((v, i) => ({ day: i, v: map(v) })),
          {
            x: "day",
            y: "v",
            stroke: color,
            strokeWidth: byDay ? 1.5 : withBand ? 3 : 2,
          },
        ),
  ];
  const extraLines = (pick: (e: (typeof extras)[number]) => number[]) =>
    extras.map((e) =>
      Plot.line(
        pick(e).map((v, i) => ({ day: i, v })),
        { x: "day", y: "v", stroke: e.color, strokeWidth: 1.5 },
      ),
    );
  // Band and median under the extra seasons, the chosen season on top.
  // Day-by-day bars go under the dashed mean so it stays readable.
  const layered = (c: Curves, d: VarDef, lines: Plot.Markish[]) => {
    const m = curveMarks(c, css("--chart-2"), d);
    const last = m[m.length - 1];
    const under = m.slice(0, -1);
    return bars(d)
      ? [...under.slice(0, -1), last, ...under.slice(-1)]
      : [...under, ...lines, last];
  };
  const endLabel = (
    c: Curves,
    text: string,
    color: string,
    map = (v: number) => v,
  ) =>
    Plot.text(
      c.trial.length && !byDay
        ? [{ day: c.trial.length - 1, v: map(c.trial.at(-1) as number) }]
        : [],
      {
        x: "day",
        y: "v",
        text: () => text,
        dx: -6,
        dy: -10,
        textAnchor: "end",
        fill: color,
        fontWeight: 600,
      },
    );
  const tipMark = (y: (d: Band) => number) =>
    Plot.tip(
      a.band,
      Plot.pointerX({ x: "day", y, title: (d: Band) => tipTitle(d.day) }),
    );
  const yOpts = (d: VarDef, domain: [number, number]) => ({
    label: `↑ ${label(d, d === def ? t : (second?.t ?? 0))}`,
    grid: true,
    domain,
    ...(yesNo(d)
      ? { ticks: [0, 1], tickFormat: (v: number) => (v ? "yes" : "no") }
      : isCount(d)
        ? { tickFormat: "d" }
        : {}),
  });

  // Overlaid: the second variable is rescaled onto the first's axis and read
  // off a right-hand axis in its own units.
  let overlay: Plot.Markish[] = [];
  let rightAxis: Plot.Markish[] = [];
  if (b && second && layout === "overlay") {
    const [lo2, hi2] = curveDomain(second.def, b);
    const to1 = (v: number) => lo1 + ((v - lo2) * (hi1 - lo1)) / (hi2 - lo2);
    const to2 = (v: number) => lo2 + ((v - lo1) * (hi2 - lo2)) / (hi1 - lo1);
    overlay = [
      ...curveMarks(b, css("--chart-1"), second.def, to1, false),
      endLabel(b, second.def.trace(second.t), css("--chart-1"), to1),
    ];
    // An explicit axis turns off Plot's default one, so draw both.
    rightAxis = [
      Plot.axisY({
        anchor: "left",
        label: `↑ ${label(def, t)}`,
        ...(isCount(def) ? { tickFormat: "d" } : {}),
      }),
      Plot.axisY(niceTicks(lo2, hi2).map(to1), {
        anchor: "right",
        label: `${label(second.def, second.t)} ↑`,
        tickFormat: (v: number) => num(to2(v), digitsFor(second.def.unit)),
        color: css("--chart-1"),
      }),
    ];
  }
  const main = Plot.plot({
    width,
    height: 280,
    marginLeft: 52,
    marginRight: rightAxis.length ? 56 : 20,
    style: { fontSize: "12px", fontFamily: "inherit" },
    x: { label: "Days after planting →", domain: xDomain },
    y: yOpts(def, [lo1, hi1]),
    marks: [
      ...layered(
        a,
        def,
        extraLines((e) => e.a),
      ),
      endLabel(a, name, css("--chart-2")),
      Plot.text(a.band.length && !byDay ? [a.band[a.band.length - 1]] : [], {
        x: "day",
        y: "hi",
        text: () => `Highest 10% of ${period().text}`,
        dx: -6,
        dy: -8,
        textAnchor: "end",
        fill: css("--grey-6"),
      }),
      ...overlay,
      ...rightAxis,
      tipMark((d) => d.mid),
    ],
  });
  const charts: (HTMLElement | SVGSVGElement)[] = [main];
  if (b && second && layout === "stacked")
    charts.push(
      Plot.plot({
        width,
        height: 220,
        marginLeft: 52,
        marginRight: 20,
        style: { fontSize: "12px", fontFamily: "inherit" },
        x: { label: "Days after planting →", domain: xDomain },
        y: yOpts(second.def, curveDomain(second.def, b, byDay)),
        marks: [
          ...layered(
            b,
            second.def,
            extraLines((e) => e.b),
          ),
          endLabel(b, name, css("--chart-2")),
          Plot.tip(
            b.band,
            Plot.pointerX({
              x: "day",
              y: "mid",
              title: (d: Band) => tipTitle(d.day),
            }),
          ),
        ],
      }),
    );
  el("sg-cumulative").replaceChildren(...charts);
  // One row per day after planting; the second variable in its own units.
  const series = (d: VarDef, tt: number, c: Curves, out: Row, i: number) => {
    const head = label(d, tt);
    out[`${head}: ${name}`] = c.trial[i];
    if (yesNo(d)) {
      out[`${head}: share of ${period().text} seasons`] = c.band[i]?.mid;
      return;
    }
    out[`${head}: ${period().text} 10th percentile`] = c.band[i]?.lo;
    out[`${head}: ${period().text} ${byDay ? "mean" : "median"}`] =
      c.band[i]?.mid;
    out[`${head}: ${period().text} 90th percentile`] = c.band[i]?.hi;
  };
  setExport("sg-cumulative", {
    ...exportFor(
      site,
      `${name0(def, t)}${second ? ` and ${name0(second.def, second.t)}` : ""}${byDay ? ", day by day," : ""} through the ${name} season`,
      `${byDay ? "daily" : "through-season"}-${iso(s.planting)}-${iso(s.harvest)}-${def.id}${second ? `-${second.def.id}` : ""}`,
    ),
    legend: el("sg-cumulative-legend"),
    rows: Array.from({ length: days }, (_, i) => {
      const out: Row = { day_after_planting: i };
      series(def, t, a, out, i);
      if (b && second) series(second.def, second.t, b, out, i);
      for (const e of extras) {
        out[`${def.trace(t)} (${def.unit}): ${e.season}`] = e.a[i];
        if (second && layout === "stacked")
          out[
            `${second.def.trace(second.t)} (${second.def.unit}): ${e.season}`
          ] = e.b[i];
      }
      return out;
    }),
  });
  const counts = isCount(def);
  const top = Math.max(0, ...a.band.map((x) => x.hi || 0), ...a.trial);
  const notes = [
    !byDay
      ? `Orange line: the ${name} season. Shaded band: 10th–90th percentile of ${a.refs} complete reference seasons with the same calendar window; dashed line: median.`
      : yesNo(def)
        ? `Orange bars: days that counted in the ${name} season. Dashed line: share of the ${a.refs} complete reference seasons with the same calendar window in which that day counted.`
        : `Orange ${bars(def) ? "bars" : "line"}: each day of the ${name} season, not smoothed. Shaded band: 10th–90th percentile of that day's value in ${a.refs} complete reference seasons with the same calendar window; dashed line: their mean.`,
    !byDay && (def.agg === "avg" || second?.def.agg === "avg")
      ? "Temperatures are a 7-day trailing mean."
      : "",
    a.trial.length
      ? ""
      : "This season has missing days for this variable, so only the reference band is shown.",
    counts && top === 0
      ? "None of these seasons had such a day; try a lower threshold."
      : "",
    b && second && layout === "overlay"
      ? `Green: ${second.def.trace(second.t)} for the same season (solid) and its ${period().text} median (dashed), read on the right-hand axis. The two axes are scaled to fit, so where the lines cross means nothing.`
      : "",
    b && second && layout === "stacked"
      ? `Lower chart: ${name0(second.def, second.t)}, same season and reference.`
      : "",
    b && !b.trial.length
      ? "The season has missing days for the second variable."
      : "",
    extras.length
      ? `Other seasons are drawn from their own planting day; the band and median are for the ${name} window only.${extras.some((e) => !e.a.length) ? " Seasons with missing days are left out." : ""}`
      : "",
  ];
  el("sg-cumulative-note").textContent = notes.filter(Boolean).join(" ");
  el("sg-cumulative-legend").innerHTML = extras.length
    ? [
        `<span><i style="background:${css("--chart-2")}"></i>${esc(name)}</span>`,
        ...extras.map(
          (e) =>
            `<span><i style="background:${e.color}"></i>${esc(e.season)}${e.a.length ? "" : e.b.length ? " (missing days in the upper chart)" : " (missing days, not drawn)"}</span>`,
        ),
      ].join("")
    : "";
}

// ---------- step 5: outcomes ----------
let outcomes: Row[] = [];
let treatmentRows: Row[] = [];
let outcomeRun = 0;
// Current crop/yield part, the treatments plotted and the control. Reset
// when the site or the crop changes.
let combo = "";
let control: string | null = null;
let shownTrts: string[] = [];
const MAX_SHOWN = 6;
const comboKey = (r: Row) => `${r.crop ?? "?"} · ${r.yield_part ?? "?"}`;

function yieldSteps() {
  return [
    {
      sql: yieldViewSql(yieldSel.crop, yieldSel.part, control),
      table: "yield_view",
    },
    ...varSteps("yield"),
  ];
}

async function renderOutcomes() {
  if (!outcomes.length) return;
  const my = ++outcomeRun;
  const sel = el<HTMLSelectElement>("sg-crop");
  const combos = [...new Set(outcomes.map(comboKey))];
  if (sel.options.length !== combos.length)
    sel.replaceChildren(...combos.map((c) => new Option(c, c)));
  const pick = sel.value || combos[0];
  const trts = treatmentRows
    .filter((r) => comboKey(r) === pick)
    .sort((a, b) => (b.seasons as number) - (a.seasons as number));
  if (pick !== combo) {
    combo = pick;
    queueMicrotask(() => {
      for (const p of [pick4, pickC, pickC2, pick5]) p.refresh();
    });
    const first = outcomes.find((o) => comboKey(o) === pick);
    yieldSel = {
      crop: (first?.crop as string) ?? null,
      part: (first?.yield_part as string) ?? null,
    };
    // Default control: the treatment the dataset marks as control (most
    // seasons if several); default plot: it plus the 3 longest-running.
    control = (trts.find((r) => r.marked_control)?.treatment as string) ?? null;
    shownTrts = [
      ...(control ? [control] : []),
      ...trts
        .map((r) => r.treatment as string)
        .filter((t) => t !== control)
        .slice(0, control ? 3 : 4),
    ];
  }
  for (const s of yieldSteps()) await conn.query(s.sql);
  const view = await rows("SELECT * FROM yield_view");
  const diffs = await rows("SELECT * FROM yield_var_vs_normal");
  if (my !== outcomeRun) return;
  renderCode();

  const mode = el<HTMLSelectElement>("sg-yview").value;
  const asSel = el<HTMLSelectElement>("sg-yas");
  const vsControl = mode !== "yield";
  if (vsControl && !control) {
    el<HTMLSelectElement>("sg-yview").value = "yield";
    status("Pick a control treatment in the table first.");
    return renderOutcomes();
  }
  asSel.disabled = vsControl;
  const trendable = new Set(
    view.filter((r) => r.trend_fitted).map((r) => r.treatment as string),
  );
  for (const o of asSel.options)
    if (o.value === "detrended" || o.value === "vs_trend")
      o.disabled = !shownTrts.some((t) => trendable.has(t));
  if (asSel.selectedOptions[0]?.disabled) asSel.value = "yield";
  const col = vsControl ? mode : asSel.value;

  const palette = [1, 2, 3, 4, 5, 6].map((i) => css(`--chart-${i}`));
  const others = shownTrts.filter((t) => t !== control);
  const color = (t: string) =>
    t === control
      ? css("--chart-summary")
      : palette[others.indexOf(t) % palette.length];
  const plotted = shownTrts.filter((t) => !(vsControl && t === control));
  const selected = view.filter((r) => plotted.includes(r.treatment as string));
  const data = selected
    .filter((r) => Number.isFinite(r[col]))
    .map((r) => ({ ...r, date: new Date(r.planting as number) }) as Row);
  const unit = col === "vs_control_pct" ? "%" : " kg/ha";
  const signed = (v: number) =>
    `${v > 0 && col !== "yield" && col !== "detrended" ? "+" : ""}${num(v, 0)}${unit}`;
  const yLabel: Record<string, string> = {
    yield: "Yield (kg/ha)",
    detrended: "Detrended yield (kg/ha)",
    vs_mean: "Yield minus the treatment's mean (kg/ha)",
    vs_trend: "Yield minus the treatment's trend (kg/ha)",
    vs_control: `Yield minus ${control} in the same season (kg/ha)`,
    vs_control_pct: `Difference from ${control} in the same season (%)`,
  };
  const allDates = outcomes
    .filter((o) => comboKey(o) === pick)
    .map((o) => o.planting as number);
  const cropWindows = new Set(view.map(windowKey));
  const multiple = new Set(view.map((r) => r.planting)).size < cropWindows.size;
  const xDomain = [
    new Date(Math.min(...allDates) - 2e10),
    new Date(Math.max(...allDates) + 2e10),
  ];
  const zeroLine = col !== "yield" && col !== "detrended";
  const width = Math.max(320, el("sg-outcomes").clientWidth);
  const notes: string[] = [];
  const noTrend = shownTrts.filter((t) => !trendable.has(t));
  if (col === "detrended" || col === "vs_trend") {
    if (noTrend.length)
      notes.push(
        `No trend fitted for ${noTrend.join(", ")}: needs ${MIN_TREND_SEASONS}+ seasons over ${MIN_TREND_YEARS}+ calendar years (pending expert review).`,
      );
    for (const tr of shownTrts.filter((t) => trendable.has(t))) {
      const r = view.find((v) => v.treatment === tr) as Row;
      const kg = (k: string) =>
        `${(r[k] as number) > 0 ? "+" : ""}${num(r[k], 0)}`;
      notes.push(
        `${tr}: trend ${kg("trend_kg_ha_per_year")} kg/ha a year (95% CI ${kg("trend_ci_low")} to ${kg("trend_ci_high")})${r.trend_removed ? ", removed." : `, not clearly different from zero, so ${col === "detrended" ? "measured yield" : "yield minus the mean"} is shown.`}`,
      );
    }
  }
  if (vsControl)
    notes.push(
      `Each point compares a treatment with ${control} with matching planting and harvest dates; seasons without ${control} are left out.${col === "vs_control_pct" ? " Per-season % runs high when the control yield is low; the table's % uses the ratio of mean yields instead." : ""}`,
    );
  if (col === "vs_control_pct") {
    const zero = selected.filter((r) => r.control_yield === 0).length;
    const missing = selected.filter((r) => r.control_yield == null).length;
    notes.push(
      `Percent changes unavailable for ${zero} comparisons with zero control yield and ${missing} without a matching control. Use kg/ha for zero controls.`,
    );
  }
  const anomaly = diffs
    .filter((r) => cropWindows.has(windowKey(r)))
    .filter(
      (s) =>
        typeof s[pick5.get().def.pct ? "difference_pct" : "difference"]
        === "number",
    )
    .map((s) => ({
      planting: new Date(s.planting as number),
      harvest: new Date(s.harvest as number),
      v: s[pick5.get().def.pct ? "difference_pct" : "difference"] as number,
    }));
  const { def, t } = pick5.get();
  const wUnit = def.pct ? "%" : ` ${def.unit}`;
  const wLabel = def.label(t);
  if (!anomaly.length)
    notes.push(
      `No season here has a full ${period().text} reference for: ${wLabel}.`,
    );
  if (multiple)
    notes.push(
      "Some planting dates have multiple harvests. Each point represents a separate window. Hover or download the table for exact dates.",
    );
  el("sg-outcome-note").textContent = notes.join(" ");
  el("sg-outcomes").replaceChildren(
    Plot.plot({
      width,
      height: 300,
      marginLeft: 64,
      style: { fontSize: "12px", fontFamily: "inherit" },
      x: { type: "utc", domain: xDomain, label: null },
      y: {
        label: `↑ ${yLabel[col]}`,
        grid: true,
        zero: col === "yield",
        ...(col === "vs_control_pct"
          ? { tickFormat: (d: number) => `${d > 0 ? "+" : ""}${d}%` }
          : {}),
      },
      marks: [
        ...(zeroLine ? [Plot.ruleY([0], { stroke: css("--grey-6") })] : []),
        // Treatments solid, the control dashed.
        Plot.line(multiple ? [] : data.filter((d) => d.treatment !== control), {
          x: "date",
          y: col,
          z: "treatment",
          stroke: (d: Row) => color(d.treatment as string),
          strokeWidth: 1.5,
          strokeOpacity: 0.7,
        }),
        Plot.line(multiple ? [] : data.filter((d) => d.treatment === control), {
          x: "date",
          y: col,
          stroke: css("--chart-summary"),
          strokeWidth: 1.5,
          strokeDasharray: "5 4",
        }),
        Plot.dot(data, {
          x: "date",
          y: col,
          fill: (d: Row) => color(d.treatment as string),
          r: 3.5,
          tip: true,
          title: (d: Row) =>
            [
              `${d.treatment}, planted ${iso(d.planting)}, harvested ${iso(d.harvest)}`,
              `${yLabel[col].replace(/ \(.*\)$/, "")}: ${signed(d[col] as number)}`,
              col !== "yield" ? `Measured yield: ${num(d.yield, 0)} kg/ha` : "",
              vsControl ? `${control}: ${num(d.control_yield, 0)} kg/ha` : "",
              `${d.n_rows} observation rows`,
            ]
              .filter(Boolean)
              .join("\n"),
        }),
      ],
    }),
    Plot.plot({
      width,
      height: 130,
      marginLeft: 64,
      style: { fontSize: "12px", fontFamily: "inherit" },
      x: { type: "utc", domain: xDomain, label: null },
      y: {
        label: `↑ ${wLabel}, vs ${period().text} normal`,
        tickFormat: (d: number) => `${d > 0 ? "+" : ""}${d}${wUnit}`,
        ticks: 3,
      },
      marks: [
        Plot.ruleY([0]),
        Plot.dot(multiple ? anomaly : [], {
          x: "planting",
          y: "v",
          fill: css("--chart-2"),
          tip: true,
          title: (d: Row) => `${windowKey(d)} · ${num(d.v, 2)}${wUnit}`,
        }),
        Plot.rectY(multiple ? [] : anomaly, {
          x1: (d: { planting: Date }) => new Date(d.planting.getTime() - 6e9),
          x2: (d: { planting: Date }) => new Date(d.planting.getTime() + 6e9),
          y: "v",
          fill: (d: { v: number }) =>
            d.v > 0 === def.hotDry ? css("--chart-2") : css("--chart-3"),
          tip: true,
          title: (d: { planting: Date; v: number }) =>
            `Planted ${iso(d.planting)}\n${wLabel}: ${d.v > 0 ? "+" : ""}${num(d.v, def.pct ? 0 : digitsFor(def.unit))}${wUnit} vs ${period().text}`,
        }),
      ],
    }),
  );
  const wHead = `${wLabel} vs ${period().text} (${wUnit.trim()})`;
  const byWindow = new Map(anomaly.map((x) => [windowKey(x), x.v]));
  const yieldRows: Row[] = (vsControl ? selected : data).map((d) => ({
    treatment: d.treatment,
    planting: iso(d.planting),
    harvest: iso(d.harvest),
    [yLabel[col]]: d[col],
    measured_yield_kg_ha: d.yield,
    control: vsControl ? control : "",
    control_yield_kg_ha: vsControl ? d.control_yield : "",
    observation_rows: d.n_rows,
    ...(vsControl
      ? {
          percent_unavailable: d.pct_unavailable,
          log_ratio_unavailable: d.log_ratio_unavailable,
        }
      : {}),
    [wHead]: byWindow.get(windowKey(d)),
  }));
  const withYield = new Set(yieldRows.map(windowKey));
  const weatherOnly: Row[] = anomaly
    .filter((x) => !withYield.has(windowKey(x)))
    .map((x) => ({
      planting: iso(x.planting),
      harvest: iso(x.harvest),
      [wHead]: x.v,
    }));
  setExport("sg-outcomes", {
    ...exportFor(
      site,
      `${yLabel[col]} by planting date, ${pick}`,
      `outcomes-${col}`,
    ),
    legend: el("sg-outcome-legend"),
    columns: Object.keys(yieldRows[0] ?? weatherOnly[0] ?? {}),
    rows: [...yieldRows, ...weatherOnly].sort((x, y) =>
      String(x.planting).localeCompare(String(y.planting)),
    ),
  });
  el("sg-outcome-legend").innerHTML = shownTrts
    .map(
      (tr) =>
        `<span><i style="background:${color(tr)}"></i>${esc(tr)}${tr === control ? (multiple ? " (control)" : " (control, dashed)") : ""}</span>`,
    )
    .join("");
  renderTreatmentTable(trts, view, color);
}

function renderTreatmentTable(
  trts: Row[],
  view: Row[],
  color: (t: string) => string,
) {
  // Only management that differs between this crop's treatments.
  const cols = MANAGEMENT.filter(
    (c) => new Set(trts.map((r) => r[c] ?? "")).size > 1,
  );
  const vs = (t: string) => {
    const p = view.filter(
      (r) => r.treatment === t && typeof r.vs_control === "number",
    );
    if (!control || t === control || !p.length) return null;
    const mean = (k: string) =>
      p.reduce((a, r) => a + (r[k] as number), 0) / p.length;
    // Ratio of means over paired seasons (Hedges et al. 1999), not the mean
    // of per-season %, which low-control seasons inflate.
    const ctl = mean("control_yield");
    const flags = [
      p.length < MIN_PAIRED_SEASONS ? `only ${p.length} paired seasons` : "",
      ctl < LOW_CONTROL_KG_HA
        ? `mean control yield ${num(ctl, 0)} kg/ha (below ${LOW_CONTROL_KG_HA})`
        : "",
    ].filter(Boolean);
    // Geometric mean of the per-season ratios, exp(mean ln(T/C)) − 1: each
    // season weighs the same whatever its yield level. Undefined when any
    // season has a zero yield. Optional extra, pending expert review.
    const logs = p.some((r) => r.log_ratio_unavailable)
      ? null
      : p.map((r) =>
          Math.log((r.yield as number) / (r.control_yield as number)),
        );
    return {
      n: p.length,
      kg: mean("vs_control"),
      pct: ctl > 0 ? 100 * (mean("yield") / ctl - 1) : null,
      geo: logs?.every(Number.isFinite)
        ? 100 * (Math.exp(logs.reduce((a, b) => a + b, 0) / logs.length) - 1)
        : null,
      flags,
      wins: p.filter((r) => (r.vs_control as number) > 0).length,
    };
  };
  const full = shownTrts.length >= MAX_SHOWN;
  el("sg-treatments").innerHTML = `<table><thead><tr>
    <th>Plot</th><th>Control</th><th>Treatment (as published)</th>
    ${cols.map((c) => `<th>${esc(c)}</th>`).join("")}
    <th>Marked control in data</th><th class="n">Seasons</th><th class="n">Mean yield (kg/ha)</th>
    <th class="n">vs control (kg/ha)</th><th class="n">vs control (%, ratio of means)</th><th class="n">vs control (%, geometric mean of seasons)</th><th class="n">Seasons above control</th>
  </tr></thead><tbody>${trts
    .map((r) => {
      const t = r.treatment as string;
      const on = shownTrts.includes(t);
      const v = vs(t);
      // The same care flag on both % columns: low controls skew either.
      const why = v?.flags.length
        ? esc(
            `Use with care: ${v.flags.join("; ")}. Cut-offs pending expert review.`,
          )
        : "";
      const flag = why
        ? ` <span class="flag" role="img" aria-label="${why}" title="${why}">⚠</span>`
        : "";
      return `<tr>
      <td><input type="checkbox" data-show="${esc(t)}" aria-label="Plot ${esc(t)}" ${on ? "checked" : ""} ${!on && full ? "disabled" : ""}></td>
      <td><input type="radio" name="sg-control" data-control="${esc(t)}" aria-label="Use ${esc(t)} as control" ${t === control ? "checked" : ""}></td>
      <td>${on ? `<span class="swatch" style="background:${color(t)}"></span>` : ""}${esc(t)}</td>
      ${cols.map((c) => `<td>${esc(r[c] ?? "—")}</td>`).join("")}
      <td>${r.marked_control ? "yes" : ""}</td>
      <td class="n">${r.seasons}</td><td class="n">${num(r.mean_yield_kg_ha, 0)}</td>
      <td class="n">${v ? `${v.kg > 0 ? "+" : ""}${num(v.kg, 0)}` : ""}</td>
      <td class="n">${v && v.pct != null ? `${v.pct > 0 ? "+" : ""}${num(v.pct, 0)}%${flag}` : v ? "Undefined (zero mean control)" : ""}</td>
      <td class="n">${v ? (v.geo != null ? `${v.geo > 0 ? "+" : ""}${num(v.geo, 0)}%${flag}` : "Undefined (zero yield)") : ""}</td>
      <td class="n">${v ? `${v.wins} of ${v.n}` : ""}</td></tr>`;
    })
    .join("")}</tbody></table>`;
  el("sg-treatments-note").textContent = full
    ? `Up to ${MAX_SHOWN} treatments can be plotted at once; untick one to add another.`
    : "";
}

// ---------- downloads ----------
async function downloadTable(table: string, name: string) {
  const picked = site;
  if (!picked) return;
  const ref = period().key;
  const data = await rows(`SELECT * FROM ${table}`);
  if (site !== picked || period().key !== ref) return;
  for (const row of data) {
    for (const key of Object.keys(row)) {
      if (
        key.startsWith("era_")
        && /practice_(codes|names)$/.test(key)
        && row[key] != null
      ) {
        row[key] = Array.from(row[key] as Iterable<unknown>);
      }
      if (
        !/^(date|planting|harvest|w_start|w_end|season_window_start|season_window_end|preplant_window_start|preplant_window_end)$/.test(
          key,
        )
      )
        continue;
      if (typeof row[key] === "number") row[key] = iso(row[key]);
    }
  }
  if (!data.length) return;
  saveBlob(
    new Blob(
      [
        toCsv(
          data.map((row) => ({
            ...row,
            ...credit(picked),
            reference_period: ref,
          })),
        ),
      ],
      { type: "text/csv" },
    ),
    name,
  );
}

/** Site's days for the needed years into DuckDB table `daily` (same shape as sql.daily). */
async function loadDaily(s: Site, report: Status, stale: () => boolean) {
  // Only the years this page uses: the reference period plus every
  // year touched by an accepted trial. Each decoded group spans 1981–2025.
  const trial = await rows(
    "SELECT DISTINCT unnest(range(year(planting), year(harvest) + 1))::INT AS y FROM seasons",
  );
  const years = [
    ...new Set([
      ...Array.from({ length: period().years }, (_, i) => period().from + i),
      ...trial.map((r) => r.y as number),
    ]),
  ].sort((a, b) => a - b);
  const days = await siteHistory(
    s.site_id,
    s.latitude,
    s.longitude,
    report,
    years,
  );
  // A newer site selection now owns the shared `daily` table.
  if (stale()) return;
  report(`Storing ${days.length.toLocaleString()} days for the queries…`);
  await conn.query(
    "CREATE OR REPLACE TABLE daily (date DATE, rain_mm FLOAT, tmin_c FLOAT, tmax_c FLOAT)",
  );
  const v = (x: number | null) =>
    x == null || !Number.isFinite(x) ? "NULL" : x.toExponential();
  for (let i = 0; i < days.length; i += 5000) {
    if (stale()) return;
    const values = days
      .slice(i, i + 5000)
      .map(
        (d) =>
          `('${d.date.toISOString().slice(0, 10)}',${v(d.rain_mm)},${v(d.tmin_c)},${v(d.tmax_c)})`,
      )
      .join(",");
    await conn.query(`INSERT INTO daily VALUES ${values}`);
  }
}

// ---------- flow ----------
async function selectSite(key: string) {
  const s = sites.find((x) => siteKey(x) === key);
  if (!s) {
    status("Study site unavailable in this subset. Choose a listed site.");
    return;
  }
  site = s;
  const my = ++generation;
  ++outcomeRun;
  ++seasonRun;
  ++cumulativeRun;
  const downloads =
    document.querySelectorAll<HTMLButtonElement>('[id^="sg-dl-"]');
  for (const button of downloads) button.disabled = true;
  for (const id of [
    "sg-monthly",
    "sg-annual",
    "sg-seasons-chart",
    "sg-cumulative",
    "sg-outcomes",
  ])
    setExport(id, null);
  for (const id of [
    "sg-step-baseline",
    "sg-step-seasons",
    "sg-step-outcomes",
  ]) {
    el(id).hidden = true;
  }
  lastBaseline = null;
  const q = new URLSearchParams(location.search);
  q.set("site", siteKey(s));
  q.set("data", REVISION.slice(0, 7));
  history.replaceState(null, "", `${location.pathname}?${q}`);
  renderCard(s);
  renderSiteList();
  renderCode();
  for (const id of ["sg-step-baseline", "sg-step-seasons", "sg-step-outcomes"])
    el(id).setAttribute("aria-busy", "true");
  const sql = steps(
    s,
    "observations.parquet",
    `${BASE}/history-128/part-${String(s.site_id % 128).padStart(3, "0")}.parquet`,
  );
  status("");
  wait.idle(); // restart the elapsed clock for this site
  try {
    wait.busy("Finding this site's trial rows…");
    await conn.query(sql.siteRows);
    await conn.query(sql.cropSeasons);
    const cs = await rows("SELECT * FROM crop_seasons");
    if (my !== generation) return;
    renderCard(s, cs);
    // New site: hints follow its crops until step 5 picks one.
    yieldSel = { crop: null, part: null };
    for (const p of [pick4, pickC, pickC2, pick5]) p.refresh();
    wait.busy(`Reading selected site weather…`);
    const t0 = performance.now();
    await conn.query(sql.seasons);
    await loadDaily(
      s,
      (m, f) => {
        if (my === generation) wait.busy(m, f);
      },
      () => my !== generation,
    );
    if (my !== generation) return;
    const [n] = await rows(
      "SELECT count(*)::INT AS n, min(date) AS a, max(date) AS b FROM daily",
    );
    if (my !== generation) return;
    status(
      `Daily weather loaded: ${(n.n as number).toLocaleString()} days, ${iso(n.a)} to ${iso(n.b)} (${((performance.now() - t0) / 1000).toFixed(1)} s).`,
    );
    wait.busy(
      `Comparing trial seasons with matched windows in ${period().text}…`,
    );
    for (const id of [
      "monthly",
      "annual",
      "seasons",
      "windows",
      "compare",
      "summary",
      "outcomes",
      "treatments",
    ] as const) {
      if (my !== generation) return;
      await conn.query(sql[id]);
    }
    if (my !== generation) return;
    const [monthly, annual, seasons] = await Promise.all([
      rows("SELECT * FROM monthly_normals"),
      rows("SELECT * FROM annual"),
      rows("SELECT * FROM seasons ORDER BY planting"),
    ]);
    summary = await rows("SELECT * FROM season_summary");
    outcomes = await rows("SELECT * FROM outcomes");
    treatmentRows = await rows("SELECT * FROM treatments");
    combo = "";
    if (my !== generation) return;
    el("sg-season").replaceChildren();
    el("sg-crop").replaceChildren();
    for (const id of [
      "sg-step-baseline",
      "sg-step-seasons",
      "sg-step-outcomes",
    ]) {
      el(id).hidden = false;
    }
    renderBaseline(monthly, annual, seasons);
    el("sg-no-seasons").hidden = summary.length > 0;
    el("sg-seasons-body").hidden = summary.length === 0;
    renderCode();
    if (summary.length) {
      renderSeasonTable();
      await renderSeasons();
      if (my !== generation) return;
      await renderCumulative();
      if (my !== generation) return;
    }
    el("sg-no-outcomes").hidden = outcomes.length > 0;
    el("sg-outcomes-body").hidden = outcomes.length === 0;
    if (outcomes.length) await renderOutcomes();
    if (my !== generation) return;
    for (const button of downloads)
      button.disabled =
        !summary.length
        && ["sg-dl-summary", "sg-dl-windows"].includes(button.id);
  } catch (error) {
    if (my === generation)
      status(
        `Could not load weather for this site: ${(error as Error).message}`,
      );
  } finally {
    // A newer site selection owns the indicator and busy flags.
    if (my === generation) wait.idle();
    if (my === generation)
      for (const id of [
        "sg-step-baseline",
        "sg-step-seasons",
        "sg-step-outcomes",
      ])
        el(id).removeAttribute("aria-busy");
  }
}

async function start() {
  bindNotices();
  el("sg-files").innerHTML =
    `<table><thead><tr><th>File</th><th class="n">Size</th><th>What it holds</th><th>SHA-256</th></tr></thead><tbody>${Object.values(
      FILES,
    )
      .map(
        (f) =>
          `<tr><td><button type="button" class="btn btn-ghost" data-package="${f.name}" disabled>${f.name} + credits (ZIP)</button></td><td class="n">${mb(f.bytes)}</td><td class="wrap">${esc(f.what)}</td><td><code title="${f.sha}">${f.sha.slice(0, 12)}…</code></td></tr>`,
      )
      .join("")}</tbody></table>`;
  el("sg-revision").textContent = REVISION;
  for (const b of document.querySelectorAll<HTMLButtonElement>(
    '[id^="sg-dl-"]',
  ))
    b.disabled = true;
  try {
    const { engine } = await import("../engine");
    conn = await engine(wait.busy);
    wait.busy("Listing study sites…");
    await loadSites();
    wait.idle();
    const credits = el<HTMLButtonElement>("sg-credits");
    credits.disabled = false;
    for (const button of document.querySelectorAll<HTMLButtonElement>(
      "[data-package]",
    )) {
      button.disabled = false;
      button.addEventListener("click", async () => {
        const f = Object.values(FILES).find(
          (x) => x.name === button.dataset.package,
        );
        if (!f) return;
        button.disabled = true;
        const message = el("sg-file-status");
        message.textContent = "Checking " + f.name + "…";
        try {
          const bytes = await verifiedFile(f);
          const hash = f.sha;
          const sources =
            f === FILES.observations
              ? allCredits()
              : (
                  await rows(
                    "SELECT DISTINCT source,dataset_id FROM read_parquet('observations.parquet') WHERE weather_status='computed' ORDER BY 1,2",
                  )
                ).map((r) =>
                  credit({
                    source: String(r.source),
                    dataset_id: String(r.dataset_id),
                  }),
                );
          saveBlob(
            archive({
              [f.name]: bytes,
              "source_credits.csv": toCsv(sources),
              [RELEASE + "-NOTICES.md"]: notes,
              "sources.json": references,
              SHA256SUMS: hash + "  " + f.name + "\n",
            }),
            RELEASE + "-" + f.name + ".zip",
          );
          message.textContent =
            "Verified "
            + f.name
            + ". Keep the notices and source credits with the file.";
        } catch (e) {
          message.textContent = (e as Error).message;
        } finally {
          button.disabled = false;
        }
      });
    }
    el("sg-dl-credits").addEventListener("click", () => {
      if (site) downloadCredits([site]);
    });
    for (const lang of ["py", "r"])
      el("sg-dl-" + lang).addEventListener("click", () => {
        const code = el("sg-script-" + lang).textContent;
        if (site && code)
          saveBlob(
            new Blob([code + "\n"], { type: "text/plain" }),
            fileStem(site) + "." + lang,
          );
      });
    credits.addEventListener("click", () =>
      saveBlob(
        new Blob([toCsv(allCredits())], { type: "text/csv" }),
        RELEASE + "-credits.csv",
      ),
    );
    renderSiteList();
    for (const id of [
      "sg-step-baseline",
      "sg-step-seasons",
      "sg-step-outcomes",
    ])
      el(id).hidden = true;
  } catch (error) {
    wait.idle();
    status(`Could not load the data: ${(error as Error).message}`);
    return;
  }
  el("sg-search").addEventListener("input", renderSiteList);
  el("sg-min").addEventListener("change", renderSiteList);
  el("sg-sites").addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>(
      "button[data-site]",
    );
    if (b) {
      selectSite(b.dataset.site as string);
      el("sg-card").scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  });
  el("sg-season").addEventListener("change", () => {
    renderSeasonChecks();
    shown(renderCumulative());
  });
  // Reference period: kept in the URL; changing it re-runs the site, since
  // the normals, the matched windows and the printed code all depend on it.
  const refSel = el<HTMLSelectElement>("sg-ref");
  const paintRef = () => {
    for (const n of document.querySelectorAll("[data-ref-period]"))
      n.textContent = period().text;
    for (const n of document.querySelectorAll<HTMLElement>(
      "[data-ref-template]",
    ))
      n.textContent = (n.dataset.refTemplate as string).replace(
        "{ref}",
        period().text,
      );
  };
  const savedRef = new URLSearchParams(location.search).get("ref");
  if (isRefKey(savedRef)) {
    setRef(savedRef);
    refSel.value = savedRef;
  }
  paintRef();
  refSel.addEventListener("change", () => {
    if (!isRefKey(refSel.value)) return;
    setRef(refSel.value);
    const q = new URLSearchParams(location.search);
    q.set("ref", refSel.value);
    history.replaceState(null, "", `${location.pathname}?${q}`);
    paintRef();
    if (site) selectSite(siteKey(site));
  });
  // Plot types, kept in the URL.
  const urlSelect = (id: string, key: string, render: () => void) => {
    const sel = el<HTMLSelectElement>(id);
    const saved = new URLSearchParams(location.search).get(key);
    if (saved && [...sel.options].some((o) => o.value === saved))
      sel.value = saved;
    sel.addEventListener("change", () => {
      const q = new URLSearchParams(location.search);
      q.set(key, sel.value);
      history.replaceState(null, "", `${location.pathname}?${q}`);
      render();
    });
  };
  urlSelect("sg-annual-type", "vay", () => {
    if (lastBaseline) renderBaseline(...lastBaseline);
  });
  urlSelect("sg-seasons-type", "v4p", () => shown(renderSeasons()));
  urlSelect("sg-through-type", "vcp", () => shown(renderCumulative()));
  const layoutSel = el<HTMLSelectElement>("sg-through-layout");
  const savedLayout = new URLSearchParams(location.search).get("vcl");
  if (
    savedLayout
    && [...layoutSel.options].some((o) => o.value === savedLayout)
  )
    layoutSel.value = savedLayout;
  el("sg-pick-through2").hidden = layoutSel.value === "none";
  layoutSel.addEventListener("change", () => {
    const q = new URLSearchParams(location.search);
    q.set("vcl", layoutSel.value);
    history.replaceState(null, "", `${location.pathname}?${q}`);
    shown(renderCumulative());
  });
  el("sg-crop").addEventListener("change", () => shown(renderOutcomes()));
  el("sg-yview").addEventListener("change", () => shown(renderOutcomes()));
  el("sg-yas").addEventListener("change", () => shown(renderOutcomes()));
  el("sg-treatments").addEventListener("change", (e) => {
    const box = e.target as HTMLInputElement;
    if (box.dataset.show != null) {
      const t = box.dataset.show;
      shownTrts = box.checked
        ? [...shownTrts, t].slice(0, MAX_SHOWN)
        : shownTrts.filter((x) => x !== t);
    } else if (box.dataset.control != null) {
      control = box.dataset.control;
      if (!shownTrts.includes(control))
        shownTrts = [control, ...shownTrts].slice(0, MAX_SHOWN);
    } else return;
    shown(renderOutcomes());
  });
  const dl: [string, string, string][] = [
    ["sg-dl-rows", "site_rows", "observations"],
    ["sg-dl-summary", "season_summary", "season-weather"],
    ["sg-dl-windows", "window_weather", "season-and-reference-windows"],
    ["sg-dl-daily", "daily", "daily-weather"],
  ];
  for (const [id, table, name] of dl)
    el(id).addEventListener(
      "click",
      () => site && downloadTable(table, `${fileStem(site)}-${name}.csv`),
    );
  // Not awaited: the site list stays clickable while the first site loads.
  const params = new URLSearchParams(location.search);
  if (params.has("data") && params.get("data") !== REVISION.slice(0, 7)) {
    status("Link refers to another revision. Choose a site from this subset.");
    return;
  }
  selectSite(params.get("site") ?? DEFAULT);
}

start();
