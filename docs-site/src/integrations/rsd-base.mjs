// Adapts ReallySimpleDocs to a site mounted at an Astro `base` path.
//
// RSD emits its own URLs prefixed with `routeBase` (so routeBase carries the
// deployment base) but also injects its Astro routes with that same prefix,
// which would nest the built pages one directory deeper than the deployed
// root. This wrapper keeps RSD's URL generation intact and strips the base
// from the injected route patterns only.
//
// RSD also hardcodes the `<link rel="describedby">` llms.txt URL at the site
// origin, dropping any base path; the build:done hook restores the base.
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export function mountAtBase(integration, { base, siteOrigin }) {
  const prefix = `${base.replace(/^\/+|\/+$/g, "")}/`;

  return {
    name: integration.name,
    hooks: {
      ...integration.hooks,
      "astro:config:setup": (ctx) => {
        const injectRoute = ctx.injectRoute;
        ctx.injectRoute = (route) => {
          const pattern = route.pattern.startsWith(prefix)
            ? route.pattern.slice(prefix.length)
            : route.pattern;
          return injectRoute({ ...route, pattern });
        };
        integration.hooks["astro:config:setup"](ctx);
      },
      "astro:build:done": async (ctx) => {
        if (integration.hooks["astro:build:done"]) {
          await integration.hooks["astro:build:done"](ctx);
        }
        const origin = String(siteOrigin).replace(/\/$/, "");
        const wrong = `href="${origin}/llms.txt"`;
        const right = `href="${origin}${base}llms.txt"`;
        const rewrite = (dir) => {
          for (const entry of readdirSync(dir)) {
            const full = join(dir, entry);
            if (statSync(full).isDirectory()) {
              rewrite(full);
            } else if (full.endsWith(".html")) {
              const html = readFileSync(full, "utf8");
              if (html.includes(wrong)) writeFileSync(full, html.replaceAll(wrong, right));
            }
          }
        };
        rewrite(ctx.dir.pathname);
      },
    },
  };
}
