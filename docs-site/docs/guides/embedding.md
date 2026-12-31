---
title: Embedding in a website
description: Place SQL Workbench inside a lesson, documentation page, or application, with the right sizing, namespace, and theme behavior.
---

Use this guide when you want a full SQL editor inside an existing page.

## What you will accomplish

Embed a full-mode workbench with its schema panel, results, diagram, and history, sized to your
layout and isolated from other benches on the same page.

## Prerequisites

- The `sql-workbench.js` script is available from a CDN or your own asset path. See
  [Installation](/sql-workbench/getting-started/installation/).
- The page is served over HTTP(S).
- The fixture JSON is reachable at the URL the component will fetch.

## Step by step

1. **Load the component script once.** A module script anywhere on the page registers the
   element for every `<sql-workbench>` on that page.

   ```html title="index.html"
   <script type="module"
           src="https://cdn.jsdelivr.net/gh/udit-001/sql-workbench@v0.9.0/dist/sql-workbench.js"></script>
   ```

2. **Place the element in a sized container.** The component fills the height of its host. Use
   inline styles or a CSS class.

   ```html
   <div class="practice-area">
     <sql-workbench
       namespace="lesson-embed"
       dataset="/lessons/03/fixtures/ecommerce.json"
       style="display:block;height:560px"
     ></sql-workbench>
   </div>
   ```

   A `height` between 480px and 640px works well on desktop. On small screens the component
   switches to section tabs (Schema, Query, Results, Diagram, History) and handles its own
   layout.

3. **Give each lesson its own namespace.** Journals, imported CSV tables, and editor drafts are
   isolated by `namespace`. Use one namespace per exercise or lesson.

   ```html
   <sql-workbench namespace="lesson-1" dataset="bookshop" style="display:block;height:520px"></sql-workbench>
   <sql-workbench namespace="lesson-2" dataset="ecommerce" style="display:block;height:520px"></sql-workbench>
   ```

4. **Let the bench follow your theme.** Omit `theme` to follow `html[data-theme]`, the OS
   preference, the shared `pharos_theme` localStorage key, or a host theme message. Set
   `theme="light"` or `theme="dark"` to force one.

   ```html
   <sql-workbench theme="dark" namespace="lesson-dark" dataset="bookshop"></sql-workbench>
   ```

5. **React to learner activity.** Listen for `workbench-event` or `state-change` on the element
   instead of reaching into the shadow root.

   ```js
   const bench = document.querySelector("sql-workbench");

   bench.addEventListener("workbench-event", (event) => {
     console.log("journal event", event.detail);
   });

   bench.addEventListener("state-change", (event) => {
     console.log("table count", event.detail.tableCount);
   });
   ```

## Complete example

```html title="lesson.html"
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Lesson: Orders by region</title>
    <script type="module"
            src="https://cdn.jsdelivr.net/gh/udit-001/sql-workbench@v0.9.0/dist/sql-workbench.js"></script>
  </head>
  <body>
    <h1>Orders by region</h1>
    <p>Write a query that counts orders for each customer region.</p>

    <sql-workbench
      id="lesson-bench"
      namespace="lesson-orders-by-region"
      dataset="/lessons/orders/fixtures/ecommerce.json"
      label="Orders by region"
      concept="group-by"
      style="display:block;height:560px"
      test='[["africa",2],["europe",4],["middle_east",1],["north_america",2],["south_asia",1]]'
    >
      Count the orders for each customer region.
    </sql-workbench>

    <script>
      const bench = document.getElementById("lesson-bench");
      bench.addEventListener("workbench-event", (event) => {
        if (event.detail.type === "step") {
          console.log("step result", event.detail.outcome);
        }
      });
    </script>
  </body>
</html>
```

## Expected result

- The bench renders inside its container without affecting page styles outside the shadow root.
- The listed dataset loads, the schema panel shows its tables, and the prompt appears above the
  editor.
- **Check answer** becomes available because `test` is present.
- Two benches with different namespaces keep separate journals and imported tables.

## Notes and limitations

- The component uses a shadow root. Page CSS does not leak in except through inheritable
  properties and the documented CSS custom properties; use `::part()` for specific internals.
- Only one `sql-workbench.js` download is needed per page even with multiple elements.
- The element is framework-agnostic. In JSX-based frameworks, render it as a custom element and
  use `ref`/`querySelector` to call methods; keep uppercase custom element names in mind for
  framework templates.
- If you need a compact drill without the schema panel, tabs, or history, use
  [Card mode](/sql-workbench/guides/card-mode/).

## Related

- [Card mode](/sql-workbench/guides/card-mode/)
- [Customizing appearance](/sql-workbench/guides/customizing-appearance/)
- [JavaScript methods](/sql-workbench/reference/methods/)
- [Open the standalone playground](https://udit-001.github.io/sql-workbench/standalone.html)
