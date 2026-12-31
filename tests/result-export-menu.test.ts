import { afterEach, describe, expect, it, vi } from "vitest";
import type { QueryOutcome } from "../src/bench-kit/engine";
import { RESULT_FORMATS, type ExportFormatId } from "../src/bench-kit/result-export";
import { createResultExportMenu } from "../src/ui/result-export-menu";
import { FakeDocument, FakeElement, flush } from "./import-dom";

function outcome(partial: Partial<QueryOutcome> = {}): QueryOutcome {
  return {
    kind: "ok",
    columns: ["id", "name"],
    rows: [
      [1, "Ada"],
      [2, "Grace"],
    ],
    rowCount: 2,
    truncated: false,
    ms: 1,
    ...partial,
  };
}

function expectedExports(table: QueryOutcome): Record<
  ExportFormatId,
  { text: string; filename: string; mime: string }
> {
  const rows = table.rows.map((row) => row);
  return {
    csv: {
      text: "id,name\n1,Ada\n2,Grace\n",
      filename: "result.csv",
      mime: "text/csv",
    },
    markdown: {
      text: "| id | name |\n| --- | --- |\n| 1 | Ada |\n| 2 | Grace |\n",
      filename: "result.md",
      mime: "text/markdown",
    },
    tsv: {
      text: "id\tname\n1\tAda\n2\tGrace\n",
      filename: "result.tsv",
      mime: "text/tab-separated-values",
    },
    json: {
      text: `${JSON.stringify({ columns: table.columns, rowCount: table.rowCount, truncated: table.truncated, rows }, null, 2)}\n`,
      filename: "result.json",
      mime: "application/json",
    },
  };
}

