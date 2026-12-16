import assert from "node:assert/strict";
import { existsSync, lstatSync, readdirSync, readFileSync } from "node:fs";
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
const paths = readdirSync(root, { recursive: true });
// Pages needs hidden files for discovery. Reject unexpected hidden output
// and symlinks before the uploader can archive anything outside dist.
const skillRoot = ".well-known/agent-skills";
const skillIndex = `${skillRoot}/index.json`;
const { skills } = JSON.parse(readFileSync(resolve(root, skillIndex), "utf8"));
assert.ok(skills.length, "No skills in discovery index");
const allowed = new Set([
  ".well-known",
  ".well-known/api-catalog",
  skillRoot,
  skillIndex,
]);
for (const { url } of skills) {
  assert.match(
    url,
    /^\/\.well-known\/agent-skills\/[a-z0-9][a-z0-9-]*(?:\.tar\.gz|\/SKILL\.md)$/,
  );
  assert.ok(paths.includes(url.slice(1)), `Missing skill: ${url}`);
  const id = url.split("/")[3].replace(/\.tar\.gz$/, "");
  allowed.add(`${skillRoot}/${id}`);
  allowed.add(`${skillRoot}/${id}/SKILL.md`);
  allowed.add(`${skillRoot}/${id}.tar.gz`);
}
for (const path of paths) {
  assert.ok(
    !lstatSync(resolve(root, path)).isSymbolicLink(),
    `Unexpected symlink: ${path}`,
  );
  if (/(^|\/)\./.test(path))
    assert.ok(allowed.has(path), `Unexpected hidden path: ${path}`);
}
const files = paths.filter((f) => f.endsWith(".html"));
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
const targets = new Map();
for (const file of files) {
  const html = readFileSync(resolve(root, file), "utf8");
  const ids = [...html.matchAll(/\s(?:id|name)="([^"]+)"/g)].map((m) => m[1]);
  targets.set(resolve(root, file), new Set(ids));
}
for (const file of files) {
  const html = readFileSync(resolve(root, file), "utf8");
  for (const [, path, fragment] of html.matchAll(
    /\shref="(\/[^"#?]*)?#([^"]+)"/g,
  )) {
    if (
      path?.startsWith("//")
      || fragment === "top"
      || fragment.startsWith(":~:")
    )
      continue;
    const target = resolve(root, path ? `.${decodeURIComponent(path)}` : file);
    const ids =
      targets.get(target) ?? targets.get(resolve(target, "index.html"));
    if (ids && !ids.has(decodeURIComponent(fragment)))
      broken.push(`${file}: ${path ?? ""}#${fragment}`);
  }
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
const eraDraft = parse(
  readFileSync("dist/metadata/era-carob-sf001.yaml", "utf8"),
);
const guide =
  "https://cgiar-sustainable-farming.github.io/era-carob/climate/docs/linkage-guide.html";
assert.ok(
  eraDraft.additional_links.some(({ url }) => url === guide),
  "Missing SFP linkage guide URL",
);
assert.ok(existsSync(resolve(root, "." + new URL(guide).pathname)));
assert.ok(
  !readFileSync("dist/wikis/cloud-optimizing-data/index.html", "utf8").includes(
    "https://duckdb.org/docs/stable/data/parquet/overview.html#partial-reading",
  ),
  "DuckDB redirect drops the partial-reading fragment",
);
const catalog = readFileSync("dist/catalog/index.html", "utf8");
for (const href of [
  "/era-carob/",
  "/wikis/era-carob/#cite-era-studies",
  "/wikis/era-carob/#cite-carob-datasets",
  "https://github.com/ERAgriculture/ERA_Agronomy",
  "https://carob-data.org/",
  "https://carob-data.org/data/index.html",
])
  assert.ok(
    catalog.includes(`href="${href}"`),
    `Missing catalogue link: ${href}`,
  );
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
