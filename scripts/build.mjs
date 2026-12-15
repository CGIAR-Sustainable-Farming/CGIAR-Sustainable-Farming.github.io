import { execFileSync } from "node:child_process";

import { constants, copyFileSync, mkdirSync } from "node:fs";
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
  copyFileSync(
    `.cache/eraCarob/${report}`,
    destination,
    constants.COPYFILE_EXCL,
  );
}
run("node", ["scripts/check-site.mjs"]);
