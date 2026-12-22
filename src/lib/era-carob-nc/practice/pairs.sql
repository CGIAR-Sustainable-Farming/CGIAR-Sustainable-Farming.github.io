-- Practice × climate pairs, derived from era-carob-climate.parquet only.
-- Runs unchanged in DuckDB-WASM (browser) and DuckDB (tests).
-- {{SOURCE}} is replaced with the Parquet path before running.
--
-- A site-season is one dataset, place, crop, yield part and season.
-- A pair compares the mean yield of rows with the practice (T) and without it
-- (C) in the same site-season.
--   loose:  T arm = rows at one practice level; C arm = all control rows.
--          `co_varying` lists other inputs whose values differ between arms.
--   strict: arms must also match P, K, organic matter, mulch, irrigation and
--          variety (the inputs other than the focal practice).

CREATE OR REPLACE TABLE pc_obs AS
SELECT
  source_row,
  source,
  dataset_id,
  reference,
  uri,
  country,
  crop,
  yield_part,
  "yield",
  treatment,
  round(latitude, 4) AS lat,
  round(longitude, 4) AS lon,
  location,
  site,
  planting_date,
  harvest_date,
  season,
  concat_ws('|', source, dataset_id, site_id, coalesce(country::VARCHAR, '∅'),
    coalesce(location::VARCHAR, '∅'), coalesce(site::VARCHAR, '∅'),
    coalesce(round(latitude, 4)::VARCHAR, '∅'),
    coalesce(round(longitude, 4)::VARCHAR, '∅'), coalesce(crop::VARCHAR, '∅'),
    coalesce(yield_part::VARCHAR, '∅'), coalesce(planting_date::VARCHAR, '∅'),
    coalesce(harvest_date::VARCHAR, '∅'), coalesce(season::VARCHAR, '∅'),
    coalesce(era_season_raw::VARCHAR, '∅')) AS ss_key,
  concat_ws('|', source, dataset_id, site_id, coalesce(round(latitude, 4)::VARCHAR, '∅'),
    coalesce(round(longitude, 4)::VARCHAR, '∅'), coalesce(location::VARCHAR, '∅'),
    coalesce(site::VARCHAR, '∅')) AS site_key,
  coalesce(N_fertilizer::VARCHAR, '∅') AS x_N,
  coalesce(P_fertilizer::VARCHAR, '∅') AS x_P,
  coalesce(K_fertilizer::VARCHAR, '∅') AS x_K,
  coalesce(OM_amount::VARCHAR, '∅') AS x_OM,
  coalesce(mulch::VARCHAR, '∅') AS x_mulch,
  coalesce(irrigated::VARCHAR, '∅') AS x_irrigation,
  coalesce(variety::VARCHAR, '∅') AS x_variety,
  N_fertilizer,
  OM_used,
  OM_amount,
  mulch,
  irrigated,
  inoculated,
  season_precip_total,
  season_rainy_days,
  season_dry_days_NDD,
  season_max_dry_spell,
  season_tavg_mean,
  season_tmax_mean,
  season_tmin_mean,
  season_tmax_max,
  season_heat_days_NTx35,
  season_heat_days_NTx40,
  preplanting_precip_total_30d
FROM read_parquet('{{SOURCE}}')
WHERE "yield" > 0 AND weather_status = 'computed';

-- One row per observation and practice it can be classed on.
CREATE OR REPLACE TABLE pc_levels AS
WITH lv AS (
  SELECT *, 'N' AS practice,
    CASE WHEN N_fertilizer > 0 THEN 'T' WHEN N_fertilizer = 0 THEN 'C' END AS arm,
    CASE WHEN N_fertilizer > 0 THEN N_fertilizer::VARCHAR END AS t_level,
    concat_ws('|', x_P, x_K, x_OM, x_mulch, x_irrigation, x_variety) AS strict_extra
  FROM pc_obs
  UNION ALL
  SELECT *, 'OM',
    CASE WHEN OM_amount > 0 THEN 'T' WHEN OM_amount = 0 THEN 'C'
         WHEN OM_used THEN 'T' WHEN NOT OM_used THEN 'C' END,
    CASE WHEN OM_amount > 0 THEN OM_amount::VARCHAR
         WHEN OM_amount IS NULL AND OM_used THEN 'used' END,
    concat_ws('|', x_N, x_P, x_K, x_mulch, x_irrigation, x_variety)
  FROM pc_obs
  UNION ALL
  SELECT *, 'inoculation',
    CASE WHEN inoculated THEN 'T' WHEN NOT inoculated THEN 'C' END,
    CASE WHEN inoculated THEN 'yes' END,
    concat_ws('|', x_N, x_P, x_K, x_OM, x_irrigation, x_variety)
  FROM pc_obs
  UNION ALL
  SELECT *, 'irrigation',
    CASE WHEN irrigated THEN 'T' WHEN NOT irrigated THEN 'C' END,
    CASE WHEN irrigated THEN 'yes' END,
    concat_ws('|', x_N, x_P, x_K, x_OM, x_mulch, x_variety)
  FROM pc_obs
  UNION ALL
  SELECT *, 'mulch',
    CASE WHEN mulch > 0 THEN 'T' WHEN mulch = 0 THEN 'C' END,
    CASE WHEN mulch > 0 THEN mulch::VARCHAR END,
    concat_ws('|', x_N, x_P, x_K, x_OM, x_irrigation, x_variety)
  FROM pc_obs
)
SELECT * FROM lv WHERE arm IS NOT NULL;

