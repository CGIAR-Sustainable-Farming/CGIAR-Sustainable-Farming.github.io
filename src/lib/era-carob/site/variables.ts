/**
 * Shared climate variable list for the study site guide. Every variable is
 * derived from the daily rain, Tmin and Tmax in the published history file:
 * a per-day SQL expression plus how days combine over a season. The same
 * definitions drive the charts, the SQL the browser runs, and the Python/R
 * code printed on the page.
 */
import { ref } from "./ref-period";

export type Agg = "sum" | "avg" | "max" | "spell";
export type Group = "Rain" | "Dry spells" | "Temperature" | "Heat";

export type Threshold = {
  /** Shown before the box; "Threshold" when not set. */
  name?: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit: string;
};

export type VarDef = {
  id: string;
  group: Group;
  /** Name for menus, axes and tables. */
  label: (t: number) => string;
  /** Name for the through-the-season chart. */
  trace: (t: number) => string;
  unit: string;
  agg: Agg;
  /** SQL for one day, over the `daily` row `d`. */
  day: (t: number) => string;
  /** Column whose missing days make a window incomplete. */
  needs: "rain_mm" | "tmax_c";
  threshold?: Threshold;
  /** Show differences from normal as % (rain totals). */
  pct?: boolean;
  /** True when a higher value is the hot or dry side (shown orange). */
  hotDry: boolean;
  /** Day counts that can also be read as the longest run of such days. */
  runs?: boolean;
};

export type Count = "total" | "run";

/** The same day test, counted as the longest run in a row instead of a total. */
export function asRun(d: VarDef): VarDef {
  const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
  return {
    ...d,
    id: `${d.id}_run`,
    agg: "spell",
    label: (t) => `Longest run of ${lower(d.label(t))}`,
    trace: (t) => `Longest run so far of ${lower(d.label(t))}`,
  };
}

const v = (d: VarDef) => d;

/** Degree days above base `b` for one day, from a sine curve between Tmin and
 *  Tmax: M = (Tmax + Tmin) / 2, A = (Tmax − Tmin) / 2, θ = asin((b − M) / A),
 *  DD = ((M − b)(π/2 − θ) + A cos θ) / π when Tmin < b < Tmax. */
function sineDegreeDays(b: number) {
  const m = "((d.tmax_c + d.tmin_c) / 2)";
  const a = "((d.tmax_c - d.tmin_c) / 2)";
  const theta = `asin((${b} - ${m}) / ${a})`;
  return `CASE WHEN d.tmax_c IS NULL OR d.tmin_c IS NULL THEN NULL
    WHEN ${b} <= d.tmin_c THEN ${m} - ${b}
    WHEN ${b} >= d.tmax_c THEN 0
    ELSE ((${m} - ${b}) * (pi() / 2 - ${theta}) + ${a} * cos(${theta})) / pi() END`;
}

