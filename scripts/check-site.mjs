import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parse } from "yaml";

process.env.STANDARD_DIR = resolve(".cache/standard");
const { isHuggingFace } = await import(
  "../.cache/isric/.agents/skills/sfp-hugging-face/scripts/check.mjs"
);
const verified = JSON.parse(readFileSync(".cache/verified-hf.json", "utf8"));
function checkDownload(page, url) {
  if (!isHuggingFace(url)) return;
  assert.ok(
    verified.some((item) => item.page === page && item.url === url),
    `Unverified Hugging Face distribution on ${page}: ${url}`,
  );
}
const root = resolve("dist");
const files = readdirSync(root, { recursive: true }).filter((f) =>
  f.endsWith(".html"),
);
// Project Pages and the Hub used to compete for the same /era-carob/ prefix.
for (const route of [
  "index.html",
  "practice-climate/index.html",
  "site-guide/index.html",
  "changelog/index.html",
  "Era-report.html",
  "climate/docs/climate_report.html",
  "climate/docs/linkage-guide.html",
]) {
  assert.ok(
    files.includes(`era-carob/${route}`),
    `Missing /era-carob/${route}`,
  );
}
const broken = [];
for (const file of files) {
  const html = readFileSync(resolve(root, file), "utf8");
  if (file.startsWith("catalog/")) {
    for (const [, url] of html.matchAll(
      /href=["'](https?:\/\/[^"']+\/resolve\/[^"']+)["']/gi,
    ))
      checkDownload(`/${file.replace(/index\.html$/, "")}`, url);
  }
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
const catalog = readFileSync("dist/catalog/index.html", "utf8");
const { dataset } = JSON.parse(readFileSync("dist/catalog.json", "utf8"));
for (const item of dataset) {
  for (const entry of [item.distribution ?? []].flat()) {
    if (entry.contentUrl)
      checkDownload(new URL(item.url).pathname, entry.contentUrl);
  }
}
// Both discovery records must prefer immutable COGs and retain the original sources.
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
  const [cog, original] = record.data;
  const url = new URL(cog.locations[0].url);
  const layer = property === "p_t" ? "total" : "mehlich-3";
  assert.equal(url.origin, "https://huggingface.co");
  assert.match(
    url.pathname,
    /^\/datasets\/CGIAR-SFP\/isric-ssa-phosphorus-250m\/resolve\/[a-f0-9]{40}\/data\//,
  );
  assert.ok(
    url.pathname.endsWith(`/isric-ssa-${layer}-phosphorus-0-30cm-250m.cog.tif`),
  );
  assert.equal(url.search, "");
  assert.equal(original.locations[0].url, download);
  assert.equal(
    cog.media_type,
    "image/tiff; application=geotiff; profile=cloud-optimized",
  );
  assert.equal(original.media_type, "image/tiff; application=geotiff");
  assert.match(cog.checksum, /^sha256:[a-f0-9]{64}$/);
  const page = readFileSync(`dist${path}index.html`, "utf8");
  assert.equal(matches[0].distribution.length, 2);
  for (const [i, asset] of record.data.entries()) {
    const dist = matches[0].distribution[i];
    assert.equal(dist.contentSize, `${asset.file_size} bytes`);
    assert.equal(dist.contentUrl, asset.locations[0].url);
    assert.equal(dist.encodingFormat, asset.media_type);
    assert.ok(page.includes(`href="${dist.contentUrl}"`));
  }
  assert.ok(page.includes(cog.checksum.slice(7)));
  assert.ok(page.includes("under metadata review"));
  assert.ok(page.includes(`/vsicurl/${url.href}`));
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
