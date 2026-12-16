import { execFileSync } from "node:child_process";

import {
  constants,
  copyFileSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { dirname } from "node:path";

const run = (command, args) =>
  execFileSync(command, args, {
    stdio: "inherit",
    env: {
      ...process.env,
      RECORDS_DIR: process.env.RECORDS_DIR ?? ".cache/catalog/records",
      SKILLS_DIR: process.env.SKILLS_DIR ?? ".cache/skills/.agents/skills",
    },
  });
run("node", ["scripts/prepare-upstream.mjs"]);
run("bun", ["run", "ci"]);
run("node", ["scripts/validate-catalog.mjs"]);
run("bun", ["run", "astro", "check"]);
run("bun", ["run", "astro", "build"]);
// Only publish reviewed reports, never the repository tree or a second explorer.
// Fail on a route collision instead of replacing Astro output.
for (const report of [
  "Era-report.html",
  "climate/docs/climate_report.html",
  "climate/docs/linkage-guide.html",
]) {
  const destination = `dist/era-carob/${report}`;
  mkdirSync(dirname(destination), { recursive: true });
  const source = `.cache/eraCarob/${report}`;
  if (report === "Era-report.html") {
    // The historical renderer left section 1 as a paragraph and prefixed
    // the five TOC links with numbers missing from the rendered heading IDs.
    const html = readFileSync(source, "utf8")
      .replace(
        "<p># 1- ERA data Description</p>",
        '<h2 id="era-data-description">1- ERA data Description</h2>',
      )
      .replace(/href="#id_[1-5]-+([a-z-]+)"/g, 'href="#$1"');
    writeFileSync(destination, html, { flag: "wx" });
  } else {
    copyFileSync(source, destination, constants.COPYFILE_EXCL);
  }
}
run("node", ["scripts/check-site.mjs"]);
