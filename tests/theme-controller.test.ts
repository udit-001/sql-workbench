import { afterEach, describe, expect, it } from "vitest";
import { createThemeController, persistSharedTheme, sharedResolvedTheme } from "../src/bench-kit/theme-controller";
import type { Theme } from "../src/bench-kit/theme";

const store = new Map<string, string>();
const html = { dataset: {} as Record<string, string | undefined> };
let osDark = false;
const mediaListeners = new Set<() => void>();
let messageListener: ((event: { data: unknown }) => void) | null = null;
let observerCallback: (() => void) | null = null;

class FakeMutationObserver {
  private readonly callback: () => void;

  constructor(callback: () => void) {
    this.callback = callback;
    observerCallback = callback;
  }

  observe(): void {}

  disconnect(): void {
    if (observerCallback === this.callback) observerCallback = null;
  }
}

globalThis.localStorage = {
  getItem: (key: string) => store.get(key) ?? null,
  setItem: (key: string, value: string) => void store.set(key, value),
} as Storage;
(globalThis as { document: unknown }).document = { documentElement: html };
(globalThis as { MutationObserver: unknown }).MutationObserver = FakeMutationObserver;
(globalThis as { window: unknown }).window = {
  matchMedia: () => ({
    matches: osDark,
    addEventListener: (_event: string, listener: () => void) => void mediaListeners.add(listener),
    removeEventListener: (_event: string, listener: () => void) => void mediaListeners.delete(listener),
  }),
  addEventListener: (event: string, listener: (event: { data: unknown }) => void) => {
    if (event === "message") messageListener = listener;
  },
  removeEventListener: (event: string, listener: (event: { data: unknown }) => void) => {
    if (event === "message" && messageListener === listener) messageListener = null;
  },
};

afterEach(() => {
  store.clear();
  delete html.dataset.theme;
  osDark = false;
  mediaListeners.clear();
  messageListener = null;
  observerCallback = null;
});

describe("persistSharedTheme", () => {
  it("mirrors the mode on the document element and the shared key", () => {
    persistSharedTheme("dark");
    expect(html.dataset.theme).toBe("dark");
    expect(store.get("pharos_theme")).toBe("dark");
  });
});

describe("sharedResolvedTheme", () => {
  it("prefers the shared key's explicit mode over document and OS", () => {
    html.dataset.theme = "light";
    store.set("pharos_theme", "dark");
    expect(sharedResolvedTheme()).toBe("dark");
  });

  it("falls back to the document element over the OS", () => {
    html.dataset.theme = "light";
    osDark = true;
    expect(sharedResolvedTheme()).toBe("light");
  });

  it("falls back to the OS preference", () => {
    osDark = true;
    expect(sharedResolvedTheme()).toBe("dark");
  });
});

describe("standalone toggle roundtrip", () => {
  it("resolves, flips, persists — the next read sees the flip", () => {
    html.dataset.theme = "light"; // what the FOUC guard resolved
    persistSharedTheme(sharedResolvedTheme() === "dark" ? "light" : "dark");
    expect(sharedResolvedTheme()).toBe("dark");
  });
});

describe("createThemeController", () => {
  it("followHost drops an explicit override and re-follows the host", () => {
    html.dataset.theme = "light";
    const applied: Theme[] = [];
    const controller = createThemeController((theme) => applied.push(theme));

    controller.set("dark");
    messageListener?.({ data: { type: "theme", theme: "light" } });
    expect(controller.current).toBe("dark");

    controller.followHost();
    expect(controller.current).toBe("light");
    expect(applied).toEqual(["light", "dark", "light"]);
    controller.dispose();
  });

  it("yields a temporary toggle override when the host theme changes", () => {
    html.dataset.theme = "light";
    const applied: Theme[] = [];
    const controller = createThemeController((theme) => applied.push(theme));

    controller.set("dark", { temporary: true });
    expect(applied).toEqual(["light", "dark"]);
    observerCallback?.();
    messageListener?.({ data: { type: "theme", theme: "light" } });
    osDark = true;
    for (const listener of mediaListeners) listener();
    expect(controller.current).toBe("dark");
    expect(applied).toEqual(["light", "dark"]);

    html.dataset.theme = "dark";
    observerCallback?.();
    expect(controller.current).toBe("dark");
    expect(applied).toEqual(["light", "dark", "dark"]);

    html.dataset.theme = "light";
    observerCallback?.();
    expect(controller.current).toBe("light");
    expect(applied).toEqual(["light", "dark", "dark", "light"]);
    controller.dispose();
  });

  it("keeps a temporary toggle when the host re-sends the same message theme", () => {
    const applied: Theme[] = [];
    const controller = createThemeController((theme) => applied.push(theme));

    messageListener?.({ data: { type: "theme", theme: "dark" } });
    controller.set("light", { temporary: true });
    messageListener?.({ data: { type: "theme", theme: "dark" } });

    expect(controller.current).toBe("light");
    expect(applied).toEqual(["light", "dark", "light"]);
    controller.dispose();
  });

  it("followHost re-applies the last relayed theme instead of the OS fallback", () => {
    const applied: Theme[] = [];
    const controller = createThemeController((theme) => applied.push(theme));

    messageListener?.({ data: { type: "theme", theme: "dark" } });
    controller.set("light");
    controller.followHost();

    expect(controller.current).toBe("dark");
    expect(applied).toEqual(["light", "dark", "light", "dark"]);
    controller.dispose();
  });
});