export const VARIABLES: VarDef[] = [
  v({
    id: "rain",
    group: "Rain",
    label: () => "Rain total",
    trace: () => "Rain since planting",
    unit: "mm",
    agg: "sum",
    day: () => "d.rain_mm",
    needs: "rain_mm",
    pct: true,
    hotDry: false,
  }),
  v({
    id: "rainy_days",
    runs: true,
    group: "Rain",
    label: (t) => `Rainy days (≥ ${t} mm)`,
    trace: (t) => `Rainy days (≥ ${t} mm) since planting`,
    unit: "days",
    agg: "sum",
    day: (t) => `(d.rain_mm >= ${t})::INT`,
    needs: "rain_mm",
    threshold: { value: 1, min: 0.1, max: 50, step: 0.1, unit: "mm" },
    hotDry: false,
  }),
  v({
    id: "heavy_days",
    runs: true,
    group: "Rain",
    // ETCCDI R20mm "very heavy precipitation days" at the default 20 mm
    // (R10mm is "heavy"); Zhang et al. 2011, doi:10.1002/wcc.147.
    label: (t) => `Very heavy rain days (≥ ${t} mm)`,
    trace: (t) => `Very heavy rain days (≥ ${t} mm) since planting`,
    unit: "days",
    agg: "sum",
    day: (t) => `(d.rain_mm >= ${t})::INT`,
    needs: "rain_mm",
    threshold: { value: 20, min: 5, max: 150, step: 5, unit: "mm" },
    hotDry: false,
  }),
  v({
    id: "dry_days",
    runs: true,
    group: "Dry spells",
    label: (t) => `Dry days (< ${t} mm)`,
    trace: (t) => `Dry days (< ${t} mm) since planting`,
    unit: "days",
    agg: "sum",
    day: (t) => `(d.rain_mm < ${t})::INT`,
    needs: "rain_mm",
    threshold: { value: 1, min: 0.1, max: 10, step: 0.1, unit: "mm" },
    hotDry: true,
  }),
  v({
    id: "tmax",
    group: "Temperature",
    label: () => "Season average of daily Tmax",
    trace: () => "Daily Tmax, 7-day mean",
    unit: "°C",
    agg: "avg",
    day: () => "d.tmax_c",
    needs: "tmax_c",
    hotDry: true,
  }),
  v({
    id: "tavg",
    group: "Temperature",
    label: () => "Season average of daily mean, (Tmax + Tmin) / 2",
    trace: () => "Daily mean (Tmax + Tmin) / 2, 7-day mean",
    unit: "°C",
    agg: "avg",
    day: () => "(d.tmax_c + d.tmin_c) / 2",
    needs: "tmax_c",
    hotDry: true,
  }),
  v({
    id: "tmin",
    group: "Temperature",
    label: () => "Season average of daily Tmin",
    trace: () => "Daily Tmin, 7-day mean",
    unit: "°C",
    agg: "avg",
    day: () => "d.tmin_c",
    needs: "tmax_c",
    hotDry: true,
  }),
  v({
    id: "range",
    group: "Temperature",
    label: () => "Season average of daily range, Tmax − Tmin",
    trace: () => "Daily range Tmax − Tmin, 7-day mean",
    unit: "°C",
    agg: "avg",
    day: () => "d.tmax_c - d.tmin_c",
    needs: "tmax_c",
    hotDry: true,
  }),
  v({
    id: "hottest",
    group: "Heat",
    label: () => "Hottest day (highest Tmax)",
    trace: () => "Hottest day so far (highest Tmax)",
    unit: "°C",
    agg: "max",
    day: () => "d.tmax_c",
    needs: "tmax_c",
    hotDry: true,
  }),
  v({
    id: "hot_days",
    runs: true,
    group: "Heat",
    label: (t) => `Days with Tmax ≥ ${t} °C`,
    trace: (t) => `Days with Tmax ≥ ${t} °C since planting`,
    unit: "days",
    agg: "sum",
    day: (t) => `(d.tmax_c >= ${t})::INT`,
    needs: "tmax_c",
    threshold: { value: 35, min: 20, max: 45, step: 0.5, unit: "°C" },
    hotDry: true,
  }),
  v({
    id: "warm_nights",
    runs: true,
    group: "Heat",
    // ETCCDI tropical nights (TR20) use Tmin > 20 °C, strictly above.
    label: (t) => `Warm nights (Tmin > ${t} °C)`,
    trace: (t) => `Warm nights (Tmin > ${t} °C) since planting`,
    unit: "days",
    agg: "sum",
    day: (t) => `(d.tmin_c > ${t})::INT`,
    needs: "tmax_c",
    threshold: { value: 20, min: 5, max: 30, step: 1, unit: "°C" },
    hotDry: true,
  }),
  v({
    id: "heat_dd",
    group: "Heat",
    // Single-sine degree days from Tmin and Tmax (Baskerville & Emin 1969,
    // doi:10.2307/1933912), as fitted by Lobell et al. 2011 and used in CC4A.
    label: (t) => `Heat degree days above ${t} °C (single sine)`,
    trace: (t) => `Heat degree days above ${t} °C (single sine) since planting`,
    unit: "°C·days",
    agg: "sum",
    day: (t) => sineDegreeDays(t),
    needs: "tmax_c",
    threshold: { value: 30, min: 20, max: 45, step: 1, unit: "°C" },
    hotDry: true,
  }),
  v({
    id: "gdd",
    group: "Heat",
    // Average method: daily mean minus base, floored at 0, no upper cut-off
    // (one of the two readings in McMaster & Wilhelm 1997).
    label: (t) =>
      `Growing degree days, base ${t} °C ((Tmax + Tmin) / 2 − base)`,
    trace: (t) => `Growing degree days (base ${t} °C) since planting`,
    unit: "°C·days",
    agg: "sum",
    day: (t) => `greatest((d.tmax_c + d.tmin_c) / 2 - ${t}, 0)`,
    needs: "tmax_c",
    threshold: {
      name: "Base temperature",
      value: 10,
      min: 0,
      max: 20,
      step: 0.5,
      unit: "°C",
    },
    hotDry: true,
  }),
];

export const byId = (id: string | null) =>
  VARIABLES.find((d) => d.id === id) ?? VARIABLES[0];

export const isCount = (d: VarDef) => d.unit === "days";

