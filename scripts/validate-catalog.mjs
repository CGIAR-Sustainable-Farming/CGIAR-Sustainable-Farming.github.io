import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const records = resolve(process.env.RECORDS_DIR ?? ".cache/catalog/records");
const published = readdirSync(records, { recursive: true }).some((file) =>
  /\.ya?ml$/.test(file),
);
// Validate external listings even when there are no approved SFP records.
// Do not add the draft directory to the approved Astro collection.
const external = ["isric-total-phosphorus", "isric-extractable-phosphorus"].map(
  (id) => {
    const path = resolve(`.cache/isric/drafts/${id}.yaml`);
    const review = JSON.parse(
      readFileSync(`.cache/isric/reviews/drafts/${id}.yaml.json`, "utf8"),
    );
    assert.equal(
      review.sha256,
      createHash("sha256").update(readFileSync(path)).digest("hex"),
    );
    assert.equal(review.authored_with, "cdh-metadata");
    const result = review["cdh-metadata-verify"];
    assert.equal(result.id, id);
    assert.ok(result.assets_inspected === 2 && review.score >= 8);
    assert.ok(!result.findings.some((f) => f.severity === "HIGH"));
    return path;
  },
);

const options = { cwd: resolve(".cache/standard"), stdio: "inherit" };
execFileSync("npm", ["ci", "--ignore-scripts"], options);
execFileSync(
  "node",
  [
    "scripts/validate-yaml.js",
    "--profile",
    "spec/schemas/profiles/cdh.schema.json",
    ...(published ? [records] : []),
    ...external,
  ],
  options,
);
