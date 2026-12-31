import type { ResultSet } from "../bench-kit/engine";

export function renderResultTable(outcome: Pick<ResultSet, "columns" | "rows">): DocumentFragment {
  const frag = document.createDocumentFragment();
  if (outcome.columns.length === 0) {
    const note = document.createElement("div");
    note.className = "schema-empty";
    note.style.padding = "14px 16px";
    note.textContent = "Statement executed — no rows to show.";
    frag.append(note);
    return frag;
  }

  const table = document.createElement("table");
  table.className = "grid";

  const head = document.createElement("thead");
  const headRow = document.createElement("tr");
  for (const name of outcome.columns) {
    const th = document.createElement("th");
    th.textContent = name;
    th.scope = "col";
    headRow.append(th);
  }
  head.append(headRow);

  const body = document.createElement("tbody");
  for (const row of outcome.rows) {
    const tr = document.createElement("tr");
    for (const value of row) {
      const td = document.createElement("td");
      if (value === null || value === undefined) {
        const nullMark = document.createElement("span");
        nullMark.className = "null";
        nullMark.textContent = "NULL";
        td.append(nullMark);
      } else if (value instanceof Uint8Array) {
        td.textContent = `<blob ${value.length} bytes>`;
      } else {
        td.textContent = String(value);
        // Long values are ellipsised by CSS — keep the full text reachable.
        if (String(value).length > 40) td.title = String(value);
      }
      tr.append(td);
    }
    body.append(tr);
  }

  table.append(head, body);
  frag.append(table);
  return frag;
}
