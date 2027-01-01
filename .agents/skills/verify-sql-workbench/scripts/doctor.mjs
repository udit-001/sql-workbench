#!/usr/bin/env node
// Read-only readiness check for a sql-workbench verification instance.
// Usage: node .agents/skills/verify-sql-workbench/scripts/doctor.mjs \
//   --url http://127.0.0.1:4310 --docs-url http://127.0.0.1:4331/sql-workbench
import { spawnSync } from "node:child_process";
import { readlinkSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const args = process.argv.slice(2);
const argValue = (name) => {
  const index = args.indexOf(name);
  return index !== -1 ? args[index + 1] : undefined;
};
const VERIFY_URL = argValue("--url") ?? process.env.VERIFY_URL ?? "http://127.0.0.1:4310";
const DOCS_URL = argValue("--docs-url") ?? process.env.DOCS_URL ?? "http://127.0.0.1:4331/sql-workbench";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const failures = [];
const lines = [];

function pass(name, detail = "") {
  lines.push(`ok   ${name}${detail ? ` — ${detail}` : ""}`);
}

function fail(name, detail) {
  failures.push(`${name}: ${detail}`);
  lines.push(`FAIL ${name} — ${detail}`);
}

function skip(name, detail) {
  lines.push(`skip ${name} — ${detail}`);
}

let parsed;
let parsedDocs;
let docsBase;
try {
  parsed = new URL(VERIFY_URL);
  parsedDocs = new URL(DOCS_URL);
  docsBase = new URL(parsedDocs.href.endsWith("/") ? parsedDocs.href : `${parsedDocs.href}/`);
} catch {
  console.error(`invalid --url/--docs-url: ${VERIFY_URL} ${DOCS_URL}`);
  process.exit(1);
}

async function fetchText(url, method = "GET") {
  const response = await fetch(url, { method, signal: AbortSignal.timeout(5000) });
  return { status: response.status, text: method === "HEAD" ? "" : await response.text() };
}

async function fetchJson(url) {
  const response = await fetchText(url);
  if (response.status !== 200) return { status: response.status, parsed: null };
  return { status: response.status, parsed: JSON.parse(response.text) };
}

try {
  const standalone = await fetchText(new URL("/standalone.html", parsed));
  if (standalone.status !== 200) fail("standalone page", `HTTP ${standalone.status}`);
  else if (!standalone.text.includes("<sql-workbench")) fail("standalone page", "no <sql-workbench> element");
  else if (!standalone.text.includes('src="/src/main.ts"')) fail("standalone page", "not the dev server entry (/src/main.ts missing)");
  else pass("standalone page", "dev source served");
} catch (err) {
  fail("standalone page", `unreachable: ${err.message}`);
}

try {
  const landing = await fetchText(new URL(docsBase));
  if (landing.status !== 200) fail("docs landing", `HTTP ${landing.status}`);
  else if (!landing.text.includes("<sql-workbench") || !landing.text.includes("wb-demo") || !landing.text.includes("Toggle dark mode")) {
    fail("docs landing", "expected ReallySimpleDocs markers (<sql-workbench>, wb-demo, Toggle dark mode) missing");
  } else if (!landing.text.includes("/@vite/client")) fail("docs landing", "not the Astro dev server (/@vite/client missing)");
  else pass("docs landing", "Astro + ReallySimpleDocs dev source served");
} catch (err) {
  fail("docs landing", `unreachable: ${err.message}`);
}

try {
  const docPage = await fetchText(new URL("guides/graded-exercises/", docsBase));
  if (docPage.status !== 200) fail("docs page", `HTTP ${docPage.status}`);
  else if (
    !docPage.text.includes('id="sidebar"') ||
    !docPage.text.includes("Search docs") ||
    !docPage.text.includes("data-doc-content") ||
    !docPage.text.includes("<sql-workbench")
  ) {
    fail("docs page", "expected docs markers (sidebar, Search docs, data-doc-content, embedded bench) missing");
  } else if (!docPage.text.includes("/@vite/client")) fail("docs page", "not the Astro dev server (/@vite/client missing)");
  else pass("docs page", "embedded-demo page served");
} catch (err) {
  fail("docs page", `unreachable: ${err.message}`);
}

try {
  const bundle = await fetchText(new URL("sql-workbench.js", docsBase), "HEAD");
  if (bundle.status !== 200) fail("docs bundle", `HTTP ${bundle.status} at ${new URL("sql-workbench.js", docsBase)}`);
  else pass("docs bundle", "sql-workbench.js served");
} catch (err) {
  fail("docs bundle", `unreachable: ${err.message}`);
}

try {
  const playground = await fetchText(new URL("playground/", docsBase));
  if (playground.status !== 200) fail("docs playground", `HTTP ${playground.status}`);
  else if (
    !playground.text.includes('id="dataset-picker"') ||
    !playground.text.includes("<sql-workbench") ||
    !playground.text.includes("standalone.js")
  ) {
    fail("docs playground", "expected playground markers (dataset-picker, sql-workbench, standalone.js) missing");
  } else if (!playground.text.includes("/@vite/client")) fail("docs playground", "not the Astro dev server (/@vite/client missing)");
  else pass("docs playground", "standalone playground page served");
} catch (err) {
  fail("docs playground", `unreachable: ${err.message}`);
}

try {
  const redirect = await fetchText(new URL("standalone.html", docsBase));
  if (redirect.status !== 200) fail("docs redirect", `HTTP ${redirect.status}`);
  else if (!redirect.text.includes('http-equiv="refresh"') || !redirect.text.includes("playground/")) {
    fail("docs redirect", "standalone.html is not a redirect to playground/");
  } else pass("docs redirect", "standalone.html redirects to playground/");
} catch (err) {
  fail("docs redirect", `unreachable: ${err.message}`);
}

for (const slug of ["bookshop", "ecommerce"]) {
  try {
    const fixture = await fetchJson(new URL(`fixtures/${slug}.json`, parsed));
    if (fixture.status !== 200) fail(`fixture ${slug}`, `HTTP ${fixture.status}`);
    else if (fixture.parsed?.id !== slug) fail(`fixture ${slug}`, `id is ${JSON.stringify(fixture.parsed?.id)}`);
    else pass(`fixture ${slug}`, "served and parseable");
  } catch (err) {
    fail(`fixture ${slug}`, err.message);
  }
}

for (const slug of ["bookshop", "ecommerce"]) {
  try {
    const fixture = await fetchJson(new URL(`fixtures/${slug}.json`, docsBase));
    if (fixture.status !== 200) fail(`docs fixture ${slug}`, `HTTP ${fixture.status}`);
    else if (fixture.parsed?.id !== slug) fail(`docs fixture ${slug}`, `id is ${JSON.stringify(fixture.parsed?.id)}`);
    else pass(`docs fixture ${slug}`, "served and parseable");
  } catch (err) {
    fail(`docs fixture ${slug}`, err.message);
  }
}

const version = spawnSync("agent-browser", ["--version"], { encoding: "utf8", timeout: 10000 });
if (version.error || version.status !== 0) {
  fail("agent-browser", "not on PATH — install with `npm i -g agent-browser && agent-browser install`");
} else {
  const browserDoctor = spawnSync("agent-browser", ["doctor", "--offline", "--quick"], {
    encoding: "utf8",
    timeout: 30000,
  });
  if (browserDoctor.status === 0) pass("agent-browser", version.stdout.trim());
  else fail("agent-browser", `doctor exited ${browserDoctor.status}`);
}

function checkPortOwner(label, url, allowedCwds) {
  const port = url.port || (url.protocol === "https:" ? "443" : "80");
  const ss = spawnSync("ss", ["-ltnp", `sport = :${port}`], { encoding: "utf8", timeout: 5000 });
  if (ss.error || ss.status !== 0) {
    skip(`port owner (${label})`, "ss unavailable");
    return;
  }
  const pidMatch = /pid=(\d+)/.exec(ss.stdout);
  if (!pidMatch) {
    fail(`port owner (${label})`, `nothing listening on ${port}`);
    return;
  }
  const pid = pidMatch[1];
  let cwd = null;
  try {
    cwd = readlinkSync(`/proc/${pid}/cwd`);
  } catch {
    // /proc is unavailable off Linux; port ownership stays unverified.
  }
  if (allowedCwds.includes(cwd)) pass(`port owner (${label})`, `pid ${pid} :${port} runs from ${cwd}`);
  else if (cwd) fail(`port owner (${label})`, `pid ${pid} runs from ${cwd}, expected ${allowedCwds.join(" or ")}`);
  else skip(`port owner (${label})`, `cannot read cwd for pid ${pid}`);
}

checkPortOwner("standalone", parsed, [repoRoot]);
checkPortOwner("docs", parsedDocs, [repoRoot, resolve(repoRoot, "docs-site")]);

console.log(lines.join("\n"));
if (failures.length > 0) {
  console.error(`\n${failures.length} check(s) failed`);
  process.exit(1);
}
console.log(`\nready: standalone ${VERIFY_URL} | docs ${DOCS_URL}`);