/** One value per trial window and reference window, with a completeness flag. */
export function varSql(d: VarDef, t: number, table: string) {
  const head = `-- ${d.label(t)}: one value per trial window and reference window
-- (complete = no missing days in the window)
CREATE OR REPLACE TABLE ${table} AS`;
  if (d.agg === "spell")
    return `${head}
WITH x AS (
  SELECT w.planting, w.harvest, w.kind, w.yr, w.w_start, w.w_end, d.date,
    d.${d.needs} AS have, ${d.day(t)} AS hit
  FROM windows w
  LEFT JOIN daily d ON d.date BETWEEN w.w_start AND w.w_end
), runs AS (
  -- every day that fails the test starts a new run
  SELECT *, sum(1 - coalesce(hit, 0)) OVER (
    PARTITION BY planting, harvest, kind, yr ORDER BY date) AS run
  FROM x
), lengths AS (
  SELECT planting, harvest, kind, yr, w_start, w_end, run,
    sum(hit) AS n, count(have) AS days_present
  FROM runs GROUP BY ALL
)
SELECT planting, harvest, kind, yr, max(n)::DOUBLE AS value,
  sum(days_present) = datediff('day', w_start, w_end) + 1 AS complete
FROM lengths
GROUP BY planting, harvest, kind, yr, w_start, w_end;`;
  return `${head}
SELECT w.planting, w.harvest, w.kind, w.yr,
  ${d.agg}(${d.day(t)})::DOUBLE AS value,
  count(d.${d.needs}) = datediff('day', w.w_start, w.w_end) + 1 AS complete
FROM windows w
LEFT JOIN daily d ON d.date BETWEEN w.w_start AND w.w_end
GROUP BY w.planting, w.harvest, w.kind, w.yr, w.w_start, w.w_end;`;
}

/** Each trial season against its reference seasons. */
export function vsNormalSql(d: VarDef, source: string, table: string) {
  const R = ref();
  return `-- Each trial season against the same window in ${R.text}. The difference
-- from normal needs every matching reference season (${R.years}, or ${R.years - 1}/${R.years - 2} when the
-- season crosses one or two year boundaries).
CREATE OR REPLACE TABLE ${table} AS
SELECT t.planting, t.harvest,
  CASE WHEN t.complete THEN t.value END AS value,
  avg(r.value) FILTER (r.complete) AS normal,
  100 * avg((r.value < t.value)::INT) FILTER (r.complete AND t.complete)
    AS percentile,
  count(*) FILTER (r.complete) AS ref_seasons,
  ${R.years} - datediff('year', t.planting, t.harvest) AS ref_expected,
  CASE WHEN t.complete AND ref_expected >= ${R.years - 2} AND ref_seasons = ref_expected
    THEN t.value - normal END AS difference${
      d.pct
        ? `,
  CASE WHEN normal > 0 THEN 100 * difference / normal END AS difference_pct`
        : ""
    }
FROM ${source} t
JOIN ${source} r
  ON r.planting = t.planting AND r.harvest = t.harvest AND r.kind = 'reference'
WHERE t.kind = 'trial'
GROUP BY t.planting, t.harvest, t.value, t.complete
ORDER BY t.planting;`;
}

/** Daily values for one season's trial and reference windows. */
export function daySql(
  d: VarDef,
  t: number,
  planting: string,
  harvest: string,
) {
  return `SELECT w.kind, w.yr, datediff('day', w.w_start, d.date) AS day,
  (${d.day(t)})::DOUBLE AS x
FROM windows w JOIN daily d ON d.date BETWEEN w.w_start AND w.w_end
WHERE w.planting = DATE '${planting}' AND w.harvest = DATE '${harvest}'
ORDER BY w.kind, w.yr, d.date`;
}

/** Turns daily values into the through-the-season line for the variable. */
export function trace(d: VarDef, xs: number[]) {
  const out: number[] = [];
  let acc = 0;
  let run = 0;
  for (let i = 0; i < xs.length; i++) {
    const x = xs[i];
    if (d.agg === "sum") acc += x;
    else if (d.agg === "max") acc = i ? Math.max(acc, x) : x;
    else if (d.agg === "spell") {
      run = x ? run + 1 : 0;
      acc = Math.max(acc, run);
    } else {
      const w = xs.slice(Math.max(0, i - 6), i + 1);
      acc = w.reduce((a, b) => a + b, 0) / w.length;
    }
    out.push(acc);
  }
  return out;
}

/** A select (grouped) plus a threshold box when the variable has one. State
 *  is kept in the page URL under `key` and `key`t, so a view can be shared. */
/** A suggested threshold for the current variable (e.g. a crop's GDD base). */
export type Hint = {
  text: string;
  value?: number;
  source?: { label: string; href: string };
};

