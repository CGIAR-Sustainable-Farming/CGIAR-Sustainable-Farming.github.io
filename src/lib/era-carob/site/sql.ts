/**
 * SQL for the study site guide. The browser runs exactly these statements
 * (DuckDB-WASM) and the folded Python and R code on the page prints them, so
 * a reader who copies the code gets the same numbers.
 */
import { REVISION } from "../cache";
import { EXPLORER_VERSION } from "../version";
import { ref } from "./ref-period";

export const REPO = "CGIAR-SFP/era-carob";
export const BASE = `https://huggingface.co/datasets/${REPO}/resolve/${REVISION}`;
export const FILES = {
  observations: {
    name: "era-carob-climate.parquet",
    bytes: 9724112,
    sha: "065c91e42f3aaf5dcd3606f674f31914f3568776076ca2664130372659f09501",
    what: "Agronomic observations (357,270 rows) with 11 seasonal weather indicators per row.",
  },
  daily: {
    name: "era-carob-daily.parquet",
    bytes: 7214677,
    sha: "a33cd7232f0af7f0ae9431339f3342b578369ab24a14b1f5d5e7449fee4d1837",
    what: "Daily rain, Tmin and Tmax inside linked trial windows only, at 2,097 sites.",
  },
  history: {
    name: "era-carob-history.parquet",
    bytes: 842730299,
    sha: "fba7e39fe47bcf9c73285830cc7f4f369b9e45394be628548e9ba9e19b50d6ad",
    what: "Daily rain (CHIRPS v3, from 1981) and temperature (ERA5-Land, from 1950) to 2025 at 7,501 sites. Used for baselines.",
  },
} as const;

export type Site = {
  source: string;
  dataset_id: string;
  latitude: number;
  longitude: number;
};

const q = (s: string) => `'${s.replace(/'/g, "''")}'`;

