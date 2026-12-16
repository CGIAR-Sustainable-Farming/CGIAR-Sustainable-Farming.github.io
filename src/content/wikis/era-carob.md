---
title: ERA–Carob agronomy and seasonal weather
description: Explore 357,270 agronomic observations, linked seasonal weather and daily climate histories. Public Parquet downloads with versioned metadata.
group: The Hub
updated: 2026-12-16
order: 1
---

Evidence for Resilient Agriculture (ERA) and Carob bring together crop outcomes
and management observations from agricultural studies. This combined snapshot
adds eleven seasonal and preplanting weather fields from CHIRPS v3 rainfall and
ERA5-Land temperature estimates.

**Public data available · SFP metadata under review.** Download and query the
files now. Formal catalogue validation remains pending for compilation
licensing, licensor and citation fields. Source-specific terms apply; no
separate blanket licence has been assigned to this compilation.

[Open dataset card and data viewer](https://huggingface.co/datasets/CGIAR-SFP/era-carob)
· [Download SFP descriptive metadata](/metadata/era-carob-sf001.yaml)

[Open the interactive explorer](/era-carob/) to walk through one study site: its
observations, 30-year climate normals, the weather in each trial season against
matched reference windows, and yields against a control, with the Python and R
code for every step. [Practice × climate](/era-carob/practice-climate/) compares
treatments with their controls across studies against seasonal weather. Both
read the published Parquet files in your browser and cache them on your device.

Read the [dataset guide](/era-carob/climate/docs/linkage-guide.html) for the
file layout and the
[climate linkage report](/era-carob/climate/docs/climate_report.html) for
weather coverage and methods. The draft YAML still points to the retired AgWise
copy of the guide. Use the SFP link above.

## Cite ERA studies

[Evidence for Resilient Agriculture](https://github.com/ERAgriculture/ERA_Agronomy)
·
[Agronomy data guide](https://eragriculture.github.io/ERA_Agronomy/ERA-User-Guide.html)
·
[ERA input bundle, 23 November 2026, issue 94 (17.7 MB)](https://digital-atlas.s3.amazonaws.com/era/data/packaged/era_agronomy_bundle_2026-11-23-issue94.tar.gz)

For `source = 'era'`, group observations by `dataset_id`. Cite the original
study using the publication DOI or web address in `uri`. For example, the finger
millet study `SA0036` gives Sathish as the author and `10.1111/sum.12277` as the
paper DOI. To open a bare DOI, prefix it with `https://doi.org/`. Use this
identifier only for the source paper.

In this snapshot, 4,000 of 110,277 ERA rows lack a publication link. Match
`dataset_id` to `B.Code` in the ERA bundle and use `reference` as an author
clue. If you cannot verify the paper, report the study ID and flag the missing
citation.

## Cite Carob datasets

[Carob project](https://carob-data.org/) ·
[Data collections](https://carob-data.org/data/index.html) ·
[Citation and reuse guidance](https://carob-data.org/data/using.html) ·
[Agronomy archive (ZIP, 6.4 MB)](https://geodata.ucdavis.edu/carob/carob_agronomy-cc.zip)

For `source = 'carob'`, match `dataset_id` to the
[201 original citations and licences](https://huggingface.co/datasets/CGIAR-SFP/era-carob/blob/5b89bb016966edd7dedd90ed82b7e078aa3e90e1/carob-source-terms.json).
Use `data_citation` for each dataset, follow `uri` to the source and check
`license` before reuse. Cite the Carob agronomy compilation with the date you
accessed it alongside each original dataset. For example,
`doi_10.7910_DVN_AMAZXA` identifies
[Vandamme et al.’s rice screening data](https://doi.org/10.7910/DVN/AMAZXA). The
Carob ZIP can change. Check the archive hashes in the
[pinned input manifest](https://github.com/CGIAR-Sustainable-Farming/era-carob/blob/ebe1621c111f2664f48260f2a736b83ac95bf3a1/audit/inputs.json)
when reproducing the snapshot.

## Choose a table

Start with **observations**. Its 357,270 rows include 94,844 with at least one
weather feature, across 9,096 site-seasons. Weather coverage is incomplete;
unlinked agronomic observations remain available.

<div style="overflow-x: auto" role="region" aria-label="Available Parquet downloads" tabindex="0">

| Table           | Download                                                                                                                                                    |        Rows |      Size | Purpose                                                                    |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------: | --------: | -------------------------------------------------------------------------- |
| Observations    | [era-carob-climate.parquet](https://huggingface.co/datasets/CGIAR-SFP/era-carob/resolve/131821c7db9f474a36194bb24a6392670be2ecbf/era-carob-climate.parquet) |     357,270 |   9.72 MB | Agronomic observations and seasonal weather; 362 columns                   |
| Climate linkage | [climate.parquet](https://huggingface.co/datasets/CGIAR-SFP/era-carob/resolve/131821c7db9f474a36194bb24a6392670be2ecbf/climate.parquet)                     |   1,042,344 |   1.76 MB | Long-form feature values, provider versions and linkage windows            |
| Trial weather   | [era-carob-daily.parquet](https://huggingface.co/datasets/CGIAR-SFP/era-carob/resolve/131821c7db9f474a36194bb24a6392670be2ecbf/era-carob-daily.parquet)     |     695,282 |   7.21 MB | Daily rainfall and temperatures at 2,097 sites within linked trial windows |
| Site history    | [era-carob-history.parquet](https://huggingface.co/datasets/CGIAR-SFP/era-carob/resolve/131821c7db9f474a36194bb24a6392670be2ecbf/era-carob-history.parquet) | 208,212,758 | 842.73 MB | Daily history at 7,501 coordinate pairs for seasonal baselines             |

</div>

Sizes use decimal MB. Snapshot **2026-12-11-float32** contains exactly
861,432,520 bytes across these four files. Downloads are pinned to immutable
data revision `131821c7db9f474a36194bb24a6392670be2ecbf`; full anonymous
downloads passed SHA-256 verification.

[Checksums](https://huggingface.co/datasets/CGIAR-SFP/era-carob/resolve/131821c7db9f474a36194bb24a6392670be2ecbf/SHA256SUMS)
·
[Technical manifest](https://huggingface.co/datasets/CGIAR-SFP/era-carob/blob/5b89bb016966edd7dedd90ed82b7e078aa3e90e1/metadata.json)
·
[Download linkage and baseline guide](https://huggingface.co/datasets/CGIAR-SFP/era-carob/resolve/131821c7db9f474a36194bb24a6392670be2ecbf/linkage-guide.html)

## Query with DuckDB

Native DuckDB can read the versioned HTTPS files directly. No S3 mirror is
needed for this access pattern. This query counts observations by source:

```sql
INSTALL httpfs;
LOAD httpfs;

SELECT source, count(*) AS observations
FROM read_parquet(
  'https://huggingface.co/datasets/CGIAR-SFP/era-carob/resolve/131821c7db9f474a36194bb24a6392670be2ecbf/era-carob-climate.parquet'
)
GROUP BY source
ORDER BY source;
```

Expected counts: **246,993 Carob** and **110,277 ERA** observations. Native
DuckDB queries against all four remote files matched local results in checks on
12 December 2026. Filter history by exact coordinates and dates, and select only
needed columns. Selective reads reduce transferred bytes; many range requests
can still make a first query slow. Browser tests confirmed remote reads and
persistent query caching; the [interactive explorer](/era-carob/) runs these
queries in the browser and shows the code for each.

## Interpret and cite the data

- Group studies by `(source, dataset_id)` and identify observations within this
  snapshot by `(source, source_row)`. Repeated outcomes and shared weather do
  not represent independent experiments.
- Weather estimates describe provider grid cells, not field measurements.
  Rainfall excludes irrigation. Nearby plots and multiple treatments may share
  one weather history.
- Historical rainfall begins on 1 January 1981; temperature begins on 2 January 1950.
  History ends on 31 December 2025. Preserve null provider gaps. Require
  complete values for the chosen reference window and report complete seasons.
- History weather uses float32, with float64 coordinates. Trial-weather coverage
  spans linked windows only; it is not a continuous station record.
- Retain original study references and source identifiers. Follow CHIRPS and
  ERA5-Land attribution notices in the
  [pinned dataset card](https://huggingface.co/datasets/CGIAR-SFP/era-carob/blob/9686a29db2dbec4961e9e94064a014f0507c0781/README.md).

Metadata maintainers:
**Brayden Youngberg, Andres Aguilar Ariza, Peter Steward
and Namita Joshi**
(Alliance of Bioversity International and CIAT), and
**Oscar
Vicente Bautista-Cespedes**
(International Institute of Tropical Agriculture). Contact
[Peter Steward](mailto:P.Steward@cgiar.org) for corrections.

The archival dataset DOI, software DOI and CGSpace reporting link remain pending
and represent different resources. For now, identify the hosted snapshot and
data revision alongside original source citations. This discovery page does not
claim a validated CDH catalogue record or STAC release.

[Build software and provenance](https://github.com/CGIAR-Sustainable-Farming/era-carob)
· [SFP metadata review process](/wikis/governance/)
