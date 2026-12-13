"""Tests for src/lib/era-carob/practice/pairs.sql (the SQL the browser runs).

Fixture tests always run. Golden counts run when the published
era-carob-climate.parquet is given:

    python scripts/era-carob/test_practice_pairs.py [path/to/era-carob-climate.parquet]
"""

import sys
import tempfile
from pathlib import Path

import duckdb

SQL = (Path(__file__).parents[2] / "src/lib/era-carob/practice/pairs.sql").read_text()
SHA = "065c91e42f3aaf5dcd3606f674f31914f3568776076ca2664130372659f09501"
INDICATORS = [
    "season_precip_total", "season_rainy_days", "season_dry_days_NDD",
    "season_max_dry_spell", "season_tavg_mean", "season_tmax_mean",
    "season_tmin_mean", "season_tmax_max", "season_heat_days_NTx35",
    "season_heat_days_NTx40", "preplanting_precip_total_30d",
]


def run(path):
    con = duckdb.connect()
    con.execute(SQL.replace("{{SOURCE}}", str(path)))
    return con


def fixture(tmp):
    # One site-season: N 0 / 60 / 120; the N 120 arm also differs in P.
    rows = [
        (1, 0.0, 20.0, 1000.0),
        (2, 0.0, 20.0, 1100.0),
        (3, 60.0, 20.0, 1500.0),
        (4, 120.0, 40.0, 2100.0),
    ]
    con = duckdb.connect()
    values = ",".join(
        f"({r},'carob','d1','ref','u','KE','maize','grain',{y},'t{r}',-1.0,36.0,"
        f"'loc','s','2020-03-01','2020-07-01',NULL,NULL,FALSE,{n},{p},10.0,NULL,"
        f"NULL,NULL,FALSE,NULL,NULL,'v1',"
        + ",".join(["300.0"] + ["1.0"] * 10)
        + ")"
        for r, n, p, y in rows
    )
    out = Path(tmp) / "fixture.parquet"
    con.execute(f"""
      COPY (SELECT * FROM (VALUES {values}) t(
        source_row, source, dataset_id, reference, uri, country, crop, yield_part,
        "yield", treatment, latitude, longitude, location, site, planting_date,
        harvest_date, season, era_season_raw, location_id, N_fertilizer,
        P_fertilizer, K_fertilizer, OM_amount, OM_used, mulch, irrigated,
        inoculated, control_T, variety, {",".join(INDICATORS)}))
      TO '{out}' (FORMAT parquet)""")
    return out


def test_fixture():
    with tempfile.TemporaryDirectory() as tmp:
        con = run(fixture(tmp))
        got = con.sql("""
          SELECT pairing, t_level, n_t, n_c, round(mean_c, 1), round(lnrr, 4),
                 co_varying
          FROM pc_pairs WHERE practice = 'N' ORDER BY pairing, t_level""").fetchall()
    loose = [r for r in got if r[0] == "loose"]
    strict = [r for r in got if r[0] == "strict"]
    # Loose: two arms share one control of two rows (mean 1050).
    assert [r[1] for r in loose] == ["120.0", "60.0"], loose
    assert all(r[3] == 2 and r[4] == 1050.0 for r in loose), loose
    assert dict((r[1], r[6]) for r in loose) == {"120.0": ["P"], "60.0": []}, loose
    assert dict((r[1], r[5]) for r in loose)["60.0"] == round(
        __import__("math").log(1500 / 1050), 4)
    # Strict: the arm that differs in P has no matching control.
    assert [r[1] for r in strict] == ["60.0"], strict
    assert strict[0][6] == [], strict


def test_golden(path):
    import hashlib

    digest = hashlib.sha256(Path(path).read_bytes()).hexdigest()
    assert digest == SHA, f"unexpected input {digest}"
    con = run(path)
    counts = dict(
        ((p, m), (cells, ds))
        for p, m, cells, ds in con.sql("""
          SELECT practice, pairing,
            count(DISTINCT shared_control_id) FILTER (has_weather),
            count(DISTINCT dataset_id) FILTER (has_weather)
          FROM pc_pairs GROUP BY ALL""").fetchall()
    )
    # 825 / 894 in the 12 Dec pandas check, which dropped 4 site-seasons of
    # doi_10.5061_dryad.mf42f that have no country; SQL keeps them.
    assert counts[("N", "strict")] == (829, 16), counts
    assert counts[("N", "loose")] == (898, 24), counts
    assert counts[("OM", "strict")] == (431, 8), counts
    assert counts[("inoculation", "strict")] == (495, 7), counts
    # Every strict site-season also appears in loose.
    missing = con.sql("""
      SELECT count(*) FROM (
        SELECT DISTINCT practice, ss_key FROM pc_pairs WHERE pairing = 'strict'
        EXCEPT
        SELECT DISTINCT practice, ss_key FROM pc_pairs WHERE pairing = 'loose')
    """).fetchone()[0]
    assert missing == 0, missing
    # Traceability: recompute one pair from its source rows.
    # source_row is unique only within a source (ERA and Carob both count).
    pr = con.sql("""
      SELECT source_rows_t, source_rows_c, lnrr, source FROM pc_pairs
      WHERE practice = 'N' AND pairing = 'strict' AND has_weather
      ORDER BY shared_control_id, t_level LIMIT 1""").fetchone()
    mean = lambda rows: con.execute(
        f"SELECT avg(\"yield\") FROM read_parquet('{path}') WHERE source = ? "
        f"AND source_row IN ({','.join(map(str, rows))}) AND \"yield\" > 0",
        [pr[3]]).fetchone()[0]
    import math

    assert abs(math.log(mean(pr[0]) / mean(pr[1])) - pr[2]) < 1e-9


if __name__ == "__main__":
    test_fixture()
    print("fixture ok")
    if len(sys.argv) > 1:
        test_golden(sys.argv[1])
        print("golden ok")