/** Every statement, in order, given where each file is read from. */
export function steps(site: Site, obsPath: string, historyPath: string) {
  const R = ref();
  const where = `source = ${q(site.source)} AND dataset_id = ${q(site.dataset_id)}
  AND latitude = ${site.latitude} AND longitude = ${site.longitude}`;
  return {
    siteRows: `-- All observations recorded at this site
CREATE OR REPLACE TABLE site_rows AS
SELECT * FROM read_parquet(${q(obsPath)})
WHERE ${where};`,

    cropSeasons: `-- Each crop season at this site: planting, harvest and days in the ground
CREATE OR REPLACE TABLE crop_seasons AS
SELECT crop,
  try_cast(planting_date AS DATE) AS planting,
  try_cast(harvest_date AS DATE) AS harvest,
  datediff('day', try_cast(planting_date AS DATE),
    try_cast(harvest_date AS DATE)) AS days_in_ground,
  count(*) AS n_rows
FROM site_rows
WHERE try_cast(planting_date AS DATE) IS NOT NULL
GROUP BY ALL ORDER BY crop, planting;`,

    daily: `-- Daily weather at the site's grid cell, 1950–2025
-- (DuckDB reads only the parts of the file it needs)
CREATE OR REPLACE TABLE daily AS
SELECT date, rain_mm, tmin_c, tmax_c
FROM read_parquet(${q(historyPath)})
WHERE latitude = ${site.latitude} AND longitude = ${site.longitude};`,

    monthly: `-- ${R.text} monthly normals (complete months only)
CREATE OR REPLACE TABLE monthly_normals AS
WITH m AS (
  SELECT year(date) AS yr, month(date) AS mon,
    sum(rain_mm) AS rain_mm, count(rain_mm) AS n_rain,
    avg(tmax_c) AS tmax_c, avg(tmin_c) AS tmin_c, count(tmax_c) AS n_temp,
    count(*) AS n_days
  FROM daily
  WHERE date BETWEEN DATE '${R.from}-01-01' AND DATE '${R.to}-12-31'
  GROUP BY ALL
)
SELECT mon,
  avg(rain_mm) FILTER (n_rain = n_days) AS rain_mm,
  avg(tmax_c) FILTER (n_temp = n_days) AS tmax_c,
  avg(tmin_c) FILTER (n_temp = n_days) AS tmin_c,
  count(*) FILTER (n_rain = n_days) AS rain_years
FROM m GROUP BY mon ORDER BY mon;`,

    annual: `-- Annual rainfall and mean Tmax, complete years only
CREATE OR REPLACE TABLE annual AS
SELECT year(date) AS yr,
  CASE WHEN count(rain_mm) = count(*) THEN sum(rain_mm) END AS rain_mm,
  CASE WHEN count(tmax_c) = count(*) THEN avg(tmax_c) END AS tmax_c,
  count(*) AS n_days
FROM daily GROUP BY yr HAVING count(*) >= 365 ORDER BY yr;`,

    seasons: `-- Trial seasons with exact planting and harvest dates
CREATE OR REPLACE TABLE seasons AS
SELECT DISTINCT
  try_cast(planting_date AS DATE) AS planting,
  try_cast(harvest_date AS DATE) AS harvest
FROM site_rows
WHERE try_cast(planting_date AS DATE) IS NOT NULL
  AND try_cast(harvest_date AS DATE) >= try_cast(planting_date AS DATE);`,

    windows: `-- Each trial window, and the same calendar window in ${R.text}.
-- Windows keep planting and harvest month/day (inclusive) and the year
-- offset; a 29 February endpoint skips non-leap years; reference windows
-- ending after 31 Dec ${R.to} are dropped.
CREATE OR REPLACE TABLE windows AS
WITH w AS (
  SELECT planting, harvest, 'trial' AS kind, year(planting) AS yr,
    planting AS w_start, harvest AS w_end
  FROM seasons
  UNION ALL
  SELECT planting, harvest, 'reference', y,
    (planting + to_years(y - year(planting)))::DATE,
    (harvest + to_years(y - year(planting)))::DATE
  FROM seasons, range(${R.from}, ${R.to + 1}) r(y)
)
SELECT * FROM w
WHERE kind = 'trial'
  OR (day(w_start) = day(planting) AND day(w_end) = day(harvest)
      AND w_end <= DATE '${R.to}-12-31');`,

    compare: `-- Weather in every window; complete = no missing days
CREATE OR REPLACE TABLE window_weather AS
SELECT w.planting, w.harvest, w.kind, w.yr,
  sum(d.rain_mm) AS rain_mm,
  count(*) FILTER (d.rain_mm >= 1) AS rainy_days,
  avg(d.tmax_c) AS tmax_c,
  avg(d.tmin_c) AS tmin_c,
  count(*) FILTER (d.tmax_c >= 35) AS days_35c,
  count(d.rain_mm) = datediff('day', w.w_start, w.w_end) + 1 AS rain_complete,
  count(d.tmax_c) = datediff('day', w.w_start, w.w_end) + 1 AS temp_complete
FROM windows w
LEFT JOIN daily d ON d.date BETWEEN w.w_start AND w.w_end
GROUP BY w.planting, w.harvest, w.kind, w.yr, w.w_start, w.w_end;`,

    summary: `-- One row per trial season: its weather against its ${R.text} reference
CREATE OR REPLACE TABLE season_summary AS
SELECT t.planting, t.harvest,
  CASE WHEN t.rain_complete THEN t.rain_mm END AS rain_mm,
  avg(r.rain_mm) FILTER (r.rain_complete) AS ref_rain_mm,
  100 * avg((r.rain_mm < t.rain_mm)::INT) FILTER (r.rain_complete AND t.rain_complete)
    AS rain_percentile,
  count(*) FILTER (r.rain_complete) AS ref_seasons_rain,
  ${R.years} - datediff('year', t.planting, t.harvest) AS ref_expected,
  CASE WHEN t.rain_complete AND ref_expected >= ${R.years - 2} AND ref_seasons_rain = ref_expected
    THEN t.rain_mm - ref_rain_mm END AS rain_anomaly_mm,
  CASE WHEN ref_rain_mm > 0 THEN 100 * rain_anomaly_mm / ref_rain_mm END AS rain_anomaly_pct,
  CASE WHEN t.temp_complete THEN t.tmax_c END AS tmax_c,
  avg(r.tmax_c) FILTER (r.temp_complete) AS ref_tmax_c,
  CASE WHEN t.temp_complete THEN t.days_35c END AS days_35c,
  avg(r.days_35c) FILTER (r.temp_complete) AS ref_days_35c,
  count(*) FILTER (r.temp_complete) AS ref_seasons_temp,
  CASE WHEN t.temp_complete AND ref_expected >= ${R.years - 2} AND ref_seasons_temp = ref_expected
    THEN t.tmax_c - ref_tmax_c END AS tmax_anomaly_c
FROM window_weather t
JOIN window_weather r
  ON r.planting = t.planting AND r.harvest = t.harvest AND r.kind = 'reference'
WHERE t.kind = 'trial'
GROUP BY t.planting, t.harvest, t.rain_mm, t.rain_complete, t.tmax_c,
  t.temp_complete, t.days_35c
ORDER BY t.planting;`,

    outcomes: `-- Mean outcome per season and treatment
CREATE OR REPLACE TABLE outcomes AS
SELECT try_cast(planting_date AS DATE) AS planting, crop, yield_part,
  coalesce(treatment, '(not named)') AS treatment,
  avg("yield") AS yield_kg_ha, count(*) AS n_rows
FROM site_rows
WHERE "yield" > 0 AND try_cast(planting_date AS DATE) IS NOT NULL
GROUP BY ALL ORDER BY planting;`,

    treatments: `-- One row per treatment: seasons, mean yield and the management recorded
-- for it (all distinct values, in case they change between seasons)
CREATE OR REPLACE TABLE treatments AS
SELECT crop, yield_part, coalesce(treatment, '(not named)') AS treatment,
  count(DISTINCT try_cast(planting_date AS DATE)) AS seasons,
  avg("yield") AS mean_yield_kg_ha,
  bool_or(control_T) AS marked_control,
  string_agg(DISTINCT N_fertilizer::VARCHAR, '; ') AS "N (kg/ha)",
  string_agg(DISTINCT P_fertilizer::VARCHAR, '; ') AS "P (kg/ha)",
  string_agg(DISTINCT K_fertilizer::VARCHAR, '; ') AS "K (kg/ha)",
  string_agg(DISTINCT fertilizer_type, '; ') AS "Fertilizer",
  string_agg(DISTINCT OM_type, '; ') AS "Organic matter",
  string_agg(DISTINCT OM_amount::VARCHAR, '; ') AS "Organic matter (kg/ha)",
  string_agg(DISTINCT crop_rotation, '; ') AS "Rotation",
  string_agg(DISTINCT nullif(intercrops, ''), '; ') AS "Intercrop",
  string_agg(DISTINCT variety, '; ') AS "Variety",
  string_agg(DISTINCT irrigated::VARCHAR, '; ') AS "Irrigated",
  string_agg(DISTINCT mulch::VARCHAR, '; ') AS "Mulch (kg/ha)",
  string_agg(DISTINCT residue_prevcrop::VARCHAR, '; ') AS "Residue (kg/ha)",
  string_agg(DISTINCT land_prep_method, '; ') AS "Tillage",
  string_agg(DISTINCT inoculated::VARCHAR, '; ') AS "Inoculated",
  string_agg(DISTINCT plant_density::VARCHAR, '; ') AS "Plants/ha"
FROM site_rows
WHERE "yield" > 0 AND try_cast(planting_date AS DATE) IS NOT NULL
GROUP BY ALL ORDER BY crop, yield_part, treatment;`,
  };
}

