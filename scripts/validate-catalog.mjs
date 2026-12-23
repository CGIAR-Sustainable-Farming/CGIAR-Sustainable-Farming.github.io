import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  cpSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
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

// Validate the public R7 discovery entry separately from approved records.
const era = resolve(".cache/isric/drafts/era-carob-sf001.yaml");
const review = JSON.parse(
  readFileSync(
    resolve(".cache/isric/reviews/drafts/era-carob-sf001.yaml.json"),
    "utf8",
  ),
);
assert.deepEqual(
  readFileSync(era),
  readFileSync("public/metadata/era-carob-sf001.yaml"),
);
assert.equal(
  review.sha256,
  createHash("sha256").update(readFileSync(era)).digest("hex"),
);
assert.equal(review.authored_with, "cdh-metadata");
const result = review["cdh-metadata-verify"];
assert.equal(result.id, "era-carob-sf001");
assert.ok(result.assets_inspected === 133 && review.score >= 8);
assert.ok(!result.findings.some((f) => f.severity === "HIGH"));

// Keep the pinned CDH implementation and schemas. Install only the runtime
// dependencies of the YAML validator and the Hugging Face checker.
const standard = resolve(".cache/standard");
const runtime = resolve(".cache/validation");
const readVersion = (dir) =>
  JSON.parse(readFileSync(resolve(dir, "package.json"), "utf8")).version;
assert.equal(
  readVersion(standard),
  readVersion("scripts/validator"),
  "Review validation runtime for new CDH version",
);
rmSync(runtime, { recursive: true, force: true });
mkdirSync(runtime, { recursive: true });
for (const file of ["spec", "scripts/validate-yaml.js", "scripts/_ajv.js"])
  cpSync(resolve(standard, file), resolve(runtime, file), { recursive: true });
for (const file of ["package.json", "package-lock.json"])
  cpSync(resolve("scripts/validator", file), resolve(runtime, file));
const options = { cwd: runtime, stdio: "inherit" };
execFileSync("npm", ["ci", "--ignore-scripts"], options);
execFileSync(
  "node",
  [
    "scripts/validate-yaml.js",
    "--profile",
    "spec/schemas/profiles/cdh.schema.json",
    ...(published.length ? [records] : []),
    ...external,
    era,
  ],
  options,
);

// Only the pinned checkout supplies executable code. Approved records are data.
process.env.STANDARD_DIR = options.cwd;
const { checkFiles, assets } = await import(
  "../.cache/isric/.agents/skills/sfp-hugging-face/scripts/check.mjs"
);
const passed = new Set([
  ...(await checkFiles(resolve(".cache/isric"), [...external, era])),
  ...(await checkFiles(resolve(records, ".."), published)),
]);

// Bind rendered downloads to the record that passed verification.
const verified = [];
for (const file of [...external, ...published, era]) {
  const doc = parse(readFileSync(file, "utf8"));
  const page =
    file === era
      ? "/era-carob/"
      : external.includes(file)
        ? `/catalog/isric/${doc.id.replace(/^isric-/, "")}/`
        : `/catalog/${doc.id}/`;
  for (const { url } of assets(doc)) {
    assert.ok(passed.has(url), `Missing Hugging Face check for ${file}`);
    verified.push({ page, url });
  }
}
writeFileSync(".cache/verified-hf.json", JSON.stringify(verified));

// The explorer checks the original route bytes at runtime. Retain their exact serialization.
for (const component of ["era-carob", "era-carob-nc"]) {
  const { manifest, routes } = JSON.parse(
    readFileSync(`src/lib/${component}/routes.json`, "utf8"),
  );
  const root = resolve("public/era-carob/routes", manifest);
  assert.equal(readdirSync(root).length, routes.length);
  for (const [index, hash] of routes.entries()) {
    assert.equal(
      createHash("sha256")
        .update(readFileSync(resolve(root, `${index}.json`)))
        .digest("hex"),
      hash,
    );
  }
}
