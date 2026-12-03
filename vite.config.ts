import { existsSync } from "node:fs";
import { defineConfig } from "vitest/config";

const pages = ["index", "new", "board", "d", "privacy", "about"].filter((p) => existsSync(`${p}.html`));

export default defineConfig({
  build: {
    assetsInlineLimit: 0, // CSP script-src 'self': never inline scripts
    rollupOptions: { input: Object.fromEntries(pages.map((p) => [p, `${p}.html`])) },
  },
  test: { include: ["tests/**/*.test.ts"] },
});