/** Columns of `treatments` that describe management (shown when they differ). */
export const MANAGEMENT = [
  "N (kg/ha)",
  "P (kg/ha)",
  "K (kg/ha)",
  "Fertilizer",
  "Organic matter",
  "Organic matter (kg/ha)",
  "Rotation",
  "Intercrop",
  "Variety",
  "Irrigated",
  "Mulch (kg/ha)",
  "Residue (kg/ha)",
  "Tillage",
  "Inoculated",
  "Plants/ha",
];

/** A linear yield trend is fitted only with at least this many seasons over at
 *  least this many calendar years (bimodal sites have two seasons a year), and
 *  removed only when its 95 % CI excludes zero; otherwise yield minus the mean
 *  is used (Reckling et al. 2021, doi:10.1007/s13593-021-00681-4, test rather
 *  than assume detrending). Pending expert review (CC4A methods advisor). */
export const MIN_TREND_SEASONS = 10;
export const MIN_TREND_YEARS = 10;

/** Two-sided 95 % Student t for df 1–30; 2.04 for df 31–60, 1.98 above. */
const T975 = [
  12.706, 4.303, 3.182, 2.776, 2.571, 2.447, 2.365, 2.306, 2.262, 2.228, 2.201,
  2.179, 2.16, 2.145, 2.131, 2.12, 2.11, 2.101, 2.093, 2.086, 2.08, 2.074,
  2.069, 2.064, 2.06, 2.056, 2.052, 2.048, 2.045, 2.042,
];

