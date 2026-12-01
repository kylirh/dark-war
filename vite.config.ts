import { defineConfig, normalizePath, type Plugin } from "vite";
import { relative, resolve } from "path";

/** Reload linked stylesheets served from publicDir using Vite's live CSS updates. */
function publicStylesheetUpdates(): Plugin {
  return {
    name: "dark-war-public-stylesheet-updates",
    apply: "serve",
    hotUpdate({ file, timestamp, type, server }) {
      if (this.environment.name !== "client" || type !== "update") return;

      const path = normalizePath(relative(server.config.publicDir, file));
      if (!/^assets\/css\/[^/]+\.css$/.test(path)) return;

      const url = `/${path}`;
      this.environment.hot.send({
        type: "update",
        updates: [
          { type: "css-update", path: url, acceptedPath: url, timestamp },
        ],
      });
      return [];
    },
  };
}

export default defineConfig(({ command }) => ({
  // Root index.html (this file) is the Vite dev entry point.
  // app/index.html is the Electron entry point and stays unchanged.
  root: ".",

  // Quieter build output: only warnings/errors (no per-step "transforming…" spam).
  logLevel: "warn",

  // In dev: serve app/ contents at / so asset paths ("assets/...") resolve
  // correctly without any changes to TypeScript or CSS source.
  // In build: false — we don't want Vite copying app/ into app/.
  publicDir: command === "serve" ? "app" : false,
  plugins: [publicStylesheetUpdates()],

  server: {
    port: 5174,
    open: false, // let the preview tool open it
    // Pre-bundle heavy deps so first HMR round-trips are fast
  },

  optimizeDeps: {
    include: ["pixi.js", "detect-collisions", "rot-js"],
  },

  esbuild: {
    // Target Chromium/Electron — no unnecessary downlevelling
    target: "es2020",
  },

  define: {
    __DARK_WAR_BROWSER_DEV__: JSON.stringify(command === "serve"),
    // Build-time seed for the engine debug flag (see src/engine/utils/debug.ts).
    // Inlined as a literal rather than read via import.meta.env, which is not
    // valid in the IIFE bundle format this project ships.
    __DARK_WAR_DEBUG__: JSON.stringify(process.env.VITE_DEBUG === "true"),
  },

  build: {
    outDir: "app",
    emptyOutDir: false,
    lib: {
      entry: resolve(__dirname, "src/client/main.ts"),
      name: "DarkWar",
      formats: ["iife"],
      fileName: () => "game.js",
    },
    sourcemap: true,
    target: "es2020",
    // The game ships as a single IIFE bundle; the >500 kB notice is expected.
    chunkSizeWarningLimit: 2000,
  },

  resolve: {
    alias: {
      "@": resolve(__dirname, "src"),
    },
  },
}));
