import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WorkbenchEvent } from "../src/bench-kit/journal";
import { HistoryTab } from "../src/ui/history-tab";

class FakeFragment {
  readonly children: FakeElement[] = [];

  append(...children: FakeElement[]): void {
    this.children.push(...children);
  }
}

class FakeElement {
  private classNameValue = "";
  readonly classList = {
    names: new Set<string>(),
    add: (...names: string[]) => {
      for (const name of names) this.classList.names.add(name);
    },
  };
  readonly children: FakeElement[] = [];
  hidden = false;
  disabled = false;
  title = "";
  textContent = "";

  get className(): string {
    return this.classNameValue;
  }

  set className(value: string) {
    this.classNameValue = value;
    this.classList.names.clear();
    for (const name of value.split(/\s+/).filter(Boolean)) this.classList.names.add(name);
  }

  append(...children: Array<FakeElement | FakeFragment>): void {
    for (const child of children) {
      if (child instanceof FakeFragment) this.children.push(...child.children);
      else this.children.push(child);
    }
  }

  replaceChildren(...children: Array<FakeElement | FakeFragment>): void {
    this.children.splice(0, this.children.length);
    this.append(...children);
  }
}

const previousDocument = (globalThis as { document?: unknown }).document;
const NOW = 1_700_000_000_000;

beforeEach(() => {
  (globalThis as { document: unknown }).document = {
    createElement: () => new FakeElement(),
    createDocumentFragment: () => new FakeFragment(),
  };
});

afterEach(() => {
  vi.restoreAllMocks();
  if (previousDocument === undefined) delete (globalThis as { document?: unknown }).document;
  else (globalThis as { document?: unknown }).document = previousDocument;
});

function setupHistory(): { history: HistoryTab; list: FakeElement } {
  const list = new FakeElement();
  const count = new FakeElement();
  const emptyNote = new FakeElement();
  const exportButton = new FakeElement();
  const history = new HistoryTab(
    list as unknown as HTMLElement,
    count as unknown as HTMLElement,
    emptyNote as unknown as HTMLElement,
    exportButton as unknown as HTMLButtonElement,
  );
  return { history, list };
}

function resetEvent(id: string, ts: number): WorkbenchEvent {
  return { id, type: "dataset-reset", ts, fixture: "ecommerce" };
}

function rowMetas(list: FakeElement): string[] {
  return list.children.map((row) => row.children[2]?.textContent ?? "");
}

describe("HistoryTab", () => {
  it("shows elapsed seconds for ages 10 to 59s", async () => {
    vi.spyOn(Date, "now").mockReturnValue(NOW);
    const { history, list } = setupHistory();

    await history.refresh([resetEvent("a", NOW - 30_000)]);

    expect(rowMetas(list)).toEqual(["30 s ago"]);
  });

  it("shows minutes once the age reaches 60s", async () => {
    vi.spyOn(Date, "now").mockReturnValue(NOW);
    const { history, list } = setupHistory();

    await history.refresh([resetEvent("a", NOW - 90_000)]);

    expect(rowMetas(list)).toEqual(["1 min ago"]);
  });

  it("recomputes elapsed labels when the history tab is selected again", async () => {
    let now = NOW;
    vi.spyOn(Date, "now").mockImplementation(() => now);
    const { history, list } = setupHistory();

    await history.refresh([resetEvent("a", NOW - 5_000)]);
    expect(rowMetas(list)).toEqual(["just now"]);

    now = NOW + 25_000;
    history.refreshLabels();

    expect(rowMetas(list)).toEqual(["30 s ago"]);
  });

  it("gives a csv import dot its own tooltip", async () => {
    vi.spyOn(Date, "now").mockReturnValue(NOW);
    const { history, list } = setupHistory();

    await history.refresh([
      { id: "i", type: "csv-import", ts: NOW, name: "orders", rows: 3 },
      resetEvent("r", NOW),
    ]);

    expect(list.children[0]?.children[0]?.title).toBe("CSV imported");
    expect(list.children[1]?.children[0]?.title).toBe("dataset reset");
  });
});