function setup(
  table: QueryOutcome,
  hooks: {
    clipboardWrite?: (text: string) => Promise<void>;
    noClipboard?: boolean;
    enhanceDocument?: (document: FakeDocument) => void;
  } = {},
) {
  const document = new FakeDocument();
  const created: Array<{ tag: string; element: FakeElement }> = [];
  const create = document.createElement.bind(document);
  document.createElement = (tag?: string) => {
    const element = create(tag);
    if (tag === "textarea") {
      Object.assign(element, { select: () => {}, remove: () => {} });
    }
    created.push({ tag: tag ?? "div", element });
    return element;
  };
  hooks.enhanceDocument?.(document);

  const clipboardWrite = vi.fn(hooks.clipboardWrite ?? (async () => {}));
  const createObjectURL = vi.fn((_blob: Blob) => "blob:result");
  const revokeObjectURL = vi.fn();
  vi.stubGlobal("document", document);
  vi.stubGlobal(
    "navigator",
    hooks.noClipboard ? {} : { clipboard: { writeText: clipboardWrite } },
  );
  vi.stubGlobal("URL", { createObjectURL, revokeObjectURL });

  const statuses: string[] = [];
  const toolbar = createResultExportMenu({
    outcome: table,
    setStatus: (text) => statuses.push(text),
  }) as unknown as FakeElement | null;

  function toggle(): FakeElement {
    if (!toolbar) throw new Error("menu missing");
    return toolbar.children[0] as FakeElement;
  }

  function menuEl(): FakeElement {
    if (!toolbar) throw new Error("menu missing");
    return toolbar.children[1] as FakeElement;
  }

  function rows(): FakeElement[] {
    return menuEl().children as FakeElement[];
  }

  function anchors(): FakeElement[] {
    return created
      .filter((entry) => entry.tag === "a")
      .map((entry) => entry.element);
  }

  return {
    document,
    created,
    toolbar,
    toggle,
    menuEl,
    rows,
    anchors,
    statuses,
    clipboardWrite,
    createObjectURL,
    revokeObjectURL,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("createResultExportMenu", () => {
  it("returns null when the outcome has no columns", () => {
    const ctx = setup(outcome({ columns: [], rows: [], rowCount: 0 }));
    expect(ctx.toolbar).toBeNull();
  });

  it("builds a closed Export toolbar with Copy and Download for all four formats", () => {
    const ctx = setup(outcome());
    const toolbar = ctx.toolbar!;
    const toggle = ctx.toggle();
    const menu = ctx.menuEl();

    expect(toolbar.className).toBe("result-export");
    expect(toggle.textContent).toBe("Export");
    expect(toggle.getAttribute("aria-haspopup")).toBe("menu");
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(menu.getAttribute("role")).toBe("menu");
    expect(menu.classList.contains("on")).toBe(false);

    const rows = ctx.rows();
    expect(rows).toHaveLength(RESULT_FORMATS.length);
    rows.forEach((row, index) => {
      const format = RESULT_FORMATS[index]!;
      expect(row.children).toHaveLength(3);
      const label = row.children[0] as FakeElement;
      const copy = row.children[1] as FakeElement;
      const download = row.children[2] as FakeElement;
      expect(label.textContent).toBe(format.label);
      expect(copy.textContent).toBe("Copy");
      expect(copy.getAttribute("aria-label")).toBe(`Copy as ${format.label}`);
      expect(download.textContent).toBe("Download");
      expect(download.getAttribute("aria-label")).toBe(`Download as ${format.label}`);
    });
  });

  it("toggles the menu open and closed from the Export button", () => {
    const ctx = setup(outcome());
    const toggle = ctx.toggle();
    const menu = ctx.menuEl();

    toggle.click();
    expect(menu.classList.contains("on")).toBe(true);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");

    toggle.click();
    expect(menu.classList.contains("on")).toBe(false);
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
  });

  it("closes on Escape and returns focus to the Export button", () => {
    const ctx = setup(outcome());
    const toolbar = ctx.toolbar!;
    const toggle = ctx.toggle();
    const menu = ctx.menuEl();

    toggle.click();
    const preventDefault = vi.fn();
    toolbar.dispatch("keydown", { key: "Escape", preventDefault });

    expect(menu.classList.contains("on")).toBe(false);
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(preventDefault).toHaveBeenCalledOnce();
    expect(ctx.document.activeElement).toBe(toggle);
  });

  it("copies each format's exact text and reports the status", async () => {
    const table = outcome();
    const ctx = setup(table);
    const expected = expectedExports(table);

    for (const [index, format] of RESULT_FORMATS.entries()) {
      ctx.toggle().click();
      const copy = ctx.rows()[index]!.children[1] as FakeElement;
      copy.click();
      await flush();

      expect(ctx.clipboardWrite).toHaveBeenLastCalledWith(expected[format.id].text);
      expect(ctx.statuses.at(-1)).toBe(`Copied ${format.label}`);
      expect(ctx.menuEl().classList.contains("on")).toBe(false);
    }
  });

  it("downloads each format with its filename, MIME type, and status", async () => {
    const table = outcome();
    const ctx = setup(table);
    const expected = expectedExports(table);

    for (const [index, format] of RESULT_FORMATS.entries()) {
      ctx.toggle().click();
      const download = ctx.rows()[index]!.children[2] as FakeElement;
      download.click();

      const entry = expected[format.id];
      const blob = ctx.createObjectURL.mock.calls.at(-1)?.[0] as Blob;
      expect(await blob.text()).toBe(entry.text);
      expect(blob.type).toBe(entry.mime);

      const anchor = ctx.anchors().at(-1) as unknown as {
        download?: string;
        href?: string;
      };
      expect(anchor.download).toBe(entry.filename);
      expect(anchor.href).toBe("blob:result");
      expect(ctx.revokeObjectURL).toHaveBeenLastCalledWith("blob:result");
      expect(ctx.statuses.at(-1)).toBe(`Saved ${entry.filename}`);
      expect(ctx.menuEl().classList.contains("on")).toBe(false);
    }
  });

  it("adds the truncation suffix to the copied status", async () => {
    const table = outcome({
      rows: [
        [1, "Ada"],
        [2, "Grace"],
      ],
      rowCount: 1200,
      truncated: true,
    });
    const ctx = setup(table);

    ctx.toggle().click();
    (ctx.rows()[0]!.children[1] as FakeElement).click();
    await flush();

    expect(ctx.statuses.at(-1)).toBe("Copied CSV (first 2 of 1,200 rows)");
  });

  it("uses the truncated filename when downloading a capped result", () => {
    const table = outcome({
      rows: [[1, "Ada"]],
      rowCount: 1200,
      truncated: true,
    });
    const ctx = setup(table);

    ctx.toggle().click();
    (ctx.rows()[0]!.children[2] as FakeElement).click();

    const anchor = ctx.anchors().at(-1) as unknown as { download?: string };
    expect(anchor.download).toBe("result-first-1-of-1200.csv");
    expect(ctx.statuses.at(-1)).toBe("Saved result-first-1-of-1200.csv");
  });

  it("falls back to a temporary textarea when the clipboard API is missing", async () => {
    const table = outcome();
    const execCommand = vi.fn(() => true);
    const ctx = setup(table, {
      noClipboard: true,
      enhanceDocument: (document) => {
        (document as unknown as { execCommand: () => boolean }).execCommand = execCommand;
      },
    });

    ctx.toggle().click();
    (ctx.rows()[0]!.children[1] as FakeElement).click();
    await flush();

    expect(execCommand).toHaveBeenCalledWith("copy");
    const textarea = ctx.created.find((entry) => entry.tag === "textarea")?.element;
    expect(textarea?.value).toBe("id,name\n1,Ada\n2,Grace\n");
    expect(ctx.statuses.at(-1)).toBe("Copied CSV");
  });

  it("reports when both clipboard paths fail", async () => {
    const table = outcome();
    const ctx = setup(table, {
      clipboardWrite: async () => {
        throw new Error("blocked");
      },
    });

    ctx.toggle().click();
    (ctx.rows()[0]!.children[1] as FakeElement).click();
    await flush();

    expect(ctx.statuses.at(-1)).toBe("Could not copy — clipboard blocked");
  });
});
