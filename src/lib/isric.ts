// Only the two explicitly reviewed discovery drafts, separate from approved records.
import { readFileSync } from "node:fs";
import { parse } from "yaml";
import type { DatasetSummary } from "./catalog";
import { geographyWithParents } from "./vocab";

export const nutrientProject =
  "https://isric.org/projects/soil-nutrient-maps-of-sub-saharan-africa-at-250-m-resolution/";

const layers = [
  {
    slug: "total-phosphorus",
    title: "Total soil phosphorus",
    description:
      "Static map of predicted total phosphorus in the top 30 cm of soil across sub-Saharan Africa. ISRIC does not specify the laboratory methods.",
    example:
      "633 means 633 mg/kg. Follow ISRIC’s project and dataset units despite the ambiguous “100 ppm” label in the original file.",
    conversion: "Read valid pixel values directly in mg/kg (ppm).",
    keywords: ["total P", "total phosphorus"],
  },
  {
    slug: "extractable-phosphorus",
    title: "Extractable soil phosphorus (Mehlich 3)",
    description:
      "Static map of predicted Mehlich 3 extractable phosphorus in the top 30 cm of soil across sub-Saharan Africa.",
    example: "1,784 ÷ 100 gives 17.84 mg/kg.",
    conversion:
      "Divide valid pixel values by 100 to convert mg/100 kg to mg/kg (ppm). For example, 1,784 represents 17.84 mg/kg.",
    keywords: ["extractable P", "extractable phosphorus", "Mehlich-3", "M3-P"],
  },
];

export const phosphorusMaps = layers.map((layer) => {
  const id = `isric-${layer.slug}`;
  const record = parse(readFileSync(`.cache/isric/drafts/${id}.yaml`, "utf8"));
  const [cog, original] = record.data;
  const download: string = cog.locations[0].url;
  const [repository, asset] = download.split("/resolve/");
  const revision = asset.split("/")[0];
  return {
    ...layer,
    url: `/catalog/isric/${layer.slug}/`,
    metadata: String(record.citation.url),
    sourceFile: String(original.locations[0].url),
    sourceBytes: Number(original.file_size),
    download,
    bytes: Number(cog.file_size),
    checksum: String(cog.checksum).slice("sha256:".length),
    repository,
    manifest: `${repository}/raw/${revision}/manifest.json`,
    published: String(record.citation.date),
    summary: {
      id,
      title: layer.title,
      description: layer.description,
      type: "spatial",
      source: "ISRIC – World Soil Information",
      license: String(record.license),
      formats: ["cogs", "geotiff"],
      access: "open",
      keywords: [
        "Africa SoilGrids",
        "soil nutrients",
        "soil fertility",
        "0–30 cm",
        "ODbL",
        "COG",
        "Hugging Face",
        ...layer.keywords,
      ],
      coverage: "Sub-Saharan Africa",
      resolution: "250 m",
      temporal: "Static map · 2016",
      domains: ["land"],
      commodities: [],
      commodityGroups: [],
      geographies: geographyWithParents("sub-saharan-africa").filter(
        (g) => g !== "world",
      ),
      // WGS84 raster envelope, including masked cells.
      bboxes: [[-29.7296383, -34.9045899, 55.4245283, 28.68291]],
      series: "Africa SoilGrids nutrients",
      updated: String(record.updated),
    } satisfies DatasetSummary,
  };
});

export type PhosphorusMap = (typeof phosphorusMaps)[number];

export function phosphorusJsonLd(map: PhosphorusMap, site: URL | undefined) {
  const url = new URL(map.url, site).href;
  return {
    "@type": "Dataset",
    "@id": url,
    url,
    name: map.title,
    description: `${map.description} Mask -32768 before use. ${map.conversion}`,
    sameAs: map.metadata,
    creator: { "@type": "Organization", name: map.summary.source },
    datePublished: map.published,
    license: "https://opendatacommons.org/licenses/odbl/1-0/",
    spatialCoverage: map.summary.coverage,
    spatialResolutionInMeters: 250,
    isAccessibleForFree: true,
    keywords: map.summary.keywords,
    usageInfo: map.metadata,
    creativeWorkStatus: "SFP mirror · Metadata under review",
    distribution: [
      {
        "@type": "DataDownload",
        name: "Cloud Optimized GeoTIFF on Hugging Face",
        contentUrl: map.download,
        contentSize: `${map.bytes} bytes`,
        encodingFormat:
          "image/tiff; application=geotiff; profile=cloud-optimized",
      },
      {
        "@type": "DataDownload",
        name: "Original ISRIC GeoTIFF",
        contentUrl: map.sourceFile,
        contentSize: `${map.sourceBytes} bytes`,
        encodingFormat: "image/tiff; application=geotiff",
      },
    ],
  };
}
