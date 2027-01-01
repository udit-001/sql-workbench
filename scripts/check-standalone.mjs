// Structural checks on src/main.ts, in the same spirit as
// scripts/check-artifact.mjs: assert on the module graph as text, because
// these invariants are invisible to vitest and to tsc.
//
//   1. ?dataset= must reach the element before the custom element is defined.
//      The bench reads its dataset attribute during mount, and mount happens
//      inside customElements.define. Reversing the imports makes ?dataset=
//      silently do nothing — the page boots empty, nothing throws, and no
//      test fails. This exact inversion shipped once already.
//   2. The picker ladder and the bundled fixtures are two hand-maintained
//      lists. Nothing else connects them: a fixture with no ladder entry is
//      unreachable from the UI, and a typo in a slug is an option that 404s.
//   3. (--built) The standalone page's chrome must be in the artifact
//      standalone.html actually loads. This shipped broken once: the picker
//      lived in src/main.ts, which the deployed page never loads, so the
//      released site showed an empty dropdown that looked like a bug rather
//      than a build that never ran. Checks run only where their inputs
//      exist — source checks always, artifact checks only with --built.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

const main = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");
const BUILT = process.argv.includes("--built");
const failures = [];

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** First import of a module specifier, by position. -1 when absent. */
function importIndex(specifier) {
  const re = new RegExp(`from "${escape(specifier)}"|import "${escape(specifier)}"`);
  return main.search(re);
}

const reflect = importIndex("./dataset-param");
const define = importIndex("./sql-workbench");
if (reflect < 0) {
  failures.push("src/main.ts no longer imports ./dataset-param — ?dataset= is dead");
} else if (define < 0) {
  failures.push("src/main.ts no longer imports ./sql-workbench — the element is never defined");
} else if (reflect > define) {
  failures.push(
    "src/main.ts imports ./sql-workbench before ./dataset-param. The element is defined " +
      "(and mounted) first, so ?dataset= is read too late and the page boots empty. " +
      "Swap the imports back.",
  );
}

const bundled = readdirSync(new URL("../public/fixtures/", import.meta.url))
  .filter((f) => f.endsWith(".json"))
  .map((f) => f.replace(/\.json$/, ""))
  .sort();
const ladder = [...main.matchAll(/\{ slug: "([^"]+)"/g)].map((m) => m[1]).sort();
const benchSession = readFileSync(new URL("../src/app/bench-session.ts", import.meta.url), "utf8");
const defaultSample = /const EMPTY_STATE_SAMPLE = "([^"]+)"/.exec(benchSession)?.[1];
if (!defaultSample) {
  failures.push("src/app/bench-session.ts has no EMPTY_STATE_SAMPLE constant");
} else if (!ladder.includes(defaultSample)) {
  failures.push(`empty-state sample "${defaultSample}" is not in the picker ladder`);
}

const missing = bundled.filter((s) => !ladder.includes(s));
const extra = ladder.filter((s) => !bundled.includes(s));
if (missing.length) {
  failures.push(
    `bundled fixture(s) with no entry in the picker's SAMPLES ladder, so unreachable from the UI: ${missing.join(", ")}`,
  );
}
if (extra.length) {
  failures.push(
    `the picker lists dataset(s) that are not bundled in public/fixtures, so they 404 when picked: ${extra.join(", ")}`,
  );
}

if (failures.length) {
  console.error("standalone page check failed:");
  for (const f of failures) console.error(`  - ${f}`);
  process.exit(1);
}
console.log(`standalone page ok: ${ladder.length} datasets in the ladder, ?dataset= ordering intact`);

if (BUILT) {
  const url = (rel) => new URL(`../${rel}`, import.meta.url);
  const distPage = readFileSync(url("dist/playground/index.html"), "utf8");
  const bundlePath = url("dist/standalone.js");
  if (!existsSync(bundlePath)) {
    console.error("standalone page check failed:\n  - dist/standalone.js was not built");
    process.exit(1);
  }
  const bundle = readFileSync(bundlePath, "utf8");
  const problems = [];
  // The page must load the page bundle, and the page bundle must contain
  // the page chrome. Either half missing is the bug that shipped.
  if (!/<script[^>]+type="module"[^>]+src="[^"]*standalone\.js"|<script[^>]+src="[^"]*standalone\.js"[^>]+type="module"/.test(distPage)) {
    problems.push("dist/playground/index.html does not load standalone.js as a module script");
  }
  for (const marker of ['id="dataset-picker"', "<sql-workbench"]) {
    if (!distPage.includes(marker)) {
      problems.push(`dist/playground/index.html is missing ${marker}`);
    }
  }
  for (const marker of ["dataset-picker", "No sample data"]) {
    if (!bundle.includes(marker)) {
      problems.push(`dist/standalone.js is missing the picker marker "${marker}"`);
    }
  }
  if (problems.length) {
    console.error("standalone page check failed:");
    for (const p of problems) console.error(`  - ${p}`);
    process.exit(1);
  }
  console.log("standalone artifact ok: dist/playground/ loads the picker bundle");
}
