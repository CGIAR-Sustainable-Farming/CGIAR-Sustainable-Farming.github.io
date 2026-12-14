# ERA–Carob explorer scripts

The explorer (`/era-carob/` study site guide and `/era-carob/practice-climate/`)
reads only the published Parquet files at Hugging Face data commit
`131821c7db9f474a36194bb24a6392670be2ecbf` and computes everything in the
browser with DuckDB-WASM. The site holds no derived data files. Its version and
changelog are in `src/lib/era-carob/version.ts` and
`src/lib/era-carob/CHANGELOG.md`.

## Test the practice × climate SQL

`test_practice_pairs.py` runs `src/lib/era-carob/practice/pairs.sql`, the same
SQL the browser runs, on small fixtures. Give it the published observations file
to also check the golden counts:

```sh
python scripts/era-carob/test_practice_pairs.py [path/to/era-carob-climate.parquet]
```

It needs Python with `duckdb`.

## Browser caching

The 9.72 MB observation file is fetched and SHA-256 checked once, then kept in
IndexedDB. The study site guide reads one site's daily history from the 843 MB
history file in yearly blocks and caches those blocks too. Cache keys include
the data commit. For a new data release, update `REVISION` and the file hash and
size in `src/lib/era-carob/cache.ts`, `engine.ts` and `site/sql.ts`.

## Retired in explorer 1.0.1

The precomputed `calendar-complete-v1` baselines and their build, validation and
browser-test scripts served the original explorer (0.1.0), which 1.0.0 replaced.
They remain in the git history (pull request #3).

The catalogue card is public discovery with an explicit metadata-review status.
It does not promote the descriptive YAML into approved CDH records or STAC.
Original study terms and climate provider attribution still apply; no blanket
dataset licence is assigned here.
