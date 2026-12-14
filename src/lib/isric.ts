// External discovery only. ISRIC holds the rasters and authoritative metadata.
import type { DatasetSummary } from "./catalog";
import { geographyWithParents } from "./vocab";

export const nutrientProject =
  "https://isric.org/projects/soil-nutrient-maps-of-sub-saharan-africa-at-250-m-resolution/";

const layers = [
  {
    slug: "total-phosphorus",
    title: "Total soil phosphorus",
    description:
      "Predicted total phosphorus in the top 30 cm of soil across sub-Saharan Africa. ISRIC does not specify the laboratory methods.",
    identifier: "f72f5698-4a3d-4af2-ae12-a4b1cf151cec",
    file: "af250m_nutrient_p_t_m_agg30cm.tif",
    bytes: 819274536,
    example:
      "633 means 633 mg/kg. Follow ISRIC’s project and dataset units despite the ambiguous “100 ppm” label in the file.",
    conversion: "Read valid pixel values directly in mg/kg (ppm).",
    keywords: ["total P", "total phosphorus"],
  },
  {
    slug: "extractable-phosphorus",
    title: "Extractable soil phosphorus (Mehlich 3)",
    description:
      "Predicted phosphorus extracted by the Mehlich 3 soil test in the top 30 cm across sub-Saharan Africa.",
    identifier: "9ab49037-8827-456f-b819-8e4c84aa22ca",
    file: "af250m_nutrient_p_m_agg30cm.tif",
    bytes: 989219110,
    example: "1,784 ÷ 100 gives 17.84 mg/kg.",
    conversion:
      "Divide valid pixel values by 100 to convert mg/100 kg to mg/kg (ppm). For example, 1,784 represents 17.84 mg/kg.",
    keywords: ["extractable P", "extractable phosphorus", "Mehlich-3", "M3-P"],
  },
];

export const phosphorusMaps = layers.map((layer) => ({
  ...layer,
  url: `/catalog/isric/${layer.slug}/`,
  metadata: `https://data.isric.org/srv/api/records/${layer.identifier}`,
  download: `https://files.isric.org/public/af250m_nutrient/${layer.file}`,
  summary: {
    id: `isric-${layer.slug}`,
    title: layer.title,
    description: layer.description,
    type: "spatial",
    source: "ISRIC – World Soil Information",
    license: "ISRIC terms · see source",
    formats: ["geotiff"],
    access: "open",
    keywords: [
      "Africa SoilGrids",
      "soil nutrients",
      "soil fertility",
      "0–30 cm",
      "ODbL",
      ...layer.keywords,
    ],
    coverage: "Sub-Saharan Africa",
    resolution: "250 m",
    temporal: "Published 2016",
    domains: ["land"],
    commodities: [],
    commodityGroups: [],
    geographies: geographyWithParents("sub-saharan-africa").filter(
      (g) => g !== "world",
    ),
    // WGS84 raster envelope, including masked cells.
    bboxes: [[-29.7296383, -34.9045899, 55.4245283, 28.68291]],
    series: "Africa SoilGrids nutrients",
    updated: "2026-12-14",
  } satisfies DatasetSummary,
}));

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
    datePublished: "2016-12-05",
    spatialCoverage: map.summary.coverage,
    spatialResolutionInMeters: 250,
    isAccessibleForFree: true,
    keywords: map.summary.keywords,
    usageInfo: map.metadata,
    creativeWorkStatus: "External data · Metadata under review",
    distribution: [
      {
        "@type": "DataDownload",
        contentUrl: map.download,
        contentSize: `${map.bytes} bytes`,
        encodingFormat: "image/tiff",
      },
    ],
  };
}
