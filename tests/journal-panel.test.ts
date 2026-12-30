import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WorkbenchEvent } from "../src/bench-kit/journal";
import { createJournalPanel } from "../src/ui/journal-panel";
import { FakeDocument, FakeElement, flush, restoreGlobals } from "./import-dom";

beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  restoreGlobals();
});

function setup() {
  const document = new FakeDocument();
  const created: Array<{ tag: string; element: FakeElement }> = [];
  const create = document.createElement.bind(document);
  document.createElement = (tag?: string) => {
    const element = create(tag);
    created.push({ tag: tag ?? "div", element });
    return element;
  };
  const createObjectURL = vi.fn((_blob: Blob) => "blob:journal");
  const revokeObjectURL = vi.fn();
  vi.stubGlobal("document", document);
  vi.stubGlobal("URL", { createObjectURL, revokeObjectURL });

  const list = document.createElement();
  const count = document.createElement();
  const empty = document.createElement();
  const exportButton = document.createElement();
  const session = createJournalPanel({
    namespace: `journal-panel-${Math.random().toString(36).slice(2)}`,
    list: list as unknown as HTMLElement,
    count: count as unknown as HTMLElement,
    empty: empty as unknown as HTMLElement,
    exportButton: exportButton as unknown as HTMLButtonElement,
    datasetId: () => "demo",
  });
  return { session, list, count, empty, exportButton, created, createObjectURL, revokeObjectURL };
}

function resetEvent(id: string): WorkbenchEvent {
  return { id, type: "dataset-reset", ts: 1_700_000_000_000, fixture: "demo" };
}

describe("journal panel adapter", () => {
  it("renders recorded events through the history tab and updates the count and empty state", async () => {
    const ctx = setup();

    await ctx.session.recordEvent(resetEvent("a"));

    expect(ctx.list.children).toHaveLength(1);
    expect(ctx.count.textContent).toBe("(1)");
    expect(ctx.empty.hidden).toBe(true);
    expect(ctx.exportButton.disabled).toBe(false);
  });

  it("downloads the exported Markdown when the export button is clicked", async () => {
    const ctx = setup();
    await ctx.session.recordEvent(resetEvent("a"));

    ctx.exportButton.dispatch("click");
    await flush();

    expect(ctx.createObjectURL).toHaveBeenCalledOnce();
    const blob = ctx.createObjectURL.mock.calls[0]?.[0];
    expect(await blob?.text()).toContain("reset sample data **demo**");
    const anchor = ctx.created.find((entry) => entry.tag === "a")?.element as
      | (FakeElement & { download?: string; href?: string })
      | undefined;
    expect(anchor?.download).toMatch(/^sql-practice-\d{4}-\d{2}-\d{2}\.md$/);
    expect(anchor?.href).toBe("blob:journal");
    expect(ctx.revokeObjectURL).toHaveBeenCalledWith("blob:journal");
  });
});
