// Run against a built preview or deployed site. Install Playwright separately.
// PLAYWRIGHT_MODULE may point to an existing installation's index.mjs.
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";

const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);
const base = process.env.TEST_ORIGIN ?? "http://127.0.0.1:4327";
const output = process.env.TEST_OUTPUT ?? "/tmp/sfp-explorer-browser";
await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  ...(process.env.CHROMIUM_PATH
    ? { executablePath: process.env.CHROMIUM_PATH }
    : {}),
});
const context = await browser.newContext({
  viewport: { width: 1440, height: 1000 },
  reducedMotion: "reduce",
});
const page = await context.newPage();
const requests = [],
  errors = [];
page.on("request", (r) => requests.push(r.url()));
page.on("pageerror", (e) => errors.push(e.message));
const report = { origin: base, errors };
const ready = () =>
  page
    .locator("#baseline-results")
    .waitFor({ state: "visible", timeout: 30000 });
async function query() {
  await page.locator("#query").click();
  await page.waitForFunction(
    () =>
      /rows shown|Query failed/.test(
        document.querySelector("#query-status").textContent,
      ),
    {},
    { timeout: 180000 },
  );
  const status = await page.locator("#query-status").textContent();
  assert.match(status, /rows shown/);
  return status;
}
try {
  const started = Date.now();
  await page.goto(`${base}/era-carob/`);
  await ready();
  report.firstBaselineMs = Date.now() - started;
  report.initialRequests = [...requests];
  assert.ok(
    !requests.some((u) => /\.wasm|huggingface|\.parquet|engine\./.test(u)),
  );
  assert.equal(await page.locator("#baseline-mean").textContent(), "721.63 mm");
  assert.equal(await page.locator("#trial-value").textContent(), "751.13 mm");
  assert.match(
    await page.locator("#coverage").textContent(),
    /30\/30 complete/,
  );
  await page.screenshot({ path: `${output}/desktop.png`, fullPage: true });
  report.coldQuery = await query();
  assert.equal(await page.locator("#observation-results tbody tr").count(), 10);
  report.rows = await page
    .locator("#observation-results tbody tr")
    .evaluateAll((rows) =>
      rows.map((r) => [...r.children].map((c) => c.textContent)),
    );
  report.warmQuery = await query();
  assert.match(report.warmQuery, /saved result · \d+ ms/);
  await context.setOffline(true);
  report.offlineQuery = await query();
  assert.match(report.offlineQuery, /saved result · \d+ ms/);
  await context.setOffline(false);
  const beforeReload = requests.length;
  await page.reload();
  await ready();
  report.reloadedQuery = await query();
  assert.match(report.reloadedQuery, /saved result · \d+ ms/);
  report.reloadRequests = requests.slice(beforeReload);
  assert.ok(
    !report.reloadRequests.some((u) =>
      /\.wasm|huggingface|\.parquet|engine\.|\/data\/era-carob\//.test(u),
    ),
  );
  await page.locator("#obs-crop").selectOption("maize");
  assert.equal(await page.locator("#observation-results tbody tr").count(), 0);
  await query();
  assert.equal(await page.locator("#observation-results tbody tr").count(), 4);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => scrollTo(0, 0));
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth),
    390,
  );
  await page.screenshot({ path: `${output}/mobile.png`, fullPage: true });
  // A cross-year season has fewer than 30 eligible references: no anomaly.
  await page.locator("#study-search").fill("doi_10.5061_dryad.djh9w0w4m");
  await page.waitForFunction(
    () => document.querySelector("#season").options.length === 156,
  );
  await page.locator("#season").selectOption("25e52bd33fd26f9e4720");
  await ready();
  assert.match(
    await page.locator("#coverage").textContent(),
    /29\/30 complete/,
  );
  assert.equal(await page.locator("#anomaly").textContent(), "Not reported");
  // Exercise the empty-result path with an impossible identifier.
  await page.locator("#study-search").fill("no-such-study-xyz");
  await page.waitForFunction(() =>
    document
      .querySelector("#explorer-status")
      .textContent.includes("No matching studies"),
  );
  assert.equal(await page.locator("#query").isDisabled(), true);
  await page.locator("#study-search").fill("");
  await page.locator("#source").selectOption("carob");
  await page.waitForFunction(() =>
    document
      .querySelector("#explorer-status")
      .textContent.includes("no linked seasonal windows"),
  );
  assert.equal(await page.locator("#baseline-results").isVisible(), false);
  await page.goto(`${base}/catalog/`);
  assert.equal(await page.locator("li[data-dataset]").count(), 4);
  await page.locator("#catalog-search").fill("carob");
  assert.equal(await page.locator("li[data-dataset]:visible").count(), 1);
  assert.equal(await page.locator("#match-count").textContent(), "1");
  assert.match(
    await page.locator("li[data-dataset]:visible").textContent(),
    /METADATA UNDER REVIEW/i,
  );
  assert.equal(
    await page
      .locator('li[data-dataset]:visible a[href="/era-carob/"]')
      .count(),
    1,
  );
  await page.screenshot({
    path: `${output}/catalog-mobile.png`,
    fullPage: true,
  });
  await page.locator("#catalog-search").fill("");
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.screenshot({
    path: `${output}/catalog-desktop.png`,
    fullPage: true,
  });
  await page.goto(`${base}/era-carob/`);
  await ready();
  await page.locator("#clear-cache").click();
  await page.waitForFunction(() =>
    document
      .querySelector("#query-status")
      .textContent.includes("Saved files and results cleared"),
  );
  const cacheCount = await page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const req = indexedDB.open("sfp-era-carob-v1", 1);
        req.onerror = reject;
        req.onsuccess = () => {
          const db = req.result;
          const count = db
            .transaction("entries")
            .objectStore("entries")
            .count();
          count.onsuccess = () => {
            resolve(count.result);
            db.close();
          };
        };
      }),
  );
  assert.equal(cacheCount, 0);
  const denied = await browser.newContext({ reducedMotion: "reduce" });
  await denied.addInitScript(() => {
    indexedDB.open = () => {
      throw new DOMException("Storage denied", "SecurityError");
    };
  });
  const fallback = await denied.newPage();
  fallback.on("pageerror", (e) => errors.push(e.message));
  await fallback.goto(`${base}/era-carob/`);
  await fallback.locator("#baseline-results").waitFor({ state: "visible" });
  await fallback.locator("#query").click();
  assert.equal(await fallback.locator("#study").isDisabled(), true);
  await fallback.locator("#cancel-query").click();
  await fallback.waitForFunction(
    () => !document.querySelector("#query").disabled,
    {},
    { timeout: 180000 },
  );
  assert.match(
    await fallback.locator("#query-status").textContent(),
    /Cancelled/,
  );
  assert.equal(
    await fallback.locator("#observation-results tbody tr").count(),
    0,
  );
  await fallback.locator("#query").click();
  await fallback.waitForFunction(
    () =>
      /rows shown|Query failed/.test(
        document.querySelector("#query-status").textContent,
      ),
    {},
    { timeout: 180000 },
  );
  report.storageDeniedQuery = await fallback
    .locator("#query-status")
    .textContent();
  assert.match(report.storageDeniedQuery, /10 rows shown.*DuckDB query/);
  await denied.close();
  assert.deepEqual(errors, []);
  report.status = "passed";
} finally {
  await writeFile(`${output}/results.json`, JSON.stringify(report, null, 2));
  await browser.close();
}
console.log(JSON.stringify(report, null, 2));
