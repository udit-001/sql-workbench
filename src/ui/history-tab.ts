import type { WorkbenchEvent } from "../bench-kit/journal";
import { formatCount } from "../bench-kit/format";

export class HistoryTab {
  private readonly labels: Array<{ event: WorkbenchEvent; meta: HTMLElement }> = [];

  constructor(
    private readonly list: HTMLElement,
    private readonly count: HTMLElement,
    private readonly emptyNote: HTMLElement,
    private readonly exportButton: HTMLButtonElement,
  ) {
    this.setExportAvailable(false);
  }

  async refresh(events: WorkbenchEvent[]): Promise<void> {
    this.labels.length = 0;
    this.setExportAvailable(events.length > 0);
    this.count.textContent = events.length > 0 ? `(${events.length})` : "";
    if (events.length === 0) {
      this.emptyNote.hidden = false;
      this.list.replaceChildren();
      return;
    }
    this.emptyNote.hidden = true;

    const rows = document.createDocumentFragment();
    for (const event of events) {
      rows.append(this.row(event));
    }
    this.list.replaceChildren(rows);
  }

  refreshLabels(): void {
    for (const { event, meta } of this.labels) meta.textContent = metaText(event);
  }

  private setExportAvailable(available: boolean): void {
    this.exportButton.disabled = !available;
    this.exportButton.title = available
      ? "Download your runs as Markdown — paste it into any chat"
      : "No runs to export yet";
  }

  private row(event: WorkbenchEvent): HTMLDivElement {
    const row = document.createElement("div");
    row.className = "jr-row";

    const status = statusDisplay(event);
    const badge = document.createElement("span");
    badge.className = `jr-status ${status.tone}`;
    badge.textContent = status.icon;
    badge.setAttribute("role", "img");
    badge.setAttribute("aria-label", status.label);
    badge.title = status.title;
    row.append(badge);

    const main = document.createElement("span");
    main.className = "jr-sql";
    if (event.type === "query") {
      main.textContent = event.ok ? event.sql : `${event.sql} → ${event.error}`;
      if (!event.ok) main.classList.add("jr-failed");
      main.title = `${event.fixture} — ${event.sql}`;
    } else if (event.type === "step") {
      const label = event.title ?? "problem";
      const concept = event.concept ? ` · ${event.concept}` : "";
      main.textContent =
        event.outcome === "pass"
          ? `Solved ${label}${concept}`
          : `Missed ${label}${concept} — see the run above`;
    } else if (event.type === "csv-import") {
      main.textContent = `Imported CSV ${event.name} (${formatCount(event.rows)} rows)`;
    } else if (event.type === "csv-import-removed") {
      main.textContent = `Removed imported table ${event.name}`;
    } else {
      main.textContent = `Reset sample data ${event.fixture}`;
    }
    row.append(main);

    const meta = document.createElement("span");
    meta.className = "jr-meta";
    meta.textContent = metaText(event);
    row.append(meta);
    this.labels.push({ event, meta });

    return row;
  }
}

function statusDisplay(event: WorkbenchEvent): {
  tone: "ok" | "err" | "neutral";
  icon: string;
  label: string;
  title: string;
} {
  if (event.type === "query") {
    return event.ok
      ? { tone: "ok", icon: "✓", label: "ok", title: "successful run" }
      : { tone: "err", icon: "✗", label: "error", title: "failed run" };
  }
  if (event.type === "step") {
    return event.outcome === "pass"
      ? { tone: "ok", icon: "✓", label: "pass", title: "problem solved" }
      : { tone: "err", icon: "✗", label: "miss", title: "problem missed" };
  }
  if (event.type === "csv-import-removed") {
    return { tone: "neutral", icon: "−", label: "removed", title: "imported table removed" };
  }
  if (event.type === "csv-import") {
    return { tone: "neutral", icon: "+", label: "imported", title: "CSV imported" };
  }
  return { tone: "neutral", icon: "↺", label: "reset", title: "dataset reset" };
}

function metaText(event: WorkbenchEvent): string {
  return event.type === "query" && event.ok
    ? `${when(event.ts)} · ${formatCount(event.rows)} row${event.rows === 1 ? "" : "s"} · ${event.ms} ms`
    : when(event.ts);
}

function when(ts: number): string {
  const seconds = Math.round((Date.now() - ts) / 1000);
  if (seconds < 10) return "just now";
  if (seconds < 60) return `${seconds} s ago`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;
  // Same convention as formatCount: en-US, machine-independent (SQLWB-7).
  return new Date(ts).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}
