// Site-wide settings
//
export const SITE_NAME = "Data Hub";
export const SITE_PUBLISHER_NAME = "CGIAR Sustainable Farming Data Hub";
export const SITE_DESCRIPTION =
  "Research data, tools and shared guidance for sustainable farming.";
export const SITE_URL = "https://cgiar-sustainable-farming.github.io";

// CDH org url
export const GITHUB_URL = "https://github.com/CGIAR-Sustainable-Farming";

// This site's own repo for edit/source/Colab links/issues
export const SITE_REPO =
  "CGIAR-Sustainable-Farming/CGIAR-Sustainable-Farming.github.io";

// Agent skills: source repo and the Starlight docs site
export const SKILLS_REPO = "CGIAR-Climate-Data-Hub/skills";
export const SKILLS_SITE = "https://cgiar-climate-data-hub.github.io/skills/";

// Metadata schemas, extensions, and controlled vocabularies
export const STANDARD_REPO = "CGIAR-Climate-Data-Hub/cdh-metadata-standard";

// CDH standard release the catalog page is written against.
export const SCHEMA_SERIES = "v0.5";

// org/repo slug of the catalog metadata repo (record source + data issues)
export const CATALOG_REPO = "CGIAR-Sustainable-Farming/catalog";

export const CDH_CATALOG = "https://cgiar-climate-data-hub.github.io/catalog/";
export const FEATURED_CDH_IDS = [
  "npkgrids",
  "soilgrids-250m",
  "spam2020",
] as const;
