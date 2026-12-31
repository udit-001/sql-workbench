// Assembles the GitHub Pages site in root dist/ from two independent builds:
//
//   1. the docs-site Astro Starlight app (static output in docs-site/dist)
//   2. the released single-file component artifact in dist/sql-workbench.js
//
// The component/standalone/fixtures are staged into docs-site/public by
// scripts/prepare-docs-assets.mjs, which is invoked by `docs-site`'s build
// script. This orchestrator only preserves the downloaded release artifact
// and swaps the docs output into dist/. The component build and release
// workflow are untouched.
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DOCS = join(ROOT, "docs-site");
const DIST = join(ROOT, "dist");
const DOCS_OUT = join(DOCS, "dist");
const COMPONENT = join(DIST, "sql-workbench.js");

if (!existsSync(COMPONENT)) {
  console.error(
    "[build-pages] dist/sql-workbench.js is missing. Run `npm run build` first " +
      "(or let the Pages workflow download the latest release into dist/).",
  );
  process.exit(1);
}

if (!existsSync(join(DOCS, "node_modules"))) {
  console.error(
    "[build-pages] docs-site dependencies are not installed. Run `npm --prefix docs-site install` first.",
  );
  process.exit(1);
}

console.log("[build-pages] building docs-site (Astro Starlight)…");
execFileSync("npm", ["--prefix", "docs-site", "run", "build"], {
  cwd: ROOT,
  stdio: "inherit",
});

if (!existsSync(join(DOCS_OUT, "index.html"))) {
  console.error("[build-pages] docs-site/dist/index.html was not produced.");
  process.exit(1);
}

// Preserve the downloaded release artifact while clearing stale docs output.
for (const entry of readdirSync(DIST)) {
  if (entry === "sql-workbench.js") continue;
  rmSync(join(DIST, entry), { recursive: true, force: true });
}

cpSync(DOCS_OUT, DIST, { recursive: true, force: true });

// docs-site/public staged a copy of sql-workbench.js; it is identical to the
// root artifact, but assert the deployed file is present.
if (!existsSync(COMPONENT)) {
  console.error("[build-pages] dist/sql-workbench.js disappeared during assembly.");
  process.exit(1);
}

mkdirSync(DIST, { recursive: true });
const sizeMb = (statSync(COMPONENT).size / (1024 * 1024)).toFixed(2);
console.log(`[build-pages] assembled dist/ (component ${sizeMb} MB, docs static export)`);
