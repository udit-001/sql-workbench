import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createBenchViews } from "../src/ui/bench-views";

class FakeClassList {
  readonly names = new Set<string>();
  add(...names: string[]): void {
    for (const name of names) this.names.add(name);
  }
  remove(...names: string[]): void {
    for (const name of names) this.names.delete(name);
  }
  contains(name: string): boolean {
    return this.names.has(name);
  }
  toggle(name: string, force?: boolean): boolean {
    const on = force ?? !this.names.has(name);
    if (on) this.names.add(name);
    else this.names.delete(name);
    return on;
  }
}

class FakeElement {
  readonly classList = new FakeClassList();
  readonly dataset: Record<string, string> = {};
  readonly attrs = new Map<string, string>();
  readonly listeners = new Map<string, Array<(event: unknown) => void>>();
  constructor(readonly id = "") {}

  addEventListener(type: string, listener: (event: unknown) => void): void {
    const list = this.listeners.get(type) ?? [];
    list.push(listener);
    this.listeners.set(type, list);
  }

  click(): void {
    for (const listener of this.listeners.get("click") ?? []) {
      listener({ currentTarget: this });
    }
  }

  setAttribute(name: string, value: string): void {
    this.attrs.set(name, value);
  }

  getAttribute(name: string): string | null {
    return this.attrs.get(name) ?? null;
  }
}

function makeHost() {
  const ids = new Map<string, FakeElement>();
  for (const id of ["results", "diagram-pane", "history-pane", "tab-results", "tab-diagram", "tab-history"]) {
    ids.set(id, new FakeElement(id));
  }
  const segments = new Map<string, FakeElement>();
  for (const view of ["schema", "query", "results", "diagram", "history"]) {
    const seg = new FakeElement(`seg-${view}`);
    seg.dataset.seg = view;
    segments.set(view, seg);
  }
  const host = Object.assign(new FakeElement("host"), {
    dataset: {} as Record<string, string>,
    querySelectorAll(selector: string): FakeElement[] {
      return selector === "[data-seg]" ? [...segments.values()] : [];
    },
    querySelector(selector: string): FakeElement | null {
      const match = /^\[data-seg="([^"]+)"\]$/.exec(selector);
      return match ? (segments.get(match[1] ?? "") ?? null) : null;
    },
  });
  const $ = <T extends HTMLElement>(id: string): T => {
    const el = ids.get(id);
    if (!el) throw new Error(`missing #${id}`);
    return el as unknown as T;
  };
  return { host, ids, segments, $ };
}

describe("bench views", () => {
  let mediaMatches = false;
  let mediaListeners: Array<() => void> = [];
  let observers: Array<{ callback: () => void; disconnected: boolean }> = [];

  beforeEach(() => {
    mediaMatches = false;
    mediaListeners = [];
    observers = [];
    const media = {
      get matches() {
        return mediaMatches;
      },
      addEventListener: (_type: string, listener: () => void) => {
        mediaListeners.push(listener);
      },
      removeEventListener: (_type: string, listener: () => void) => {
        mediaListeners = mediaListeners.filter((entry) => entry !== listener);
      },
    };
    class FakeMutationObserver {
      private entry: { callback: () => void; disconnected: boolean };
      constructor(callback: () => void) {
        this.entry = { callback, disconnected: false };
        observers.push(this.entry);
      }
      observe(): void {}
      disconnect(): void {
        this.entry.disconnected = true;
      }
    }
    vi.stubGlobal("window", { matchMedia: () => media });
    vi.stubGlobal("MutationObserver", FakeMutationObserver);
  });

  afterEach(() => vi.unstubAllGlobals());

  function setup() {
    const { host, ids, segments, $ } = makeHost();
    const onHistoryView = vi.fn();
    const onDiagramView = vi.fn();
    const views = createBenchViews({
      host: host as unknown as HTMLElement,
      $,
      onHistoryView,
      onDiagramView,
    });
    return { host, ids, segments, views, onHistoryView, onDiagramView };
  }

  it("syncs panes from the host view and switches on segment clicks", () => {
    const { host, ids, segments, views, onDiagramView } = setup();
    expect(ids.get("results")?.classList.contains("on")).toBe(true);
    expect(ids.get("diagram-pane")?.classList.contains("on")).toBe(false);

    segments.get("diagram")?.click();
    expect(host.dataset.view).toBe("diagram");
    expect(ids.get("diagram-pane")?.classList.contains("on")).toBe(true);
    expect(ids.get("results")?.classList.contains("on")).toBe(false);
    expect(ids.get("tab-diagram")?.getAttribute("aria-selected")).toBe("true");
    expect(segments.get("diagram")?.classList.contains("on")).toBe(true);
    expect(segments.get("query")?.classList.contains("on")).toBe(false);
    expect(onDiagramView).toHaveBeenCalledOnce();

    ids.get("tab-results")?.click();
    expect(host.dataset.view).toBe("results");
    expect(ids.get("results")?.classList.contains("on")).toBe(true);
    expect(ids.get("tab-results")?.getAttribute("aria-selected")).toBe("true");

    views.select("schema");
    expect(host.dataset.view).toBe("schema");
    expect(segments.get("schema")?.classList.contains("on")).toBe(true);
  });

  it("refreshes history labels when the history view becomes active", () => {
    const { segments, ids, onHistoryView } = setup();
    ids.get("tab-history")?.click();
    expect(onHistoryView).toHaveBeenCalledOnce();
    segments.get("history")?.click();
    expect(onHistoryView).toHaveBeenCalledTimes(2);
  });

  it("switches to results after completion only on mobile", () => {
    mediaMatches = true;
    const first = setup();
    expect(first.ids.get("results")?.classList.contains("on")).toBe(false);
    first.views.showResultsAfterCompletion();
    expect(first.host.dataset.view).toBe("results");
    expect(first.ids.get("results")?.classList.contains("on")).toBe(true);
    expect(first.segments.get("results")?.classList.contains("on")).toBe(true);
  });

  it("does not switch views after completion on desktop", () => {
    const { host, views } = setup();
    // A diagram view on desktop is not a results view; viewAfterCompletion returns null there.
    host.dataset.view = "diagram";
    views.showResultsAfterCompletion();
    expect(host.dataset.view).toBe("diagram");
  });

  it("re-syncs panes when the media query or mode changes and cleans up on dispose", () => {
    const { host, ids, views } = setup();
    expect(ids.get("results")?.classList.contains("on")).toBe(true);

    mediaMatches = true;
    for (const listener of [...mediaListeners]) listener();
    expect(ids.get("results")?.classList.contains("on")).toBe(false);

    host.dataset.mode = "card";
    observers[0]?.callback();
    expect(ids.get("results")?.classList.contains("on")).toBe(true);

    views.dispose();
    expect(mediaListeners).toHaveLength(0);
    expect(observers[0]?.disconnected).toBe(true);
  });
});
