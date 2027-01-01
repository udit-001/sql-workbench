import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, statSync, writeFileSync } from "node:fs";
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

execFileSync("npm", ["run", "build:page"], { cwd: ROOT, stdio: "inherit" });

if (!existsSync(join(DIST, "standalone.js"))) {
  fail("dist/standalone.js was not produced by `npm run build:page`.");
}

mkdirSync(PUBLIC, { recursive: true });

cpSync(join(DIST, "sql-workbench.js"), join(PUBLIC, "sql-workbench.js"));
cpSync(join(DIST, "standalone.js"), join(PUBLIC, "standalone.js"));
cpSync(join(ROOT, "public", "og-image.png"), join(PUBLIC, "og-image.png"));

// The old /standalone.html URL redirects to the Astro playground route; the
// script keeps ?dataset= and hash intact when navigation is script-driven.
const redirect = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>SQL Workbench — Playground</title>
    <link rel="canonical" href="https://udit-001.github.io/sql-workbench/playground/" />
    <meta name="robots" content="noindex" />
    <script>location.replace("./playground/" + location.search + location.hash);</script>
    <meta http-equiv="refresh" content="0; url=./playground/" />
  </head>
  <body>
    <p>This page moved to <a href="/sql-workbench/playground/">the playground</a>.</p>
  </body>
</html>
`;
writeFileSync(join(PUBLIC, "standalone.html"), redirect);

cpSync(join(ROOT, "public", "fixtures"), join(PUBLIC, "fixtures"), {
  recursive: true,
});

const screenshots = join(ROOT, "docs", "screenshots");
if (existsSync(screenshots)) {
  cpSync(screenshots, join(PUBLIC, "screenshots"), { recursive: true });
}

const size = (statSync(join(PUBLIC, "sql-workbench.js")).size / (1024 * 1024)).toFixed(2);
console.log(`[docs assets] staged sql-workbench.js (${size} MB), standalone bundle, fixtures, screenshots`);
