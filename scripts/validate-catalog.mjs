import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { parse } from "yaml";

const records = resolve(process.env.RECORDS_DIR ?? ".cache/catalog/records");
const published = readdirSync(records, { recursive: true })
  .filter((file) => /\.ya?ml$/i.test(file))
  .map((file) => resolve(records, file));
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
    ...(published.length ? [records] : []),
    ...external,
  ],
  options,
);

// Only the pinned checkout supplies executable code. Approved records are data.
process.env.STANDARD_DIR = options.cwd;
const { checkFiles, assets } = await import(
  "../.cache/isric/.agents/skills/sfp-hugging-face/scripts/check.mjs"
);
const passed = new Set([
  ...(await checkFiles(resolve(".cache/isric"), external)),
  ...(await checkFiles(resolve(records, ".."), published)),
]);

// Bind rendered downloads to the record that passed verification.
const verified = [];
for (const file of [...external, ...published]) {
  const doc = parse(readFileSync(file, "utf8"));
  const page = external.includes(file)
    ? `/catalog/isric/${doc.id.replace(/^isric-/, "")}/`
    : `/catalog/${doc.id}/`;
  for (const { url } of assets(doc)) {
    assert.ok(passed.has(url), `Missing Hugging Face check for ${file}`);
    verified.push({ page, url });
  }
}
writeFileSync(".cache/verified-hf.json", JSON.stringify(verified));
