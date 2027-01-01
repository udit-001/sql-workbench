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

  it("marks the confirm dialog as a labelled and described alertdialog", () => {
    const overlayAt = BENCH_TEMPLATE.indexOf('id="confirm-overlay"');
    const importAt = BENCH_TEMPLATE.indexOf('id="import-overlay"');
    expect(overlayAt).toBeGreaterThan(importAt);
    const dialog = /<div[^>]*role="alertdialog"[^>]*>/.exec(BENCH_TEMPLATE)?.[0] ?? "";
    expect(dialog).toContain('aria-modal="true"');
    const labelledBy = /aria-labelledby="([^"]+)"/.exec(dialog)?.[1];
    const describedBy = /aria-describedby="([^"]+)"/.exec(dialog)?.[1];
    expect(labelledBy).toBe("confirm-title");
    expect(describedBy).toBe("confirm-message");
    expect(BENCH_TEMPLATE).toContain(`id="${labelledBy}"`);
    expect(BENCH_TEMPLATE).toContain(`id="${describedBy}"`);
    expect(BENCH_TEMPLATE).toContain('id="confirm-cancel"');
    expect(BENCH_TEMPLATE).toContain('id="confirm-ok"');
  });

  it("provides a Tidy SQL button with a live status note", () => {
    expect(BENCH_TEMPLATE).toContain('id="tidy-btn"');
    expect(BENCH_TEMPLATE).toContain('id="tidy-note"');
  });

  it("provides a New query button in the editor tools", () => {
    expect(BENCH_TEMPLATE).toContain('id="new-query-btn"');
  });

  it("marks the table preview as a labelled dialog with its wiring ids", () => {
    const previewAt = BENCH_TEMPLATE.indexOf('id="preview-overlay"');
    expect(previewAt).toBeGreaterThan(BENCH_TEMPLATE.indexOf('id="confirm-overlay"'));
    const dialog = /<div[^>]*class="modal preview-modal"[^>]*>/.exec(BENCH_TEMPLATE)?.[0] ?? "";
    expect(dialog).toContain('role="dialog"');
    expect(dialog).toContain('aria-modal="true"');
    expect(dialog).toContain('aria-labelledby="preview-title"');
    for (const id of ["preview-title", "preview-meta", "preview-body", "preview-close"]) {
      expect(BENCH_TEMPLATE).toContain(`id="${id}"`);
    }
  });
});
