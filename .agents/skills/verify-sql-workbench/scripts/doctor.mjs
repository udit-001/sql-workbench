#!/usr/bin/env node
// Read-only readiness check for a sql-workbench verification instance.
// Usage: node .agents/skills/verify-sql-workbench/scripts/doctor.mjs --url http://127.0.0.1:4310
import { spawnSync } from "node:child_process";
import { readlinkSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const args = process.argv.slice(2);
const urlArg = args.indexOf("--url");
const VERIFY_URL = urlArg !== -1 ? args[urlArg + 1] : process.env.VERIFY_URL ?? "http://127.0.0.1:4310";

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

async function fetchText(path) {
  const response = await fetch(new URL(path, VERIFY_URL), { signal: AbortSignal.timeout(5000) });
  return { status: response.status, text: await response.text() };
}

let parsed;
try {
  parsed = new URL(VERIFY_URL);
} catch {
  console.error(`invalid --url: ${VERIFY_URL}`);
  process.exit(1);
}

try {
  const standalone = await fetchText("/standalone.html");
  if (standalone.status !== 200) fail("standalone page", `HTTP ${standalone.status}`);
  else if (!standalone.text.includes("<sql-workbench")) fail("standalone page", "no <sql-workbench> element");
  else if (!standalone.text.includes('src="/src/main.ts"')) fail("standalone page", "not the dev server entry (/src/main.ts missing)");
  else pass("standalone page", "dev source served");
} catch (err) {
  fail("standalone page", `unreachable: ${err.message}`);
}

try {
  const index = await fetchText("/index.html");
  if (index.status !== 200) fail("docs page", `HTTP ${index.status}`);
  else if (!index.text.includes('id="problem-demo"') || !index.text.includes('id="nav-menu"')) {
    fail("docs page", "expected docs markers (#problem-demo, #nav-menu) missing");
  } else if (!index.text.includes('src="/src/docs.ts"')) fail("docs page", "not the dev server entry (/src/docs.ts missing)");
  else pass("docs page", "dev source served");
} catch (err) {
  fail("docs page", `unreachable: ${err.message}`);
}

for (const slug of ["bookshop", "ecommerce"]) {
  try {
    const fixture = await fetchText(`/fixtures/${slug}.json`);
    if (fixture.status !== 200) {
      fail(`fixture ${slug}`, `HTTP ${fixture.status}`);
      continue;
    }
    const parsedFixture = JSON.parse(fixture.text);
    if (parsedFixture.id !== slug) fail(`fixture ${slug}`, `id is ${JSON.stringify(parsedFixture.id)}`);
    else pass(`fixture ${slug}`, "served and parseable");
  } catch (err) {
    fail(`fixture ${slug}`, err.message);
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

const port = parsed.port || (parsed.protocol === "https:" ? "443" : "80");
const ss = spawnSync("ss", ["-ltnp", `sport = :${port}`], { encoding: "utf8", timeout: 5000 });
if (ss.error || ss.status !== 0) {
  skip("port owner", "ss unavailable");
} else {
  const pidMatch = /pid=(\d+)/.exec(ss.stdout);
  if (!pidMatch) {
    fail("port owner", `nothing listening on ${port}`);
  } else {
    const pid = pidMatch[1];
    let cwd = null;
    try {
      cwd = readlinkSync(`/proc/${pid}/cwd`);
    } catch {
      // /proc is unavailable off Linux; port ownership stays unverified.
    }
    if (cwd === repoRoot) pass("port owner", `pid ${pid} runs from ${repoRoot}`);
    else if (cwd) fail("port owner", `pid ${pid} runs from ${cwd}, expected ${repoRoot}`);
    else skip("port owner", `cannot read cwd for pid ${pid}`);
  }
}

console.log(lines.join("\n"));
if (failures.length > 0) {
  console.error(`\n${failures.length} check(s) failed`);
  process.exit(1);
}
console.log(`\nready: ${VERIFY_URL}`);
