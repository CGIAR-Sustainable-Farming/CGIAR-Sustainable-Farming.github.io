---
title: ERA–Carob agronomy and daily site weather
description: Explore 343,114 observations in one dataset. Select the core or non-commercial component and check weather coverage and reuse conditions.
group: The Hub
updated: 2026-12-23
order: 1
---

**Public release R7.** Try the [STAC rainfall notebook](/wikis/stac/) for a
reproducible season comparison. One dataset links agronomic observations from
Evidence for Resilient Agriculture (ERA) and Carob to gridded estimates of
rainfall and temperature. Download from
[Hugging Face](https://huggingface.co/datasets/CGIAR-SFP/era-carob-agronomy)
without signing in. Read the
[licensing guide](https://huggingface.co/datasets/CGIAR-SFP/era-carob-agronomy/blob/30b0f350cae52774a069e26564fc2c9cf4fe343f/LICENSING.md)
and
[source index](https://huggingface.co/datasets/CGIAR-SFP/era-carob-agronomy/blob/30b0f350cae52774a069e26564fc2c9cf4fe343f/LICENCE-INDEX.csv)
before sharing results.

| Component                                                                                                                                   | Observations | Seasonal estimates | Explore                                                                                                       |
| ------------------------------------------------------------------------------------------------------------------------------------------- | -----------: | -----------------: | ------------------------------------------------------------------------------------------------------------- |
| [Core](https://huggingface.co/datasets/CGIAR-SFP/era-carob-agronomy/tree/30b0f350cae52774a069e26564fc2c9cf4fe343f/core)                     |      332,241 |             92,796 | [Study sites](/era-carob/) · [Practice × climate](/era-carob/practice-climate/)                               |
| [Non-commercial](https://huggingface.co/datasets/CGIAR-SFP/era-carob-agronomy/tree/30b0f350cae52774a069e26564fc2c9cf4fe343f/non-commercial) |       10,873 |              1,952 | [Study sites](/era-carob/non-commercial/) · [Practice × climate](/era-carob/non-commercial/practice-climate/) |
| **Combined**                                                                                                                                |  **343,114** |         **94,748** | [Metadata draft](/metadata/era-carob-sf001.yaml)                                                              |

## Notebooks

[Core Explorer](https://huggingface.co/datasets/CGIAR-SFP/era-carob-agronomy/blob/30b0f350cae52774a069e26564fc2c9cf4fe343f/core/ERA-Carob-Explorer.ipynb)
·
[Join observations to weather](https://huggingface.co/datasets/CGIAR-SFP/era-carob-agronomy/blob/30b0f350cae52774a069e26564fc2c9cf4fe343f/core/join_observation_climate.ipynb)
·
[Non-commercial component](https://huggingface.co/datasets/CGIAR-SFP/era-carob-agronomy/blob/30b0f350cae52774a069e26564fc2c9cf4fe343f/non-commercial/Non-commercial-review.ipynb)

## Explore a study

Start with the core site guide and choose AC0055 in Nigeria. For the maize trial
at site 3480, ERA source row 6964 has 751.11 mm seasonal rainfall. The 30
comparable 1991–2020 windows average 721.63 mm. The difference is 29.48 mm.
Changing the reference period changes the comparison. Seasonal totals use the
trial linkage. The observation table sums daily rainfall rounded to 0.01 mm. The
Explorer also sums unrounded values, giving 751.13 mm for this example.

In the non-commercial component, sorghum row 6955 in Mali has no observation
date. Select site 5206 and the 145 days from planting to harvest inclusive (4
June to 26 October 1981). Keep the observation date missing.

The component switch keeps the chosen view and resets incompatible site filters.
Daily histories cover 1981–2025. The combined observation and weather coverage
spans 1954–2025. No weather estimate means missing information. Repeated
observations can share one exposure. Practice comparisons are descriptive.

## Cite ERA studies

Use the core study register with source and dataset_id. Retain the publication
citation and the changes made to the source. CIAT licenses its corrected ERA
contribution and original core work under CC BY 4.0. Original publications
retain their own terms. Respect the
[privacy rules](https://huggingface.co/datasets/CGIAR-SFP/era-carob-agronomy/blob/30b0f350cae52774a069e26564fc2c9cf4fe343f/core/PRIVACY.md)
for 4,641 protected observations.

## Cite Carob datasets

Match the component, source and dataset_id to each study. Retain each source
citation, licence, modification statement and disclaimer. Ten non-commercial
studies and covered CIAT adaptations use CC BY-NC-SA 4.0. IFPRI row-level
redistribution and the IITA embargo discrepancy remain unresolved. Retain the
weather notices for each component even for weather-only extracts.

## Cite the compilation

Cedric Ngakou, Namita Joshi, Oscar Vicente Bautista-Cespedes and Peter Steward.
_ERA–Carob agronomy and daily site weather (SF-001)_. Version 2026-12-21-r7.
[Dataset DOI](https://doi.org/10.57967/hf/12670). Cite once across both
components. The [software DOI](https://doi.org/10.5281/zenodo.25372505)
identifies the pipeline and schema documentation.

[Earlier public release](https://huggingface.co/datasets/CGIAR-SFP/era-carob) ·
[Historical linkage guide](/era-carob/climate/docs/linkage-guide.html) ·
[Historical weather report](/era-carob/climate/docs/climate_report.html)
