import index from "./routes.json";

export const REVISION = index.manifest;
export const DATA_COMMIT = "4ed19fadbecf70eac84fcb91c4735feffaa59d32";
export const DATASET =
  "https://huggingface.co/datasets/CGIAR-SFP/era-carob-agronomy";
export const COMPONENT = "core";
const preview =
  import.meta.env.MODE === "test"
  && import.meta.env.PUBLIC_ERA_CAROB_FIXTURE === "combined";
export const BASE = preview
  ? "http://127.0.0.1:48672"
  : DATASET + "/resolve/" + DATA_COMMIT + "/" + COMPONENT;
export const RELEASE = "2026-12-21-core-r7";
export const FILES = {
  observations: {
    name: "era-carob-climate.parquet",
    bytes: 12073384,
    sha: "2f1d1ab18cd6a6fd558322e77b1698c8cbbdba0a6a57e383cb86badd65e96681",
    what: "332,241 agronomic observations with weather coverage flags.",
  },
  daily: {
    name: "era-carob-daily.parquet",
    bytes: 12214537,
    sha: "8e73eba1e402aa91172ae1c856b19084d09a5faa6d522d8cff7a6698b8fae31d",
    what: "Daily weather for linked trials, including 30 days before planting.",
  },
} as const;
