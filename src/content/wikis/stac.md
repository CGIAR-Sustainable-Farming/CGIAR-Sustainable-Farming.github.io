---
title: How to use the SFP STAC catalogue
description: Check catalogue coverage, follow links to data and verify what a map represents before using it.
group: Data standards
updated: 2026-12-18
order: 3
---

The Sustainable Farming Data Hub has two ways to find data. Use the
[dataset catalogue](/catalog/) to browse available downloads and partner
resources. Use the
[SpatioTemporal Asset Catalog (STAC) root](/stac/catalog.json) to discover
spatial data by following links in a static JSON file.

## Check what is available

On 18 December 2026, the [discovery list](/catalog.json) had six entries. These
were ERA–Carob, ISRIC total and extractable phosphorus, NPKGRIDS, SoilGrids 2.0
and MAPSPAM 2020. The public STAC root had no collections or items. A dataset
can be available from its provider while its STAC metadata is under review.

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