/** Paired seasons and mean control yield below which the ratio of means is
 *  flagged (Lajeunesse 2015, doi:10.1890/14-2402.1). Pending expert review. */
export const MIN_PAIRED_SEASONS = 5;
export const LOW_CONTROL_KG_HA = 500;

/** Yields of one crop/yield part as measured, against each treatment's mean
 *  and linear trend, and against a chosen control in the same season. */
export function yieldViewSql(
  crop: string | null,
  part: string | null,
  control: string | null,
) {
  const eq = (col: string, v: string | null) =>
    v == null ? `${col} IS NULL` : `${col} = ${q(v)}`;
  return `-- Yields for one crop and yield part: as measured, against each treatment's
-- own mean and linear trend, and against the control treatment in the same
-- season. A trend is fitted with ${MIN_TREND_SEASONS}+ seasons over ${MIN_TREND_YEARS}+ calendar years and
-- removed only when its 95% CI excludes zero; otherwise yield minus the mean.
CREATE OR REPLACE TABLE yield_view AS
WITH y AS (
  SELECT planting, treatment, yield_kg_ha AS yield, n_rows,
    year(planting) + (dayofyear(planting) - 1) / 365.25 AS t
  FROM outcomes
  WHERE ${eq("crop", crop)} AND ${eq("yield_part", part)}
), ols AS (
  SELECT treatment, count(*) AS seasons,
    count(DISTINCT year(planting)) AS years, avg(yield) AS mean,
    regr_slope(yield, t) AS slope, regr_intercept(yield, t) AS intercept,
    -- standard error of the slope: residual variance over Sxx
    sqrt(greatest(regr_syy(yield, t) - regr_sxy(yield, t) ^ 2
      / regr_sxx(yield, t), 0) / (count(*) - 2) / regr_sxx(yield, t)) AS se
  FROM y GROUP BY treatment
), fit AS (
  SELECT *,
    seasons >= ${MIN_TREND_SEASONS} AND years >= ${MIN_TREND_YEARS} AS trend_fitted,
    coalesce(list_extract([${T975.join(", ")}], seasons - 2),
      CASE WHEN seasons - 2 <= 60 THEN 2.04 ELSE 1.98 END) AS t975
  FROM ols
), trend AS (
  SELECT *,
    trend_fitted AND abs(slope) > t975 * se AS trend_removed
  FROM fit
), ctl AS (
  SELECT planting, yield AS control_yield FROM y
  WHERE ${control == null ? "false" : `treatment = ${q(control)}`}
)
SELECT y.planting, y.treatment, y.yield, y.n_rows, f.seasons, f.years,
  y.yield - f.mean AS vs_mean,
  CASE WHEN f.trend_removed THEN y.yield - (f.intercept + f.slope * y.t)
    WHEN f.trend_fitted THEN y.yield - f.mean END AS vs_trend,
  CASE WHEN f.trend_removed THEN y.yield - (f.intercept + f.slope * y.t) + f.mean
    WHEN f.trend_fitted THEN y.yield END AS detrended,
  f.trend_fitted, f.trend_removed,
  CASE WHEN f.trend_fitted THEN f.slope END AS trend_kg_ha_per_year,
  CASE WHEN f.trend_fitted THEN f.slope - f.t975 * f.se END AS trend_ci_low,
  CASE WHEN f.trend_fitted THEN f.slope + f.t975 * f.se END AS trend_ci_high,
  ctl.control_yield,
  y.yield - ctl.control_yield AS vs_control,
  100 * (y.yield - ctl.control_yield) / ctl.control_yield AS vs_control_pct
FROM y
JOIN trend f USING (treatment)
LEFT JOIN ctl USING (planting)
ORDER BY y.treatment, y.planting;`;
}