export function picker(
  host: HTMLElement,
  key: string,
  label: string,
  onChange: () => void,
  fallback = "rain",
  hint?: (d: VarDef) => Hint | null,
) {
  const url = new URLSearchParams(location.search);
  // "dry_spell" was its own variable before runs could be chosen per count.
  const legacy = url.get(key) === "dry_spell";
  let def = byId(legacy ? "dry_days" : (url.get(key) ?? fallback));
  let count: Count = legacy || url.get(`${key}m`) === "run" ? "run" : "total";
  const thresholds: Record<string, number> = {};
  const saved = Number(url.get(`${key}t`));
  if (def.threshold && Number.isFinite(saved) && url.has(`${key}t`))
    thresholds[def.id] = clamp(def.threshold, saved);
  const tOf = (d: VarDef) => thresholds[d.id] ?? d.threshold?.value ?? 0;

  const sel = document.createElement("select");
  const groups = new Map<string, HTMLOptGroupElement>();
  for (const d of VARIABLES) {
    let g = groups.get(d.group);
    if (!g) {
      g = document.createElement("optgroup");
      g.label = d.group;
      groups.set(d.group, g);
      sel.append(g);
    }
    g.append(new Option(optionText(d, tOf(d)), d.id));
  }
  sel.value = def.id;
  const mode = document.createElement("label");
  mode.className = "inline";
  const modeSel = document.createElement("select");
  modeSel.append(
    new Option("Total days", "total"),
    new Option("Longest run (days in a row)", "run"),
  );
  mode.append("Count", modeSel);
  const thr = document.createElement("label");
  thr.className = "inline threshold";
  const input = document.createElement("input");
  input.type = "number";
  input.inputMode = "decimal";
  const unit = document.createElement("span");
  const thrName = document.createElement("span");
  thr.append(thrName, input, unit);
  const tip = document.createElement("p");
  tip.className = "hint";

  const sync = () => {
    mode.hidden = !def.runs;
    modeSel.value = count;
    thr.hidden = !def.threshold;
    renderHint();
    if (def.threshold) {
      thrName.textContent = def.threshold.name ?? "Threshold";
      input.min = String(def.threshold.min);
      input.max = String(def.threshold.max);
      input.step = String(def.threshold.step);
      input.value = String(tOf(def));
      unit.textContent = def.threshold.unit;
    }
    const o = sel.selectedOptions[0];
    if (o) o.textContent = optionText(def, tOf(def));
    const q = new URLSearchParams(location.search);
    q.set(key, def.id);
    if (def.threshold) q.set(`${key}t`, String(tOf(def)));
    else q.delete(`${key}t`);
    if (def.runs && count === "run") q.set(`${key}m`, "run");
    else q.delete(`${key}m`);
    history.replaceState(null, "", `${location.pathname}?${q}`);
  };
  sel.addEventListener("change", () => {
    def = byId(sel.value);
    sync();
    onChange();
  });
  modeSel.addEventListener("change", () => {
    count = modeSel.value === "run" ? "run" : "total";
    sync();
    onChange();
  });
  input.addEventListener("change", () => {
    if (!def.threshold) return;
    const n = clamp(def.threshold, Number(input.value));
    thresholds[def.id] = n;
    sync();
    onChange();
  });

  function renderHint() {
    const h = def.threshold && hint ? hint(def) : null;
    tip.hidden = !h;
    if (!h) return;
    tip.replaceChildren(h.text);
    if (h.value != null && h.value !== tOf(def)) {
      const use = document.createElement("button");
      use.type = "button";
      use.className = "btn btn-ghost";
      use.textContent = `Use ${h.value} ${def.threshold?.unit ?? ""}`;
      use.addEventListener("click", () => {
        if (!def.threshold || h.value == null) return;
        thresholds[def.id] = clamp(def.threshold, h.value);
        sync();
        onChange();
      });
      tip.append(" ", use);
    }
    if (h.source) {
      const a = document.createElement("a");
      a.href = h.source.href;
      a.target = "_blank";
      a.rel = "noopener";
      a.textContent = h.source.label;
      tip.append(" Source: ", a, ".");
    }
  }

  const lab = document.createElement("label");
  lab.className = "inline";
  lab.append(label, sel);
  host.replaceChildren(lab, mode, thr, tip);
  sync();
  return {
    get: () => ({
      def: def.runs && count === "run" ? asRun(def) : def,
      t: tOf(def),
    }),
    /** Redraw the hint (e.g. after the site, and so its crops, changes). */
    refresh: renderHint,
  };
}

function clamp(t: Threshold, n: number) {
  if (!Number.isFinite(n)) return t.value;
  const v = Math.min(t.max, Math.max(t.min, Math.round(n / t.step) * t.step));
  return Number(v.toFixed(2));
}

function optionText(d: VarDef, t: number) {
  return `${d.label(t)} (${d.unit})`;
}
