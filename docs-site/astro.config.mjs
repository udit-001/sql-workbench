// @ts-check
import { defineConfig } from "astro/config";
import sitemap from "@astrojs/sitemap";
import reallySimpleDocs from "reallysimpledocs/astro";
import { mountAtBase } from "./src/integrations/rsd-base.mjs";

const BASE = "/sql-workbench/";
const SITE = "https://udit-001.github.io";

const docs = reallySimpleDocs({
  docsDir: "./docs",
  routeBase: BASE,
  customCss: ["./src/styles/docs.css"],
  components: {
    Head: "./src/components/DocsHead.astro",
    SidebarHeader: "./src/components/SidebarHeader.astro",
    ContentHeader: "./src/components/ContentHeader.astro",
  },
  site: {
    title: "SQL Workbench",
    description:
      "An embeddable SQL practice environment for interactive lessons, exercises, and hands-on learning.",
    url: `${SITE}${BASE}`,
    favicon: `${BASE}favicon.svg`,
    socialImage: "og-image.png",
    logo: { url: `${BASE}favicon.svg` },
  },
});

export default defineConfig({
  site: SITE,
  base: BASE,
  trailingSlash: "always",
  build: {
    format: "directory",
  },
  integrations: [mountAtBase(docs, { base: BASE, siteOrigin: SITE }), sitemap()],
});