-- Arms: loose groups by site-season; strict also by the other inputs.
CREATE OR REPLACE TABLE pc_arms AS
WITH keyed AS (
  SELECT *, 'loose' AS pairing, ss_key AS cell FROM pc_levels
  UNION ALL
  SELECT *, 'strict', ss_key || '#' || strict_extra FROM pc_levels
)
SELECT
  practice, pairing, cell, ss_key, arm, coalesce(t_level, '') AS t_level,
  avg("yield") AS mean_yield,
  count(*) AS n,
  list(source_row ORDER BY source_row) AS source_rows,
  list(DISTINCT x_N) AS v_N, list(DISTINCT x_P) AS v_P,
  list(DISTINCT x_K) AS v_K, list(DISTINCT x_OM) AS v_OM,
  list(DISTINCT x_mulch) AS v_mulch,
  list(DISTINCT x_irrigation) AS v_irrigation,
  list(DISTINCT x_variety) AS v_variety
FROM keyed
GROUP BY ALL;

-- Site-season context: identity, provenance and shared seasonal weather.
CREATE OR REPLACE TABLE pc_seasons AS
SELECT
  ss_key,
  any_value(site_key) AS site_key,
  any_value(source) AS source,
  any_value(dataset_id) AS dataset_id,
  any_value(reference) AS reference,
  any_value(uri) AS uri,
  any_value(country) AS country,
  any_value(crop) AS crop,
  any_value(yield_part) AS yield_part,
  any_value(lat) AS lat,
  any_value(lon) AS lon,
  any_value(location) AS location,
  any_value(site) AS site,
  any_value(planting_date) AS planting_date,
  any_value(harvest_date) AS harvest_date,
  any_value(season) AS season,
  avg(season_precip_total) AS season_precip_total,
  avg(season_rainy_days) AS season_rainy_days,
  avg(season_dry_days_NDD) AS season_dry_days_NDD,
  avg(season_max_dry_spell) AS season_max_dry_spell,
  avg(season_tavg_mean) AS season_tavg_mean,
  avg(season_tmax_mean) AS season_tmax_mean,
  avg(season_tmin_mean) AS season_tmin_mean,
  avg(season_tmax_max) AS season_tmax_max,
  avg(season_heat_days_NTx35) AS season_heat_days_NTx35,
  avg(season_heat_days_NTx40) AS season_heat_days_NTx40,
  avg(preplanting_precip_total_30d) AS preplanting_precip_total_30d,
  bool_or(season_precip_total IS NOT NULL OR season_tmax_mean IS NOT NULL)
    AS has_weather
FROM pc_obs
GROUP BY ss_key;

-- Pairs: each treatment arm against the control arm in the same cell.
CREATE OR REPLACE TABLE pc_pairs AS
SELECT
  t.practice,
  t.pairing,
  t.t_level,
  t.cell AS shared_control_id,
  s.*,
  t.mean_yield AS mean_t,
  c.mean_yield AS mean_c,
  t.n AS n_t,
  c.n AS n_c,
  ln(t.mean_yield / c.mean_yield) AS lnrr,
  t.mean_yield - c.mean_yield AS diff,
  list_filter([
    CASE WHEN list_sort(t.v_N) <> list_sort(c.v_N) THEN 'N' END,
    CASE WHEN list_sort(t.v_P) <> list_sort(c.v_P) THEN 'P' END,
    CASE WHEN list_sort(t.v_K) <> list_sort(c.v_K) THEN 'K' END,
    CASE WHEN list_sort(t.v_OM) <> list_sort(c.v_OM) THEN 'organic matter' END,
    CASE WHEN list_sort(t.v_mulch) <> list_sort(c.v_mulch) THEN 'mulch' END,
    CASE WHEN list_sort(t.v_irrigation) <> list_sort(c.v_irrigation)
      THEN 'irrigation' END,
    CASE WHEN list_sort(t.v_variety) <> list_sort(c.v_variety)
      THEN 'variety' END
  ], x -> x IS NOT NULL AND x <> (CASE t.practice
      WHEN 'OM' THEN 'organic matter' ELSE t.practice END)) AS co_varying,
  t.source_rows AS source_rows_t,
  c.source_rows AS source_rows_c
FROM pc_arms t
JOIN pc_arms c
  ON c.practice = t.practice AND c.pairing = t.pairing AND c.cell = t.cell
  AND c.arm = 'C'
JOIN pc_seasons s ON s.ss_key = t.ss_key
WHERE t.arm = 'T';
