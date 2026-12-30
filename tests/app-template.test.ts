import { describe, expect, it } from "vitest";
import { BENCH_TEMPLATE } from "../src/app";

describe("BENCH_TEMPLATE contracts", () => {
  it("marks the import modal as a labelled dialog", () => {
    const dialog = /<div[^>]*role="dialog"[^>]*>/.exec(BENCH_TEMPLATE)?.[0] ?? "";
    expect(dialog).toContain('aria-modal="true"');
    const labelledBy = /aria-labelledby="([^"]+)"/.exec(dialog)?.[1];
    expect(labelledBy).toBeTruthy();
    expect(BENCH_TEMPLATE).toContain(`id="${labelledBy}">Import CSV</h2>`);
  });

  it("includes a Cancel all control for the import queue", () => {
    expect(BENCH_TEMPLATE).toMatch(/<button[^>]*id="import-cancel-all"[^>]*>Cancel all<\/button>/);
  });
});
