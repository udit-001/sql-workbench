// Single asset-sync seam between the component package and docs-site.
//
// The docs site is a separate Astro Starlight module. It never imports from
// src/; it only consumes the public artifacts this script stages:
//   - dist/sql-workbench.js   the released single-file component
//   - standalone.html/js      the existing standalone application
//   - fixtures/*.json         bundled datasets
//   - og-image.png, screenshots
//
// In CI, pages.yml downloads the latest released sql-workbench.js into dist/
// before this runs. Locally, the tracked dist/sql-workbench.js is used. The
// standalone page bundle is built from src/main.ts (same command as the old
// docs page) and its page HTML only has the dev entry rewritten to the
// artifact, matching what build-pages used to do.
import { execFileSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DOCS = join(ROOT, "docs-site");
const PUBLIC = join(DOCS, "public");
const DIST = join(ROOT, "dist");

function fail(message) {
  console.error(`[docs assets] ${message}`);
  process.exit(1);
}

if (!existsSync(join(DIST, "sql-workbench.js"))) {
  fail(
    "dist/sql-workbench.js is missing. Run `npm run build` at the repo root " +
      "(or let Pages download the released artifact) before building the docs.",
  );
}

// Build the standalone page bundle. target=standalone keeps dist/ intact
// (emptyOutDir: false in vite.config.ts), so the component artifact stays.
execFileSync("npm", ["run", "build:page"], { cwd: ROOT, stdio: "inherit" });

if (!existsSync(join(DIST, "standalone.js"))) {
  fail("dist/standalone.js was not produced by `npm run build:page`.");
}

mkdirSync(PUBLIC, { recursive: true });

// Copy the released component verbatim. Docs demos load this file.
cpSync(join(DIST, "sql-workbench.js"), join(PUBLIC, "sql-workbench.js"));
cpSync(join(DIST, "standalone.js"), join(PUBLIC, "standalone.js"));
cpSync(join(ROOT, "public", "og-image.png"), join(PUBLIC, "og-image.png"));

// Standalone page: same markup as the deployed app, with the Vite dev entry
// repointed at the built bundle.
const standaloneSource = readFileSync(join(ROOT, "standalone.html"), "utf8");
const devEntry = '<script type="module" src="/src/main.ts"></script>';
const prodEntry = '<script type="module" src="./standalone.js"></script>';
if (!standaloneSource.includes(devEntry)) {
  fail("standalone.html dev entry missing or drifted.");
}
writeFileSync(
  join(PUBLIC, "standalone.html"),
  standaloneSource.replace(devEntry, prodEntry),
);

cpSync(join(ROOT, "public", "fixtures"), join(PUBLIC, "fixtures"), {
  recursive: true,
});

const screenshots = join(ROOT, "docs", "screenshots");
if (existsSync(screenshots)) {
  cpSync(screenshots, join(PUBLIC, "screenshots"), { recursive: true });
}

// Touch the marker file so package scripts can skip nothing silently; this
// message is the one place that names what was staged.
const stamp = new Date().toISOString();
writeFileSync(join(PUBLIC, ".assets-stamp"), `${stamp}\n`);

const size = (statSync(join(PUBLIC, "sql-workbench.js")).size / (1024 * 1024)).toFixed(2);
console.log(`[docs assets] staged sql-workbench.js (${size} MB), standalone app, fixtures, screenshots`);
