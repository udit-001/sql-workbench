// Prefix root-relative links in Markdown/MDX content with the Astro `base`.
// Starlight handles its own navigation and components, but raw markdown links
// are emitted verbatim; under /sql-workbench/ they would otherwise point at
// the domain root. Code blocks are untouched because only <a> elements match.
export function baseLinksPlugin(base) {
  const normalized = base.endsWith("/") ? base : `${base}/`;
  return {
    name: "sql-workbench-base-links",
    element: {
      filter: ["a"],
      visit(node, ctx) {
        const href = node.properties?.href;
        if (typeof href !== "string") return;
        if (!href.startsWith("/") || href.startsWith("//")) return;
        if (href.startsWith(normalized)) return;
        ctx.setProperty(node, "href", `${normalized}${href.slice(1)}`);
      },
    },
  };
}