export const ORDER = [
  "siteRows",
  "cropSeasons",
  "daily",
  "monthly",
  "annual",
  "outcomes",
  "treatments",
  "seasons",
  "windows",
  "compare",
  "summary",
] as const;
export type StepId = (typeof ORDER)[number];

const TABLE: Record<StepId, string> = {
  siteRows: "site_rows",
  cropSeasons: "crop_seasons",
  daily: "daily",
  monthly: "monthly_normals",
  annual: "annual",
  seasons: "seasons",
  windows: "windows",
  compare: "window_weather",
  summary: "season_summary",
  outcomes: "outcomes",
  treatments: "treatments",
};

export const SETUP = {
  python: [
    `# From the ERA–Carob study site guide, explorer v${EXPLORER_VERSION}`,
    "# pip install duckdb",
    "import duckdb",
    "",
    "# Files pinned to one data revision, so results never change under you.",
    `REV = "${REVISION}"`,
    `BASE = f"https://huggingface.co/datasets/${REPO}/resolve/{REV}"`,
    `OBS = f"{BASE}/${FILES.observations.name}"  # 9.7 MB, or a local copy`,
    `HIST = f"{BASE}/${FILES.history.name}"  # 843 MB; DuckDB reads only this site's parts`,
    "",
    "con = duckdb.connect()",
    'con.execute("INSTALL httpfs; LOAD httpfs;")',
  ],
  r: [
    `# From the ERA–Carob study site guide, explorer v${EXPLORER_VERSION}`,
    '# install.packages(c("duckdb", "DBI", "glue"))',
    "library(DBI)",
    "library(glue)",
    "",
    "# Files pinned to one data revision, so results never change under you.",
    `rev <- "${REVISION}"`,
    `base <- glue("https://huggingface.co/datasets/${REPO}/resolve/{rev}")`,
    `obs <- glue("{base}/${FILES.observations.name}")  # 9.7 MB, or a local copy`,
    `hist <- glue("{base}/${FILES.history.name}")  # 843 MB; DuckDB reads only this site's parts`,
    "",
    "con <- dbConnect(duckdb::duckdb())",
    'dbExecute(con, "INSTALL httpfs; LOAD httpfs;")',
  ],
};

/** Python or R code for the given steps. `withSetup` adds the imports and
 *  file locations so the block runs on its own. The SQL has no braces, so
 *  Python f-strings and glue() substitute only the file paths. */
export function code(
  site: Site,
  ids: StepId[],
  lang: "python" | "r",
  withSetup = false,
  extra: { sql: string; table: string }[] = [],
) {
  const py = lang === "python";
  const sql = steps(site, py ? "{OBS}" : "{obs}", py ? "{HIST}" : "{hist}");
  const run = [...ids.map((id) => sql[id]), ...extra.map((e) => e.sql)].map(
    (s) => {
      const needsPath = s.includes("{");
      return py
        ? `con.execute(${needsPath ? "f" : ""}"""\n${s}\n""")`
        : `dbExecute(con, ${needsPath ? "glue(" : ""}"\n${s}\n"${needsPath ? ")" : ""})`;
    },
  );
  const last = extra.length
    ? extra[extra.length - 1].table
    : TABLE[ids[ids.length - 1]];
  const show = py
    ? [
        `df = con.sql("SELECT * FROM ${last}").df()`,
        "print(df)",
        `df.to_csv("${last}.csv", index=False)`,
      ]
    : [
        `df <- dbGetQuery(con, "SELECT * FROM ${last}")`,
        "print(df)",
        `write.csv(df, "${last}.csv", row.names = FALSE)`,
      ];
  return [
    ...(withSetup
      ? [...SETUP[lang], ""]
      : [
          py
            ? "# continues from the steps above"
            : "# continues from the steps above",
        ]),
    ...run.flatMap((r) => [r, ""]),
    ...show,
  ].join("\n");
}
