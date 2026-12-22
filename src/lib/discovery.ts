/** Public discovery entries remain distinct from validated CDH holdings. */
import { readFileSync } from "node:fs";
import { parse } from "yaml";
import type { DatasetSummary } from "./catalog";
import facets from "./era-carob/discovery-facets.json";
import {
  commodity,
  commodityWithParents,
  geographyBboxes,
  geographyWithParents,
  isCommodityGroup,
} from "./vocab";

const record = parse(
  readFileSync("public/metadata/era-carob-sf001.yaml", "utf8"),
);
// Countries and crops of the weather-linked studies (search facets).
const countries: string[] = facets.countries;
const slug = (value: string) =>
  value
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
const crops: string[] = facets.crops;
const commodities = [
  ...new Set(
    crops
      .map(slug)
      .filter((id) => commodity(id))
      .flatMap(commodityWithParents),
  ),
];
const countryIds = countries.map(slug);
export const eraCarob: DatasetSummary = {
  id: record.id,
  title: record.title,
  description: record.description,
  type: "tabular",
  license: "Source-specific terms · includes CC BY-NC-SA 4.0",
  source: "ERA and Carob · CHIRPS, CHIRTS–ERA5 and ERA5-Land",
  formats: ["parquet"],
  access: record.access === "public" ? "open" : "restricted",
  keywords: [...record.keywords, ...crops],
  coverage: "7,453 site history IDs",
  resolution: "Trial sites and seasonal windows",
  temporal: "1954–2025 · R7",
  domains: record.cdh.domain,
  commodities,
  commodityGroups: commodities.filter(isCommodityGroup),
  geographies: [...new Set(countryIds.flatMap(geographyWithParents))].filter(
    (id) => id !== "world",
  ),
  bboxes: geographyBboxes(countryIds),
  series: undefined,
  updated: record.updated,
};
export const eraCarobUrl = "/era-carob/";
export const eraCarobStatus = "Public R7 · Source-specific terms";
