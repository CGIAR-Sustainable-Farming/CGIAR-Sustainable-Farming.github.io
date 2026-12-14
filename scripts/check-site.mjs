import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parse } from "yaml";

const root = resolve("dist");
const files = readdirSync(root, { recursive: true }).filter((f) =>
  f.endsWith(".html"),
);
const broken = [];
for (const file of files) {
  const html = readFileSync(resolve(root, file), "utf8");
  for (const match of html.matchAll(
    /(?:href|src)="(\/[^"#?]*)(?:[?#][^"]*)?"/g,
  )) {
    const url = decodeURIComponent(match[1]);
    if (url.startsWith("//")) continue;
    const target = resolve(root, `.${url}`);
    if (!existsSync(target) && !existsSync(resolve(target, "index.html")))
      broken.push(`${file}: ${url}`);
  }
}
assert.equal(
  broken.length,
  0,
  `Broken local links:\n${[...new Set(broken)].join("\n")}`,
);
// Both external maps must be searchable and resolve directly to distinct ISRIC assets.
const catalog = readFileSync("dist/catalog/index.html", "utf8");
const { dataset } = JSON.parse(readFileSync("dist/catalog.json", "utf8"));
for (const [slug, property, conversion] of [
  ["total-phosphorus", "p_t", "directly in mg/kg"],
  ["extractable-phosphorus", "p", "Divide valid pixel values by 100"],
]) {
  const path = `/catalog/isric/${slug}/`;
  const download = `https://files.isric.org/public/af250m_nutrient/af250m_nutrient_${property}_m_agg30cm.tif`;
  assert.ok(catalog.includes(`href="${path}"`), path);
  const matches = dataset.filter((item) => new URL(item.url).pathname === path);
  assert.equal(matches.length, 1);
  const record = parse(
    readFileSync(`.cache/isric/drafts/isric-${slug}.yaml`, "utf8"),
  );
  assert.equal(matches[0].sameAs, record.citation.url);
  assert.equal(matches[0].datePublished, record.citation.date);
  assert.equal(record.data[0].locations[0].url, download);
  assert.equal(record.data[0].media_type, "image/tiff; application=geotiff");
  assert.equal(
    matches[0].distribution[0].contentSize,
    `${record.data[0].file_size} bytes`,
  );
  assert.equal(matches[0].distribution[0].contentUrl, download);
  const page = readFileSync(`dist${path}index.html`, "utf8");
  assert.ok(page.includes(`href="${download}"`));
  assert.ok(page.includes("non-COG") && page.includes("under metadata review"));
  assert.ok(page.includes(conversion) && page.includes("-32768"));
}
const stac = JSON.parse(readFileSync("dist/stac/catalog.json", "utf8"));
assert.equal(stac.type, "Catalog");
assert.equal(stac.id, "sfp");
const home = readFileSync("dist/index.html", "utf8");
assert.match(home, /Sustainable Farming/);
assert.match(home, /under review/);
assert.ok(!home.includes("Climate evidence,"));
const provenance = JSON.parse(
  readFileSync("dist/upstream-provenance.json", "utf8"),
);
for (const source of Object.values(provenance.sources))
  assert.match(source.commit, /^[a-f0-9]{40}$/);
console.log(
  `Verified ${files.length} pages, local links and upstream provenance.`,
);
