/// <reference types="vitest/config" />
import { defineConfig } from "vite";

// One config, two artifacts. They are built separately because they have
// different rules about host-page DOM, not different rules about the
// bundle:
//
//   target=component   dist/sql-workbench.js   src/sql-workbench.ts
//                      The released asset. Owns its shadow root, touches
//                      nothing on the host page. index.html loads it.
//
//   target=standalone  dist/standalone.js      src/main.ts
//                      The standalone demo page: the page chrome (dataset
//                      picker) AND the component, bundled as one file.
//                      standalone.html loads only this.
//
// The standalone page needs its chrome in a page bundle rather than in the
// component, because a picker reads the host document's #dataset-picker.
// Bundling them would either put host-DOM access behind a scope guard
// inside the component, or make the released asset depend on a page
// element it has no business knowing about. The scope guard stays in the
// source either way (index.html has no #dataset-picker, and loads the
// component bundle alone) so dev and prod agree.
//
// Everything below that both targets need — relative base, the inlined
// worker/wasm, the sqlite-wasm dep exclusion — lives in this one config so
// the two artifacts cannot drift apart.
const STANDALONE = process.env.SQL_WORKBENCH_TARGET === "standalone";
const ENTRY = STANDALONE ? "src/main.ts" : "src/sql-workbench.ts";
const OUT = STANDALONE ? "standalone.js" : "sql-workbench.js";

export default defineConfig({
  // Relative base + fixed chunk names: one dist serves GitHub Pages AND
  // jsDelivr (cdn.jsdelivr.net/gh/...@tag/dist/sql-workbench.js) AND the
  // vendored Pharos asset path (LEARN-194, superseded to component-only).
  base: "./",
  build: {
    // Single-file contract: the sqlite worker ships as a blob and the wasm
    // rides along as base64 inside the bundle — zero side requests.
    // Never clear dist/ on the standalone build: it is assembled next to
    // the released sql-workbench.js that pages.yml downloaded, and wiping
    // would delete the one file it is not there to produce.
    assetsInlineLimit: 100_000_000,
    emptyOutDir: !STANDALONE,
    rollupOptions: {
      input: ENTRY,
      output: {
        entryFileNames: OUT,
        chunkFileNames: OUT,
        assetFileNames: "[name][extname]",
        inlineDynamicImports: true,
      },
    },
  },
  // No client-side routing (URL params only): serve plain files so missing
  // fixtures 404 honestly in dev/preview, like they will on Pages/static hosts.
  appType: "mpa",
  // @sqlite.org/sqlite-wasm resolves its .wasm asset relative to its own
  // module URL; pre-bundling breaks that, so keep it out of esbuild's graph.
  optimizeDeps: {
    exclude: ["@sqlite.org/sqlite-wasm"],
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
  },
});
