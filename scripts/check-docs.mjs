// Documentation contract + built-site checks.
//
// 1. API-drift guard: the reference pages must document every token, part,
//    attribute, method, and event the component source exposes. This keeps
//    docs and component in sync without importing component internals into
//    the docs build.
// 2. Built-site guard: every internal link in dist/ resolves to a generated
//    file (or an existing anchor), required assets exist, and Pagefind built
//    a search index.
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DOCS = join(ROOT, "docs-site");
const CONTENT = join(DOCS, "src", "content", "docs");
const DIST = join(ROOT, "dist");
const BASE = "/sql-workbench/";
const failures = [];
const fail = (message) => failures.push(message);

function read(path) {
  return readFileSync(path, "utf8");
}

function walk(dir, predicate, out = []) {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const stats = statSync(full);
    if (stats.isDirectory()) walk(full, predicate, out);
    else if (predicate(full)) out.push(full);
  }
  return out;
}

/* ── 1. API contract checks ─────────────────────────────────────────── */

const stylesCss = read(join(ROOT, "src", "styles.css"));
const appSource = read(join(ROOT, "src", "app.ts"));
const elementSource = read(join(ROOT, "src", "sql-workbench.ts"));

const tokens = new Set([...stylesCss.matchAll(/(--wb-[a-z0-9-]+)\s*:/g)].map((m) => m[1]));
const tokensDoc = read(join(CONTENT, "reference", "css-custom-properties.mdx"));
for (const token of tokens) {
  if (!tokensDoc.includes(token)) fail(`CSS token not documented: ${token}`);
}

