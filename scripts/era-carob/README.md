# ERA–Carob browser derivatives

The public explorer uses the four-file float32 distribution at Hugging Face data
commit `131821c7db9f474a36194bb24a6392670be2ecbf`. It serves small, precomputed
seasonal baselines from this site's
`public/data/era-carob/calendar-complete-v1/`. The original Parquet files remain
on Hugging Face. No 843 MB history download or DuckDB startup is required to
view a baseline.

## Reproduce and validate

Use Python with numpy, pandas and pyarrow, and a local copy of the original
observations and history Parquets. The generator verifies their SHA-256 hashes
before processing. Output must be empty; do not overwrite a published version.

```sh
python scripts/era-carob/build_baselines.py --input /path/to/originals --output /path/to/new-output
python scripts/era-carob/test_baselines.py
python scripts/era-carob/validate-native.py --history /path/to/era-carob-history.parquet
node scripts/era-carob/verify-derivatives.mjs
bun run build
```

`validate-native.py` needs DuckDB CLI on PATH, or `--duckdb /path/to/duckdb`. It
independently compares native daily rows with sampled reference and actual trial
windows, including windows spanning one or two year boundaries. The build checks
every derivative hash, study-to-baseline reference and row count.

With Playwright installed separately and the built preview running on port 4327:

```sh
node scripts/era-carob/test-browser.mjs
```

Optional environment variables: `TEST_ORIGIN` for a deployed site, `TEST_OUTPUT`
for evidence output, `PLAYWRIGHT_MODULE` for an existing installation, and
`CHROMIUM_PATH` for an installed browser. Browser checks cover cold and saved
queries, an offline saved result, reload without engine/data requests, filters,
missing and cross-year coverage, mobile layout, catalogue search, cache
clearing, cancellation and denied persistent storage. Timings are observations
from the test connection, not a performance guarantee.

The derivative manifest records inputs, rules and checksums. The 8,679 baselines
cover 2,097 coordinates and 94,844 observations across 207 linked studies. The
study selector covers all 1,823 studies and 357,270 observations, including
studies without linked climate windows. These counts refer to this snapshot
only.

Reference start years are 1991–2020. Month/day and original year offset are
preserved, with inclusive endpoints. Windows ending after 2020 and non-leap
years with a February 29 endpoint are excluded. Each variable requires all daily
values; missing values never become zero. Anomalies require all 30 reference
windows and the actual trial window to be complete. Reference averages otherwise
use complete windows only and show their count. Trial weather is recomputed from
the same float32 history and can differ from independently extracted seasonal
columns in the observations file.

## Browser caching and changes

An IndexedDB LRU cache holds at most 40 MiB of data and results. Keys include
the immutable data commit; derivative keys include the algorithm version. The
full 9.72 MB observation file is fetched and SHA-256 checked once, then
registered in DuckDB-Wasm. Queries use bound parameters and a fixed projection
and row limit. Saved query results can display without starting DuckDB. Cache
denial/eviction falls back to online loading. Offline reuse requires an already
loaded page; this is not an offline-installable app.

For a new data release or calculation change, publish a new derivative directory
and update `REVISION`, `BASE`, derivative cache version, file hash/size and
query cache version as appropriate. Never silently replace a versioned
derivative. The DuckDB worker and WebAssembly binary are bundled locally and
loaded only on the first uncached observation query. Browser HTTP caching
controls their reuse.

The catalogue card is public discovery with an explicit metadata-review status.
It does not promote the descriptive YAML into approved CDH records or STAC.
Original study terms and climate provider attribution still apply to derived
summaries; no blanket dataset licence is assigned here.
