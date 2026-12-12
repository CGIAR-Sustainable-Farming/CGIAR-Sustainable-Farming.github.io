/** Public discovery entries remain distinct from validated CDH holdings. */
import { readFileSync } from "node:fs";
import { parse } from "yaml";
import type { DatasetSummary } from "./catalog";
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
const index = JSON.parse(
  readFileSync("public/data/era-carob/calendar-complete-v1/index.json", "utf8"),
);
const countries = [
  ...new Set<string>(
    index.studies.flatMap((s: { countries: string[] }) => s.countries),
  ),
];
const slug = (value: string) =>
  value
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
const crops = [
  ...new Set<string>(
    index.studies.flatMap((s: { crops: string[] }) => s.crops),
  ),
];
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
  license: "Source-specific terms; metadata under review",
  source: "ERA and Carob; CHIRPS and ERA5-Land",
  formats: ["parquet"],
  access: "open",
  keywords: [...record.keywords, ...crops],
  coverage: "7,501 trial locations",
  resolution: "Trial sites and seasonal windows",
  temporal: "Snapshot 2026-12-11",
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
export const eraCarobStatus = "Public data · Metadata under review";
