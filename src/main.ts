/**
 * Dev entry: registers the component from source. The Pages site loads
 * the released sql-workbench.js instead (vite builds from
 * src/sql-workbench.ts directly); index.html loads docs.ts itself.
 *
 * Also owns the standalone page's dataset picker. It lives here rather
 * than in a page module of its own because main.ts is already the only
 * entry standalone.html loads — a second module would mean a second build
 * artifact in release.yml/pages.yml for a few dozen lines. index.html
 * loads this file too, so the picker sits behind a scope guard and stays
 * inert when its marker element is absent (the docs.ts guard pattern).
 */
// Order matters: ./dataset-param must be imported BEFORE ./sql-workbench.
// ES modules evaluate imports in source order, and ./sql-workbench calls
// customElements.define — which upgrades and mounts every matching element
// on the spot. dataset-param has to land the ?dataset= attribute in the
// gap between the DOM existing and the element being defined.
import "./dataset-param";
import { datasetParamRejected, datasetParamSlug } from "./dataset-param";
import { EMPTY_DATASET } from "./bench-kit/dataset-state";
import { SqlWorkbench } from "./sql-workbench";
document.getElementById("bench-loading")?.remove();

/** The bundled fixtures in teaching order, not alphabetical: a ladder from
 *  "your first query" to "real analysis", then a tier for "here is a schema
 *  you would meet at work". A disabled placeholder leads, because the bench
 *  boots empty and the prompt is the invitation to make the first pick. */
const SAMPLES: { slug: string; label: string }[] = [
  { slug: "bookshop", label: "Bookshop — your first queries" },
  { slug: "ecommerce", label: "E-commerce — your first JOIN" },
  { slug: "bike-rentals", label: "Bike rentals — joins & groups" },
  { slug: "food-delivery", label: "Food delivery — analysis" },
  { slug: "chinook", label: "Chinook — a real music-store schema" },
];

function wireDatasetPicker(): void {
  const pickerEl = document.getElementById("dataset-picker");
  if (!(pickerEl instanceof HTMLSelectElement)) return; // not the standalone page
  const picker: HTMLSelectElement = pickerEl;
  const benchEl = document.querySelector<SqlWorkbench>("sql-workbench");
  if (!benchEl) {
    console.warn("[standalone] #dataset-picker present but no <sql-workbench> — ignoring");
    return;
  }
  const bench: SqlWorkbench = benchEl;
  picker.replaceChildren();

  // A refused ?dataset= leaves the bench booted Empty while the URL claims
  // a dataset, which reads as a broken page. ./dataset-param already
  // console.warns; say it here too, where the visitor can see it. A missing
  // file needs no note — that path already shows the bench's own error.
  const note = document.getElementById("dataset-note");
  if (note && datasetParamRejected !== null) {
    // textContent, never innerHTML: the rejected value is whatever the link
    // carried. Truncated so a long one cannot eat the bench's height.
    const raw =
      datasetParamRejected.length > 60 ? `${datasetParamRejected.slice(0, 60)}…` : datasetParamRejected;
    note.textContent =
      `Ignored ?dataset=${raw} — a dataset name is lowercase with hyphens, like "bookshop". Pick one from the dropdown.`;
    note.hidden = false;
  }

  const empty = document.createElement("option");
  empty.value = "";
  empty.textContent = "No sample data";
  picker.append(empty);
  for (const sample of SAMPLES) {
    const option = document.createElement("option");
    option.value = sample.slug;
    option.textContent = sample.label;
    picker.append(option);
  }

  // ?dataset= was already reflected onto the element by ./dataset-param,
  // before the custom element was defined — setting it here would be too
  // late (the bench has already mounted) and the page would boot empty.
  // The picker only has to show the truth. A slug the list does not know (a
  // host-added fixture) still needs an option, or the select would display
  // nothing while a dataset is loaded.
  function ensureOption(slug: string): void {
    if (SAMPLES.some((s) => s.slug === slug)) return;
    if (Array.from(picker.options).some((option) => option.value === slug)) return;
    const option = document.createElement("option");
    option.value = slug;
    option.textContent = slug;
    picker.append(option);
  }

  if (datasetParamSlug) {
    ensureOption(datasetParamSlug);
    picker.value = datasetParamSlug;
  }

  // Reflect a landed dataset switch in the picker, element attribute, and
  // URL. The dataset-reset event also covers switches started inside the
  // bench, such as the import collision recovery.
  function syncDataset(id: string): void {
    const isEmpty = id === EMPTY_DATASET.id;
    if (isEmpty) {
      picker.value = "";
      bench.removeAttribute("dataset");
    } else {
      ensureOption(id);
      picker.value = id;
      bench.setAttribute("dataset", id);
    }
    if (note) note.hidden = true; // the URL is honest now
    const url = new URL(location.href);
    if (isEmpty) {
      url.searchParams.delete("dataset");
      url.searchParams.delete("fixture");
    } else {
      url.searchParams.set("dataset", id);
    }
    history.replaceState(null, "", url);
  }

  bench.addEventListener("workbench-event", (event) => {
    const detail = (event as CustomEvent<{ type?: string; fixture?: string }>).detail;
    if (detail?.type === "dataset-reset" && typeof detail.fixture === "string") {
      syncDataset(detail.fixture);
    }
  });

  let switching = false;
  picker.addEventListener("change", () => {
    if (switching) {
      picker.value = bench.getAttribute("dataset") ?? "";
      return;
    }
    // No allowlist check here, and deliberately so: every option value is
    // either "" (no sample data), a slug from SAMPLES, or one
    // resolveDatasetParam already accepted. The untrusted surface is the
    // query string, filtered once in resolveDatasetParam.
    const slug = picker.value;
    switching = true;
    const action = slug === "" ? bench.clearDataset() : bench.setDataset(slug);
    void action
      .catch((err: unknown) => {
        console.error("[standalone] dataset switch failed", err);
      })
      .finally(() => {
        switching = false;
        picker.value = bench.getAttribute("dataset") ?? "";
      });
  });
}

wireDatasetPicker();
