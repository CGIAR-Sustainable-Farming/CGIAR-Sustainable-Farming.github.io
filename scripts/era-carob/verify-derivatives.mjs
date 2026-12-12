import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve("public/data/era-carob/calendar-complete-v1");
const read = (file) => JSON.parse(readFileSync(resolve(root, file), "utf8"));
const manifest = read("manifest.json");
const index = read("index.json");
assert.equal(index.revision, manifest.data_revision);
assert.equal(index.algorithm, manifest.algorithm);
let baselines = 0;
for (const [file, expected] of Object.entries(manifest.files)) {
  const bytes = readFileSync(resolve(root, file));
  assert.equal(bytes.byteLength, expected.bytes, file);
  assert.equal(
    createHash("sha256").update(bytes).digest("hex"),
    expected.sha256,
    file,
  );
  if (!file.startsWith("baselines/")) continue;
  baselines++;
  const data = JSON.parse(bytes);
  assert.equal(data.annual.length, 30, file);
  for (const [i, row] of data.annual.entries()) {
    assert.equal(row[0], 1991 + i, file);
    for (let metric = 0; metric < 3; metric++) {
      const value = row[5 + metric];
      if (value !== null) {
        assert.ok(Number.isFinite(value), file);
        assert.equal(row[2 + metric], row[1], file);
        assert.equal(row[8], null, file);
      }
    }
  }
}
assert.equal(baselines, manifest.counts.baselines);
assert.equal(index.studies.length, manifest.counts.studies);
assert.equal(
  index.studies.reduce((n, study) => n + study.rows, 0),
  357270,
);
let linked = 0;
for (const study of index.studies.filter((s) => s.seasons)) {
  const seasons = read(`studies/${study.id}.json`);
  assert.equal(seasons.length, study.seasons);
  for (const season of seasons) {
    assert.ok(manifest.files[`baselines/${season.baseline}.json`]);
    linked += season.observations;
  }
}
assert.equal(linked, manifest.counts.linked_observations);
console.log(
  `Verified ${Object.keys(manifest.files).length} derivative hashes, ${baselines} baselines and ${linked} linked rows.`,
);
