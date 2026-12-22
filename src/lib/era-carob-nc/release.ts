import index from "./routes.json";

export const REVISION = index.manifest;
export const DATA_COMMIT = "4ed19fadbecf70eac84fcb91c4735feffaa59d32";
export const DATASET =
  "https://huggingface.co/datasets/CGIAR-SFP/era-carob-agronomy";
export const COMPONENT = "non-commercial";
const preview =
  import.meta.env.MODE === "test"
  && import.meta.env.PUBLIC_ERA_CAROB_FIXTURE === "combined";
export const BASE = preview
  ? "http://127.0.0.1:48674"
  : DATASET + "/resolve/" + DATA_COMMIT + "/" + COMPONENT;
export const RELEASE = "2026-12-21-nc-r7";
export const FILES = {
  observations: {
    name: "observations.parquet",
    bytes: 548004,
    sha: "606b4145187348cbc0bdefeb32f2a30aa2bc2b326bdfcb6287d1ab13821fcc74",
    what: "10,873 non-commercial research observations from ten Carob studies.",
  },
  daily: {
    name: "trial-weather.parquet",
    bytes: 204161,
    sha: "18b76d8f051faaa794f52342862f8a4b0f104ce2d20a9977c64581022388d932",
    what: "2,939 days associated with eligible trials at four sites.",
  },
} as const;
