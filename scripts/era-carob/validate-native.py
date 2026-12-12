"""Compare published derivatives against an independent native DuckDB daily scan.

Run from the site root with --history /path/to/era-carob-history.parquet.
Uses DuckDB CLI on PATH, or --duckdb. No network or original-file mutations.
"""
import argparse
from datetime import date, timedelta
import json
from pathlib import Path
import subprocess

ap = argparse.ArgumentParser()
ap.add_argument('--history', required=True)
ap.add_argument('--duckdb', default='duckdb')
args = ap.parse_args()
root = Path('public/data/era-carob/calendar-complete-v1')
baselines = [json.loads(p.read_text()) for p in sorted((root/'baselines').glob('*.json'))]
chosen = [next(b for b in baselines if b['signature'][:2] == [7.783, 8.601] and b['signature'][2:4] == ['05-11', '08-31'])]
for predicate in [lambda s: s[4] == 1, lambda s: s[4] == 2, lambda s: '02-29' in s[2:4], lambda s: s[0] < 0]:
    match = next((b for b in baselines if predicate(b['signature'])), None)
    if match and match not in chosen:
        chosen.append(match)
sites = sorted({tuple(b['signature'][:2]) for b in chosen})
site_sql = ','.join(f'({lat!r},{lon!r})' for lat, lon in sites)
path = args.history.replace("'", "''")
sql = f"SELECT latitude,longitude,date,rain_mm,tmin_c,tmax_c FROM read_parquet('{path}') JOIN (VALUES {site_sql}) s(lat,lon) ON latitude=s.lat AND longitude=s.lon ORDER BY latitude,longitude,date;"
result = subprocess.run([args.duckdb, '-json', '-c', sql], check=True, capture_output=True, text=True)
daily = {}
for row in json.loads(result.stdout):
    daily.setdefault((row['latitude'], row['longitude']), {})[date.fromisoformat(row['date'])] = [row['rain_mm'], row['tmin_c'], row['tmax_c']]

def summary(site, start, end):
    days = (end-start).days+1
    rows = [daily[site].get(start+timedelta(days=i), [None]*3) for i in range(days)]
    counts = [sum(row[v] is not None for row in rows) for v in range(3)]
    values = [round(sum(row[v] for row in rows)/(1 if v == 0 else days), 6) if counts[v] == days else None for v in range(3)]
    return days, counts, values

compared = 0
for b in chosen:
    lat, lon, start_md, end_md, offset = b['signature']
    for stored in b['annual']:
        year = stored[0]
        try:
            start = date.fromisoformat(f'{year}-{start_md}')
            end = date.fromisoformat(f'{year+offset}-{end_md}')
        except ValueError:
            assert stored[8] == 'leap-day'
            continue
        if end > date(2020, 12, 31):
            assert stored[8] == 'outside-reference'
            continue
        days, counts, values = summary((lat, lon), start, end)
        assert stored[1:5] == [days, *counts], (b['id'], year)
        for observed, expected in zip(stored[5:8], values):
            assert observed == expected or (observed is not None and expected is not None and abs(observed-expected) <= 0.000002), (b['id'], year, observed, expected)
        compared += 1
actuals = 0
for path in (root/'studies').glob('*.json'):
    for s in json.loads(path.read_text()):
        site = (s['latitude'], s['longitude'])
        if site not in daily:
            continue
        days, counts, values = summary(site, date.fromisoformat(s['planting']), date.fromisoformat(s['harvest']))
        assert s['actual']['days'] == days and s['actual']['counts'] == counts
        for observed, expected in zip(s['actual']['values'], values):
            assert observed == expected or (observed is not None and expected is not None and abs(observed-expected) <= 0.000002)
        actuals += 1
print(json.dumps({'native':'DuckDB daily rows; independent Python sums', 'sites':sites, 'baseline_windows':compared, 'trial_windows':actuals, 'baseline_ids':[b['id'] for b in chosen], 'status':'passed'}, indent=2))
