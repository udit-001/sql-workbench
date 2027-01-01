import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DOCS = join(ROOT, "docs-site");
const CONTENT = join(DOCS, "docs");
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

const stylesCss = read(join(ROOT, "src", "styles.css"));
const appSource = read(join(ROOT, "src", "app.ts"));
const elementSource = read(join(ROOT, "src", "sql-workbench.ts"));

const tokens = new Set([...stylesCss.matchAll(/(--wb-[a-z0-9-]+)\s*:/g)].map((m) => m[1]));
const tokensDoc = read(join(CONTENT, "reference", "css-custom-properties.md"));
for (const token of tokens) {
  if (!tokensDoc.includes(token)) fail(`CSS token not documented: ${token}`);
}

const parts = new Set([...appSource.matchAll(/part="([^"]+)"/g)].map((m) => m[1]));
const partsDoc = read(join(CONTENT, "reference", "css-parts.md"));
for (const part of parts) {
  if (!partsDoc.includes(part)) fail(`CSS part not documented: ${part}`);
}

const attrs = new Set(
  [...elementSource.matchAll(/(?:getAttribute|hasAttribute)\("([^"]+)"\)/g)].map((m) => m[1]),
);
const attrsDoc = read(join(CONTENT, "reference", "attributes.md"));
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
const methodsDoc = read(join(CONTENT, "reference", "methods.md"));
for (const method of methods) {
  if (!methodsDoc.includes(method)) fail(`Element member not documented: ${method}`);
}

const events = new Set([...elementSource.matchAll(/new CustomEvent\("([^"]+)"/g)].map((m) => m[1]));
const eventsDoc = read(join(CONTENT, "reference", "events.md"));
for (const event of events) {
  if (!eventsDoc.includes(event)) fail(`DOM event not documented: ${event}`);
}

const docsPkg = JSON.parse(read(join(DOCS, "package.json")));
const allDeps = { ...docsPkg.dependencies, ...docsPkg.devDependencies };
for (const banned of [
  "next",
  "fumadocs-core",
  "fumadocs-ui",
  "fumadocs-mdx",
  "@astrojs/starlight",
  "starlight-llms-txt",
  "starlight-llm-actions",
]) {
  if (banned in allDeps) fail(`Banned dependency still present in docs-site: ${banned}`);
}

const pages = walk(CONTENT, (file) => file.endsWith(".mdx") || file.endsWith(".md")).map((file) =>
  relative(CONTENT, file).replace(/\\/g, "/").replace(/\.(mdx?|md)$/, ""),
);
const manifest = JSON.parse(read(join(CONTENT, "docs.json")));
const navSlugs = [];
const walkMenu = (items = []) => {
  for (const item of items) {
    if (typeof item === "string") navSlugs.push(item);
    else if (item?.slug) navSlugs.push(item.slug);
    else if (item?.type === "submenu") walkMenu(item.items);
  }
};
for (const group of manifest.menu || []) walkMenu(group.items);

for (const slug of navSlugs) {
  if (!pages.includes(slug)) fail(`docs.json lists missing page: ${slug}`);
}
for (const slug of pages) {
  if (!navSlugs.includes(slug)) fail(`Doc page is not listed in docs.json: ${slug}`);
}

for (const slug of pages) {
  if (!existsSync(join(DIST, `${slug}/index.html`))) {
    fail(`Docs page was not generated: ${slug} -> ${slug}/index.html`);
  }
  if (!existsSync(join(DIST, `${slug}.md`))) {
    fail(`Docs markdown export was not generated: ${slug}.md`);
  }
}

for (const required of [
  "index.html",
  "404.html",
  "standalone.html",
  "playground/index.html",
  "standalone.js",
  "sql-workbench.js",
  "og-image.png",
  "favicon.svg",
  "llms.txt",
  "llms-full.txt",
  "search-index.json",
  "features.md",
  "guides/graded-exercises.md",
  "fixtures/ecommerce.json",
  "fixtures/bookshop.json",
  "fixtures/bike-rentals.json",
  "fixtures/food-delivery.json",
  "fixtures/chinook.json",
]) {
  if (!existsSync(join(DIST, required))) fail(`Missing build asset: dist/${required}`);
}

const redirectHtml = existsSync(join(DIST, "standalone.html"))
  ? read(join(DIST, "standalone.html"))
  : "";
if (redirectHtml && !redirectHtml.includes('http-equiv="refresh"')) {
  fail("dist/standalone.html is not a redirect to the playground route");
}
if (redirectHtml && !redirectHtml.includes("playground/")) {
  fail("dist/standalone.html redirect does not target playground/");
}

const playgroundHtmlPath = join(DIST, "playground", "index.html");
if (existsSync(playgroundHtmlPath)) {
  const playgroundHtml = read(playgroundHtmlPath);
  if (!playgroundHtml.includes("standalone.js")) {
    fail("dist/playground/index.html does not load standalone.js");
  }
  if (!playgroundHtml.includes('id="dataset-picker"') || !playgroundHtml.includes("<sql-workbench")) {
    fail("dist/playground/index.html is missing the dataset picker or sql-workbench element");
  }
}

const llmsTxt = existsSync(join(DIST, "llms.txt")) ? read(join(DIST, "llms.txt")) : "";
if (llmsTxt && !llmsTxt.includes(`${BASE}guides/graded-exercises.md`)) {
  fail("dist/llms.txt is missing the base-prefixed docs list");
}
if (existsSync(join(DIST, "llms-full.txt"))) {
  const llmsFull = read(join(DIST, "llms-full.txt"));
  if (!llmsFull.includes("Creating graded exercises")) {
    fail("dist/llms-full.txt is missing page content");
  }
}

const searchIndexPath = join(DIST, "search-index.json");
if (existsSync(searchIndexPath)) {
  const index = JSON.parse(read(searchIndexPath));
  const paths = (index.documents || []).map((doc) => doc.path);
  if (!paths.length) fail("dist/search-index.json has no documents");
  for (const path of paths) {
    if (!path.startsWith(BASE)) fail(`search index path missing base prefix: ${path}`);
  }
}

const gradedHtmlPath = join(DIST, "guides", "graded-exercises", "index.html");
if (existsSync(gradedHtmlPath)) {
  const gradedHtml = read(gradedHtmlPath);
  if (!gradedHtml.includes('rel="alternate"') || !gradedHtml.includes('type="text/markdown"')) {
    fail("dist/guides/graded-exercises/index.html is missing the markdown alternate link");
  }
  if (!gradedHtml.includes(`data-md-url="${BASE}guides/graded-exercises.md"`)) {
    fail("dist/guides/graded-exercises/index.html is missing the Copy page markdown URL");
  }
  if (!gradedHtml.includes(`href="${BASE}playground/"`)) {
    fail("dist/guides/graded-exercises/index.html is missing the Open Playground link");
  }
  if (!gradedHtml.includes(`href="https://udit-001.github.io${BASE}llms.txt"`)) {
    fail("dist/guides/graded-exercises/index.html llms.txt link is missing the base path");
  }
  if (!/<link rel="stylesheet" href="\/sql-workbench\/_astro\//.test(gradedHtml)) {
    fail("dist/guides/graded-exercises/index.html is missing the theme stylesheet");
  }
}

const landingHtml = existsSync(join(DIST, "index.html")) ? read(join(DIST, "index.html")) : "";
if (landingHtml && !landingHtml.includes("Real SQL. Right in your browser.")) {
  fail("dist/index.html is not the landing page");
}
if (landingHtml && !landingHtml.includes(`href="${BASE}playground/"`)) {
  fail("dist/index.html is missing the playground link");
}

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
  // Inline scripts carry template HTML (e.g. `<a href="${...}">`) that is not
  // a real link until the script runs; scan only markup outside script bodies.
  const html = read(page).replace(/(<script\b[^>]*>)[\s\S]*?(<\/script>)/gi, "$1$2");
  const urls = new Set();
  for (const m of html.matchAll(/\s(?:href|src)="([^"]+)"/g)) urls.add(m[1]);
  for (const raw of urls) {
    if (!raw || raw.startsWith("#")) {
      if (raw.startsWith("#") && raw.length > 1 && !idsOf(page).has(raw.slice(1)) && raw !== "#_top") {
        fail(`${relative(DIST, page)}: missing same-page anchor ${raw}`);
      }
      continue;
    }
    if (/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(raw)) continue;
    const result = resolveTarget(page, raw);
    if (result.bad) fail(`${relative(DIST, page)}: ${raw} — ${result.bad}`);
  }
}

if (failures.length) {
  console.error("docs check failed:");
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}

console.log(
  `docs check ok: ${pages.length} pages, ${htmlFiles.length} HTML files, ` +
    `${tokens.size} tokens, ${parts.size} parts, ${attrs.size} attributes, ` +
    `${methods.size} members, ${events.size} events, links + AI exports valid`,
);
