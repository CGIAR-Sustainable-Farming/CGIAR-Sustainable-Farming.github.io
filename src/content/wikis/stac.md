---
title: How to use the SFP STAC catalogue
description: Check catalogue coverage, follow links to data and verify what a map represents before using it.
group: Data standards
updated: 2026-12-23
order: 3
---

The Sustainable Farming Data Hub has two ways to find data. Use the
[dataset catalogue](/catalog/) to browse available downloads and partner
resources. Use the
[SpatioTemporal Asset Catalog (STAC) root](/stac/catalog.json) to discover
spatial data by following links in a static JSON file.

## Check what is available

The [discovery list](/catalog.json) includes resources beyond the STAC tree. The
[ERA–Carob R7 collection](/stac/era-carob-r7/collection.json) describes trial
weather. Its core item contains 691,993 site-days and its non-commercial item
contains 2,939. Each links to a different daily file and its own reuse
conditions. The dates bound sparse observations. The collection box spans trial
coordinates and the items have no polygon. Use the files to check coverage at a
site.

### Compare one season with local rainfall history

Download the [Python notebook](/stac/ERA-Carob-climate.ipynb) and open it in
Jupyter with requests, pyarrow and matplotlib. Run it from a directory without
another catalog.json. It follows this site's static links, verifies R7 file
sizes and hashes, and checks every day from planting to harvest. Default
download is about 26 MB. The Nigerian example spans 113 days. Seasonal rainfall
was 751.11 mm against a 1991–2020 average of 721.63 mm for matching windows.
Daily values at file precision sum to 751.13 mm because the seasonal calculation
rounds each day first.

Review [credits and reuse](/wikis/era-carob/) before changing examples. Use the
optional second example only for compatible non-commercial work. The
[Explorer](/era-carob/) reads the published data directly.

Run this example with Python 3. It reads only the root, lists the next available
links and downloads no data files.

```python
import json
from urllib.parse import urljoin
from urllib.request import urlopen

url = "https://cgiar-sustainable-farming.github.io/stac/catalog.json"
with urlopen(url, timeout=20) as response:
    root = json.load(response)
    base = response.geturl()

print(root["id"], root["stac_version"])
links = [link for link in root["links"] if link["rel"] in ("child", "item")]
if not links:
    print("No child or item links. Use the Hub dataset catalogue.")
for link in links:
    print(link["rel"], urljoin(base, link["href"]))
```

The root identifies itself as `sfp` and uses STAC 1.1.0. An empty list is a
valid response. For a network error, check the root link in your browser and
retry. This static catalogue has no search endpoint.

## Follow a collection to a file

1. Open a `child` link. Check the document type. A nested Catalog may contain
   further children. A Collection describes coverage, providers and licence
   terms.
2. Open an `item` link and check its geometry, dates and description. Resolve
   each relative link against the document containing it. Skip `parent`, `root`
   and `self` when descending the tree.
3. Inspect `assets`. Choose a data asset by its role, format and variable.
   Resolve its `href` against the item URL. Check the provider, version and
   reuse terms before downloading.
4. Compare a small sample with the provider's documentation. Check units, scale
   and missing values. Record the collection and item IDs, asset URL, version
   and access date.

For example, ISRIC's total phosphorus map predicts soil concentration at 0–30
cm. Source years describe inputs to one static map. For total phosphorus,
exclude missing cells marked −32768 and read the remaining values directly in
mg/kg. The extractable phosphorus map uses a different scale. Neither map alone
determines a fertiliser dose.

## Propose a dataset

Use the [contribution guide](/contribute/) and
[metadata conventions](/wikis/metadata-conventions/). Include the source,
citation, spatial and temporal coverage, stable file links, access conditions
and licence notices. Check the [review process](/wikis/governance/) before
requesting inclusion. A public download alone does not establish permission to
redistribute the file.