const parts = new Set([...appSource.matchAll(/part="([^"]+)"/g)].map((m) => m[1]));
const partsDoc = read(join(CONTENT, "reference", "css-parts.mdx"));
for (const part of parts) {
  if (!partsDoc.includes(part)) fail(`CSS part not documented: ${part}`);
}

const attrs = new Set(
  [...elementSource.matchAll(/(?:getAttribute|hasAttribute)\("([^"]+)"\)/g)].map((m) => m[1]),
);
const attrsDoc = read(join(CONTENT, "reference", "attributes.mdx"));
for (const attr of attrs) {
  if (!attrsDoc.includes(attr)) fail(`HTML attribute not documented: ${attr}`);
}

const classBody = elementSource.slice(
  elementSource.indexOf("export class SqlWorkbench"),
  elementSource.indexOf("if (!customElements"),
);
const methods = new Set();
for (const m of classBody.matchAll(/^\s{2}(?:async\s+)?([a-zA-Z]\w*)\s*\(/gm)) {
  if (!["connectedCallback", "attributeChangedCallback", "disconnectedCallback", "require"].includes(m[1])) {
    methods.add(m[1]);
  }
}
for (const m of classBody.matchAll(/^\s{2}get\s+([a-zA-Z]\w*)\s*\(/gm)) methods.add(m[1]);
const methodsDoc = read(join(CONTENT, "reference", "methods.mdx"));
for (const method of methods) {
  if (!methodsDoc.includes(method)) fail(`Element member not documented: ${method}`);
}

const events = new Set([...elementSource.matchAll(/new CustomEvent\("([^"]+)"/g)].map((m) => m[1]));
const eventsDoc = read(join(CONTENT, "reference", "events.mdx"));
for (const event of events) {
  if (!eventsDoc.includes(event)) fail(`DOM event not documented: ${event}`);
}

const docsPkg = JSON.parse(read(join(DOCS, "package.json")));
const allDeps = { ...docsPkg.dependencies, ...docsPkg.devDependencies };
for (const banned of ["next", "fumadocs-core", "fumadocs-ui", "fumadocs-mdx"]) {
  if (banned in allDeps) fail(`Banned dependency still present in docs-site: ${banned}`);
}

/* ── 2. Required built pages and assets ─────────────────────────────── */

const pages = walk(CONTENT, (file) => file.endsWith(".mdx") || file.endsWith(".md"));
for (const page of pages) {
  const rel = relative(CONTENT, page).replace(/\\/g, "/").replace(/\.(mdx?|md)$/, "");
  const htmlRel = rel === "index" ? "index.html" : `${rel}/index.html`;
  if (!existsSync(join(DIST, htmlRel))) {
    fail(`Docs page was not generated: ${rel} -> ${htmlRel}`);
  }
}

for (const required of [
  "index.html",
  "404.html",
  "standalone.html",
  "standalone.js",
  "sql-workbench.js",
  "og-image.png",
  "favicon.svg",
  "llms.txt",
  "llms-full.txt",
  "llms-small.txt",
  "index.md",
  "features.md",
  "guides/graded-exercises.md",
  "fixtures/ecommerce.json",
  "fixtures/bookshop.json",
  "fixtures/bike-rentals.json",
  "fixtures/food-delivery.json",
  "fixtures/chinook.json",
  "pagefind/pagefind-entry.json",
]) {
  if (!existsSync(join(DIST, required))) fail(`Missing build asset: dist/${required}`);
}

const standaloneHtml = existsSync(join(DIST, "standalone.html"))
  ? read(join(DIST, "standalone.html"))
  : "";
if (standaloneHtml && !standaloneHtml.includes('src="./standalone.js"')) {
  fail("dist/standalone.html does not load ./standalone.js");
}
if (standaloneHtml && !standaloneHtml.includes("standalone.js")) {
  fail("dist/standalone.html missing standalone bundle reference");
}

if (existsSync(join(DIST, "llms-full.txt"))) {
  const llmsFull = read(join(DIST, "llms-full.txt"));
  if (!llmsFull.includes("Creating graded exercises")) {
    fail("dist/llms-full.txt is missing page content");
  }
}

const gradedHtmlPath = join(DIST, "guides", "graded-exercises", "index.html");
if (existsSync(gradedHtmlPath)) {
  const gradedHtml = read(gradedHtmlPath);
  if (!gradedHtml.includes('rel="alternate"') || !gradedHtml.includes("type=\"text/markdown\"")) {
    fail("dist/guides/graded-exercises/index.html is missing the markdown alternate link");
  }
  if (!gradedHtml.includes("page-actions-trigger")) {
    fail("Page Actions dropdown was not rendered on docs pages");
  }
}

/* ── 3. Internal link and asset check ───────────────────────────────── */

const htmlFiles = walk(DIST, (file) => file.endsWith(".html"));
const idCache = new Map();
function idsOf(file) {
  if (!idCache.has(file)) {
    const html = read(file);
    idCache.set(file, new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1])));
  }
  return idCache.get(file);
}

function stripBase(pathname) {
  if (pathname === BASE.slice(0, -1)) return "";
  if (pathname.startsWith(BASE)) return pathname.slice(BASE.length);
  return null;
}

function resolveTarget(pageFile, rawUrl) {
  const [withoutHash, hash = ""] = rawUrl.split("#", 2);
  const pathname = decodeURIComponent(withoutHash.split("?")[0]);
  let file;
  if (pathname.startsWith("/")) {
    const rel = stripBase(pathname);
    if (rel === null) return { bad: "root-relative link missing base prefix" };
    const candidate = join(DIST, rel);
    if (rel === "" || rel.endsWith("/")) file = join(candidate, "index.html");
    else if (existsSync(candidate) && statSync(candidate).isFile()) file = candidate;
    else if (existsSync(join(candidate, "index.html"))) file = join(candidate, "index.html");
    else file = candidate;
  } else {
    file = resolve(dirname(pageFile), pathname);
  }
  if (!existsSync(file) || !statSync(file).isFile()) {
    return { bad: `target not found: ${pathname}` };
  }
  if (hash && file.endsWith(".html") && !idsOf(file).has(hash) && hash !== "_top") {
    return { bad: `missing anchor #${hash} in ${relative(DIST, file)}` };
  }
  return { file };
}

for (const page of htmlFiles) {
  const html = read(page);
  const urls = new Set();
  for (const m of html.matchAll(/\s(?:href|src)="([^"]+)"/g)) urls.add(m[1]);
  for (const raw of urls) {
    if (!raw || raw.startsWith("#")) {
      if (raw.startsWith("#") && raw.length > 1 && !idsOf(page).has(raw.slice(1)) && raw !== "#_top") {
        fail(`${relative(DIST, page)}: missing same-page anchor ${raw}`);
      }
      continue;
    }
    if (/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(raw)) continue; // external, mailto, data, etc.
    const result = resolveTarget(page, raw);
    if (result.bad) fail(`${relative(DIST, page)}: ${raw} — ${result.bad}`);
  }
}

/* ── Result ─────────────────────────────────────────────────────────── */

if (failures.length) {
  console.error("docs check failed:");
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}

console.log(
  `docs check ok: ${pages.length} pages, ${htmlFiles.length} HTML files, ` +
    `${tokens.size} tokens, ${parts.size} parts, ${attrs.size} attributes, ` +
    `${methods.size} members, ${events.size} events, links + search index valid`,
);
