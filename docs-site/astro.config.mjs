// @ts-check
import { defineConfig } from "astro/config";
import starlight from "@astrojs/starlight";
import { satteri } from "@astrojs/markdown-satteri";
import starlightLlmsTxt from "starlight-llms-txt";
import starlightLlmActions from "starlight-llm-actions";
import { baseLinksPlugin } from "./src/plugins/base-links.mjs";

const BASE = "/sql-workbench/";

// The docs are a separate static site deployed beside the standalone app on
// GitHub Pages. `base` is always /sql-workbench/ — dev, preview, and
// production use the same route shape, so nested links and assets are tested
// exactly as they ship. Local URLs: http://localhost:4321/sql-workbench/.
export default defineConfig({
  site: "https://udit-001.github.io",
  base: BASE,
  trailingSlash: "always",
  build: {
    format: "directory",
  },
  markdown: {
    processor: satteri({
      hastPlugins: [baseLinksPlugin(BASE)],
    }),
  },
  integrations: [
    starlight({
      title: "SQL Workbench",
      description:
        "An embeddable SQL practice environment for interactive lessons, exercises, and hands-on learning.",
      logo: {
        src: "./src/assets/logo.svg",
        alt: "SQL Workbench",
      },
      favicon: "/favicon.svg",
      plugins: [
        // Site-level indexes: /llms.txt, /llms-full.txt, /llms-small.txt.
        starlightLlmsTxt(),
        // Per-page Page Actions dropdown + /<slug>.md routes. llmsTxt stays
        // off here because starlight-llms-txt owns the site-level files.
        starlightLlmActions({
          renderMarkdown: "simple",
          linkAlternate: true,
        }),
      ],
      customCss: ["./src/styles/custom.css"],
      components: {
        Header: "./src/components/Header.astro",
        Sidebar: "./src/components/Sidebar.astro",
      },
      social: [
        {
          icon: "github",
          label: "GitHub repository",
          href: "https://github.com/udit-001/sql-workbench",
        },
      ],
      sidebar: [
        {
          label: "Overview",
          items: [
            { label: "Introduction", link: "/" },
            { label: "Features", link: "/features/" },
          ],
        },
        {
          label: "Getting started",
          items: [
            { label: "Installation", link: "/getting-started/installation/" },
            { label: "Your first workbench", link: "/getting-started/first-workbench/" },
            { label: "Basic configuration", link: "/getting-started/configuration/" },
          ],
        },
        {
          label: "Guides",
          items: [
            { label: "Embedding in a website", link: "/guides/embedding/" },
            { label: "Creating graded exercises", link: "/guides/graded-exercises/" },
            { label: "Loading datasets", link: "/guides/loading-datasets/" },
            { label: "Importing CSV files", link: "/guides/importing-csv/" },
            { label: "Configuring starter queries", link: "/guides/starter-queries/" },
            { label: "Customizing appearance", link: "/guides/customizing-appearance/" },
            { label: "Tracking learner activity", link: "/guides/tracking-learner-activity/" },
            { label: "Card mode", link: "/guides/card-mode/" },
          ],
        },
        {
          label: "Concepts",
          items: [
            { label: "SQL execution", link: "/concepts/sql-execution/" },
            { label: "Datasets and fixtures", link: "/concepts/datasets-and-fixtures/" },
            { label: "Grading model", link: "/concepts/grading-model/" },
            { label: "Data isolation", link: "/concepts/data-isolation/" },
            { label: "Storage and persistence", link: "/concepts/storage-and-persistence/" },
            { label: "Errors and validation", link: "/concepts/errors-and-validation/" },
          ],
        },
        {
          label: "API reference",
          items: [
            { label: "HTML attributes", link: "/reference/attributes/" },
            { label: "JavaScript methods", link: "/reference/methods/" },
            { label: "Events", link: "/reference/events/" },
            { label: "CSS custom properties", link: "/reference/css-custom-properties/" },
            { label: "CSS parts", link: "/reference/css-parts/" },
            { label: "Configuration", link: "/reference/configuration/" },
          ],
        },
        {
          label: "Troubleshooting",
          items: [
            { label: "Common errors", link: "/troubleshooting/common-errors/" },
            { label: "Dataset issues", link: "/troubleshooting/dataset-issues/" },
            { label: "Import issues", link: "/troubleshooting/import-issues/" },
            { label: "FAQ", link: "/troubleshooting/faq/" },
          ],
        },
      ],
    }),
  ],
});
