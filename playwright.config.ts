import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  reporter: "list",
  use: { baseURL: "http://localhost:8787", headless: true },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile-375", use: { ...devices["Desktop Chrome"], viewport: { width: 375, height: 812 } } },
  ],
  webServer: {
    command: "npm run build && npx wrangler d1 migrations apply bus-board --local && npx wrangler dev --local --port 8787",
    timeout: 180_000,
    url: "http://localhost:8787",
    reuseExistingServer: !process.env.CI,
  },
});
