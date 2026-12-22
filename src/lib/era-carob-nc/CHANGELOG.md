All notable changes to the ERA–Carob explorer: the study site guide (at
`/era-carob/`) and practice × climate. Versions follow semantic versioning as
set out in `src/lib/era-carob/version.ts`. Each entry names the data revision
the views read.

## 1.6.0 — R7 release

Data snapshot `2026-12-21-nc-r7` retains the original observations. CIAT
licenses its own supplement adaptations under CC BY-NC-SA 4.0. Keep the
supplement separate and use it only for non-commercial review. Original study,
Carob and weather provider terms apply separately. Exports carry source-specific
credits and provider notices. Downloaded R and Python scripts check the named
local Parquet files before analysis. Calculations are unchanged.

## 1.4.0 — private reader review

Data snapshot `2026-12-21-nc-r7` retains the recorded observations. The
2026-12-19-ciat register supplies study-specific provider notices and scientific
cautions. The reader verifies smaller ranges before caching files and retries a
timed-out range once. Calculations are unchanged.

## 1.3.0 — private subset candidate

Selection-specific credits accompany tables, charts and scripts. The ERA
contribution is CC BY 4.0. Institutional credit remains pending. Unversioned
labels are unchanged.

Data snapshot `2026-12-18-open-core-r1b` excludes 14 Carob source groups
carrying noncommercial terms and 50 IRRI datasets under review. Site identifiers
retain their original values with gaps. Use the separate credits and source
terms with exported values. Rights remain under review. This private candidate
has no blanket licence. The site guide reads verified 1981–2025 history
partitions. Temperature extremes now come from CHIRTS–ERA5. Season comparisons
use the producer's accepted windows. Rainfall ranks give half weight to ties.
Daily exports preserve stored precision and ISO dates. The guide and its R and
Python examples use the same reference and trial years. The site list includes
weather locations without a yield. Descriptive means include recorded zeros.
Percentage and log comparisons flag unsupported values. The separate practice
analysis retains its positive-yield restriction.

## 1.0.1 — 2026-12-14

Data revision `131821c`. Results unchanged.

### Removed

- The original explorer's precomputed baselines
  (`/data/era-carob/calendar-complete-v1/`, 8,889 files) and the scripts that
  built, validated and browser-tested them. Nothing on the site used them after
  1.0.0. They remain in the git history (#3).
- The metadata record's link to the retired baseline manifest. Its explorer link
  now describes the current views.

### Changed

- The catalogue card's country and crop facets now come from a small build-time
  list (`src/lib/era-carob/discovery-facets.json`) taken from the retired index.
  The facets are unchanged.

## 1.0.0 — 2026-12-13

Data revision `131821c`.

### Changed

- **The study site guide is now the explorer at `/era-carob/`.** Links to the
  old `/era-carob/site-guide/` address forward there, with their settings kept.
- The home page and the dataset guide describe the new views.

### Removed

- The original explorer at `/era-carob/` (0.1.0), including its precomputed
  baseline viewer. Links to it now open the study site guide; settings from the
  old explorer are not carried over. The precomputed baseline files and the
  scripts that build and check them are kept for now.

### Added

- Explorer version and this changelog. The version is shown in the tab bar,
  under every PNG download, in the practice × climate comparisons CSV and in the
  Python and R code.

## 0.2.0 — 2026-12-13

Data revision `131821c`. Pull request
[#4](https://github.com/CGIAR-Sustainable-Farming/CGIAR-Sustainable-Farming.github.io/pull/4).

### Added

- **Study site guide.** One site's data and crop seasons, step by step, with the
  Python and R code that reproduces each step.
  - 30-year climate normals, with a choice of 1991–2020 or 1981–2010 as the
    reference period.
  - Each trial season compared with the same calendar window in every reference
    year, using one shared list of rain, dry-spell, temperature and heat
    variables. Thresholds are adjustable.
  - Plot types: a box per season, every reference season as dots, or percentile
    rank. Annual rain can be shown as totals or as the difference from the mean.
  - Weather through one season, as a running total or day by day. A second
    variable can be overlaid or stacked, and up to 4 other trial seasons can be
    added.
  - Yields against a chosen control: the ratio of mean yields and the geometric
    mean of per-season ratios. A flag marks fewer than 5 paired seasons or a low
    control yield. A trend is removed only where its 95% CI excludes zero.
  - Crop hints: growing degree day base temperatures (AquaCrop and WOFOST
    defaults) and CC4A hot-day thresholds (CC4A evidence tables, from Concern
    Worldwide 2017).
- **Practice × climate.** Paired treatment-vs-control comparisons against
  seasonal weather, with tercile summaries, study balance warnings and a
  comparisons CSV.
- PNG and CSV download under each chart, a loading bar with download progress,
  and a tab bar linking the views.

All thresholds and cut-offs are pending expert review.

## 0.1.0 — 2026-12-12

Data revision `131821c`. Pull request
[#3](https://github.com/CGIAR-Sustainable-Farming/CGIAR-Sustainable-Farming.github.io/pull/3).

### Added

- **Explorer** at `/era-carob/`. Precomputed matching-calendar baselines for
  each trial window, and observation queries run in the browser (DuckDB-WASM)
  against the verified observation file. Files and results are cached on the
  device; saved data can be cleared and results exported.
- A searchable catalogue card for ERA–Carob.
